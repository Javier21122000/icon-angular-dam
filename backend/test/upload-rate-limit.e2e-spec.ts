import type { INestApplication } from '@nestjs/common';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { seedDemoUser } from '../src/database/seeds/demo-user.seed.js';
import { plainPng } from './support/images.js';

/**
 * File separato: i limiti bassi vanno impostati prima di importare AppModule,
 * che legge l'ambiente al caricamento (Vitest isola l'ambiente per file).
 */
describe('Rate limit upload (e2e)', () => {
  let app: INestApplication<App>;
  let storageDir: string;
  let tokenA: string;
  let tokenB: string;
  let png: Buffer;

  const http = () => request(app.getHttpServer());
  const upload = (token: string) =>
    http()
      .post('/api/assets')
      .set('Authorization', `Bearer ${token}`)
      .attach('file', png, { filename: 'a.png', contentType: 'image/png' });

  beforeAll(async () => {
    storageDir = await mkdtemp(path.join(tmpdir(), 'icon-e2e-ratelimit-'));
    Object.assign(process.env, {
      STORAGE_LOCAL_DIR: storageDir,
      UPLOAD_RATE_LIMIT: '3',
      UPLOAD_RATE_WINDOW_SECONDS: '60',
      LOGIN_RATE_LIMIT: '1000',
    });
    const { createTestApp } = await import('./support/test-app.js');
    const ctx = await createTestApp();
    app = ctx.app;
    const tokens: string[] = [];
    for (const email of ['a@example.com', 'b@example.com']) {
      await seedDemoUser(ctx.dataSource, {
        email,
        password: 'password-demo-sicura',
        displayName: email,
        bcryptRounds: 4,
      });
      const res = await http()
        .post('/api/auth/login')
        .send({ email, password: 'password-demo-sicura' })
        .expect(200);
      tokens.push(res.body.accessToken);
    }
    [tokenA, tokenB] = tokens;
    png = await plainPng(80, 60);
  });

  afterAll(async () => {
    await app.close();
    await rm(storageDir, { recursive: true, force: true });
  });

  it('oltre la soglia: 429 RATE_LIMITED con Retry-After, conteggio per utente', async () => {
    for (let i = 0; i < 3; i++) await upload(tokenA).expect(201);

    const res = await upload(tokenA).expect(429);
    expect(res.body).toEqual({
      statusCode: 429,
      code: 'RATE_LIMITED',
      message: 'Troppe richieste. Riprova più tardi.',
    });
    const retryAfter = Number(res.headers['retry-after']);
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(60);

    // esposto via CORS: Angular può leggerlo da un altro origin
    const cors = await upload(tokenA)
      .set('Origin', 'http://localhost:4200')
      .expect(429);
    expect(cors.headers['access-control-allow-origin']).toBe(
      'http://localhost:4200',
    );
    expect(cors.headers['access-control-expose-headers']).toBe('Retry-After');

    // un altro utente (stesso IP) non è bloccato
    await upload(tokenB).expect(201);
  });

  it('le altre rotte e il login non risentono del limite di upload', async () => {
    const auth = { Authorization: `Bearer ${tokenA}` };
    const list = await http().get('/api/assets').set(auth).expect(200);
    expect(list.body.total).toBe(3);
    await http().get('/api/auth/me').set(auth).expect(200);
    await http()
      .post('/api/auth/login')
      .send({ email: 'a@example.com', password: 'password-demo-sicura' })
      .expect(200);
  });

  it('senza token risponde 401, non 429', async () => {
    await http()
      .post('/api/assets')
      .attach('file', png, { filename: 'a.png', contentType: 'image/png' })
      .expect(401);
  });
});
