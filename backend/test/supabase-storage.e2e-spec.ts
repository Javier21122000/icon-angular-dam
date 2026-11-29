import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createHash } from 'node:crypto';
import { seedDemoUser } from '../src/database/seeds/demo-user.seed.js';
import { StorageCleanupService } from '../src/storage/cleanup/storage-cleanup.service.js';
import { startFakeSupabaseStorage } from './support/fake-supabase-storage.js';
import { jpegWithExif, truncatedJpeg } from './support/images.js';
import { sessionToken } from './support/session.js';

const KEY = 'service-role-di-test';
const BUCKET = 'icon-assets';
const sha256 = (b: Buffer) => createHash('sha256').update(b).digest('hex');

describe('Asset su Supabase Storage (e2e, PostgreSQL reale e storage finto locale)', () => {
  let app: INestApplication<App>;
  let fake: Awaited<ReturnType<typeof startFakeSupabaseStorage>>;
  let token: string;
  const http = () => request(app.getHttpServer());
  const upload = (buffer: Buffer, filename = 'a.jpg') =>
    http()
      .post('/api/assets')
      .set('Authorization', `Bearer ${token}`)
      .attach('file', buffer, { filename, contentType: 'image/jpeg' });

  beforeAll(async () => {
    fake = await startFakeSupabaseStorage({ key: KEY, bucket: BUCKET });
    Object.assign(process.env, {
      STORAGE_PROVIDER: 'supabase',
      SUPABASE_URL: fake.url,
      SUPABASE_SERVICE_ROLE_KEY: KEY,
      STORAGE_BUCKET: BUCKET,
      STORAGE_CLEANUP_INTERVAL_SECONDS: '0',
    });
    const { createTestApp } = await import('./support/test-app.js');
    const ctx = await createTestApp();
    app = ctx.app;
    await seedDemoUser(ctx.dataSource, {
      email: 'a@example.com',
      password: 'password-demo-sicura',
      displayName: 'A',
      bcryptRounds: 4,
    });
    const res = await http()
      .post('/api/auth/login')
      .send({ email: 'a@example.com', password: 'password-demo-sicura' });
    token = sessionToken(res);
  });

  afterAll(async () => {
    // il pool può essere già stato chiuso dalle istanze aggiuntive degli ultimi test
    await app.close().catch(() => undefined);
    await fake.close();
  });

  beforeEach(() => {
    fake.objects.clear();
    Object.assign(fake.state, { failPutNumber: 0, puts: 0, failDeletes: 0 });
  });

  it("upload: originale inalterato nel bucket, varianti servite dall'API", async () => {
    const original = await jpegWithExif(800, 600);
    const { body } = await upload(original).expect(201);

    const keys = [...fake.objects.keys()].sort();
    expect(keys).toHaveLength(3);
    expect(keys.every((k) => k.startsWith('assets/'))).toBe(true);
    const stored = fake.objects.get(
      keys.find((k) => k.endsWith('original.jpg'))!,
    )!;
    expect(sha256(stored.data)).toBe(sha256(original));
    expect(stored.type).toBe('image/jpeg');

    const thumb = new URL(body.thumbnailUrl);
    await http()
      .get(thumb.pathname + thumb.search)
      .expect(200)
      .expect('Content-Type', 'image/webp');
  });

  it('originale dal bucket: solo al proprietario con JWT, byte identici', async () => {
    const original = await jpegWithExif(640, 480);
    const { body } = await upload(original, 'bucket.jpg').expect(201);
    const res = await http()
      .get(`/api/assets/${body.id}/original`)
      .set('Authorization', `Bearer ${token}`)
      .buffer(true)
      .parse((stream, cb) => {
        const chunks: Buffer[] = [];
        stream.on('data', (c: Buffer) => chunks.push(c));
        stream.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200)
      .expect('Content-Type', 'image/jpeg');
    expect(sha256(res.body as Buffer)).toBe(sha256(original));
    await http().get(`/api/assets/${body.id}/original`).expect(401);

    // oggetto sparito dal bucket → 404, non 500
    fake.objects.clear();
    await http()
      .get(`/api/assets/${body.id}/original`)
      .set('Authorization', `Bearer ${token}`)
      .expect(404);
  });

  it('errore di scrittura sul bucket: 503, nessun record e oggetti già scritti rimossi', async () => {
    const total = async () =>
      (await http().get('/api/assets').set('Authorization', `Bearer ${token}`))
        .body.total;
    const before = await total();
    fake.state.failPutNumber = 2; // l'originale riesce, la thumbnail fallisce
    const res = await upload(await jpegWithExif(400, 300)).expect(503);
    expect(res.body.code).toBe('SERVICE_UNAVAILABLE');
    expect(fake.objects.size).toBe(0);
    expect(await total()).toBe(before);
  });

  it('variante mancante nel bucket: 404 ASSET_NOT_FOUND, nessun errore interno', async () => {
    const { body } = await upload(await jpegWithExif(400, 300)).expect(201);
    fake.objects.clear();
    const thumb = new URL(body.thumbnailUrl);
    const res = await http()
      .get(thumb.pathname + thumb.search)
      .expect(404);
    expect(res.body.code).toBe('ASSET_NOT_FOUND');
  });

  it('file non valido: nessuna scrittura sul bucket', async () => {
    await upload(await truncatedJpeg()).expect(422);
    expect(fake.state.puts).toBe(0);
  });

  it('DELETE: rimuove record e i tre oggetti dal bucket', async () => {
    const { body } = await upload(await jpegWithExif(400, 300)).expect(201);
    expect(
      [...fake.objects.keys()].filter((k) => k.includes(body.id)),
    ).toHaveLength(3);
    await http()
      .delete(`/api/assets/${body.id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(204);
    expect([...fake.objects.keys()].filter((k) => k.includes(body.id))).toEqual(
      [],
    );
    await http()
      .get(`/api/assets/${body.id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(404);
  });

  it('DELETE con bucket in errore: 204, oggetti in coda e rimossi alla ripresa', async () => {
    const { body } = await upload(await jpegWithExif(400, 300)).expect(201);
    fake.state.failDeletes = 3;
    await http()
      .delete(`/api/assets/${body.id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(204);
    expect(
      [...fake.objects.keys()].filter((k) => k.includes(body.id)),
    ).toHaveLength(3);
    const cleanup = app.get(StorageCleanupService);
    expect(await cleanup.pendingCount()).toBe(3);

    const { DataSource } = await import('typeorm');
    await app
      .get(DataSource)
      .query(`UPDATE storage_deletions SET next_attempt_at = now()`);
    expect(await cleanup.processDue()).toBe(0);
    expect([...fake.objects.keys()].filter((k) => k.includes(body.id))).toEqual(
      [],
    );
    expect(await cleanup.pendingCount()).toBe(0);
  });

  it('persistenza dopo un riavvio: asset, metadati e immagini restano disponibili', async () => {
    const original = await jpegWithExif(900, 600);
    const { body } = await upload(original, 'persistente.jpg').expect(201);

    // nuova istanza dell'applicazione (come dopo un restart del servizio)
    const { AppModule } = await import('../src/app.module.js');
    const { configureApp } = await import('../src/app.setup.js');
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    const restarted = moduleRef.createNestApplication<INestApplication<App>>();
    configureApp(restarted);
    await restarted.init();
    try {
      const login = await request(restarted.getHttpServer())
        .post('/api/auth/login')
        .send({ email: 'a@example.com', password: 'password-demo-sicura' })
        .expect(200);
      const detail = await request(restarted.getHttpServer())
        .get(`/api/assets/${body.id}`)
        .set('Authorization', `Bearer ${sessionToken(login)}`)
        .expect(200);
      expect(detail.body).toMatchObject({
        originalName: 'persistente.jpg',
        width: 900,
        cameraMake: 'Canon',
      });
      const preview = new URL(detail.body.previewUrl);
      await request(restarted.getHttpServer())
        .get(preview.pathname + preview.search)
        .expect(200)
        .expect('Content-Type', 'image/webp');
    } finally {
      await restarted.close();
    }
  });

  // ultimo: chiudere un'istanza aggiuntiva chiude anche il pool condiviso nel processo di test
  it("bucket pubblico: l'applicazione rifiuta di avviarsi", async () => {
    fake.state.bucketPublic = true;
    try {
      const { AppModule } = await import('../src/app.module.js');
      const moduleRef = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();
      const other = moduleRef.createNestApplication();
      await expect(other.init()).rejects.toThrow(/è pubblico/);
      await other.close().catch(() => undefined);
    } finally {
      fake.state.bucketPublic = false;
    }
  });
});
