import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';

/**
 * File separato: il limite basso va impostato prima di importare AppModule,
 * che legge l'ambiente al caricamento (Vitest isola l'ambiente per file).
 */
describe('Rate limit login (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    process.env.LOGIN_RATE_LIMIT = '3';
    process.env.LOGIN_RATE_WINDOW_SECONDS = '60';
    const { createTestApp } = await import('./support/test-app.js');
    ({ app } = await createTestApp());
  });

  afterAll(() => app.close());

  const attempt = () =>
    request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'nessuno@example.com', password: 'x' });

  it('dopo 3 tentativi risponde 429 RATE_LIMITED con Retry-After', async () => {
    for (let i = 0; i < 3; i++) await attempt().expect(401);

    const res = await attempt().expect(429);
    expect(res.body).toEqual({
      statusCode: 429,
      code: 'RATE_LIMITED',
      message: 'Troppe richieste. Riprova più tardi.',
    });
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('non limita le altre rotte', async () => {
    for (let i = 0; i < 5; i++) {
      await request(app.getHttpServer()).get('/api/health').expect(200);
    }
    await request(app.getHttpServer()).get('/api/auth/me').expect(401);
  });
});
