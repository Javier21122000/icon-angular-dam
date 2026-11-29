import type { INestApplication } from '@nestjs/common';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp } from './support/test-app.js';

/** Servizio unico: Angular compilato su /, API su /api, stesso dominio. */
describe('Frontend servito dal backend (e2e)', () => {
  let app: INestApplication<App>;
  let dir: string;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'icon-frontend-'));
    writeFileSync(
      join(dir, 'index.html'),
      '<!doctype html><app-root></app-root>',
    );
    writeFileSync(join(dir, 'chunk-B4MPGYno.js'), 'console.log(1)');
    writeFileSync(join(dir, 'favicon.svg'), '<svg/>');
    process.env.FRONTEND_DIST_DIR = dir;
    ({ app } = await createTestApp());
  });

  afterAll(async () => {
    delete process.env.FRONTEND_DIST_DIR;
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('rotte del client: index.html senza cache', async () => {
    for (const path of ['/', '/login', '/assets', '/assets/123?page=2']) {
      const res = await http().get(path).set('Accept', 'text/html').expect(200);
      expect(res.text).toContain('<app-root>');
      expect(res.headers['cache-control']).toBe('no-cache');
    }
  });

  it('file con hash: cache lunga e immutabile; altri file: no-cache', async () => {
    const hashed = await http().get('/chunk-B4MPGYno.js').expect(200);
    expect(hashed.headers['cache-control']).toBe(
      'public, max-age=31536000, immutable',
    );
    const plain = await http().get('/favicon.svg').expect(200);
    expect(plain.headers['cache-control']).toBe('no-cache');
  });

  it("/api resta all'API: JSON, 401 e 404 invariati", async () => {
    const health = await http().get('/api/health').set('Accept', 'text/html');
    expect(health.status).toBe(200);
    expect(health.body.status).toBeDefined();
    const missing = await http()
      .get('/api/non-esiste')
      .set('Accept', 'text/html')
      .expect(404);
    expect(missing.body.code).toBe('NOT_FOUND');
    await http().get('/api/assets').set('Accept', 'text/html').expect(401);
  });

  it('file inesistenti e richieste non HTML non ricevono index.html', async () => {
    await http().get('/main-MANCANTE.js').expect(404);
    await http().get('/assets').set('Accept', 'application/json').expect(404);
    await http().post('/login').set('Accept', 'text/html').expect(404);
  });
});
