import type { INestApplication } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import type { DataSource } from 'typeorm';
import { attachmentDisposition } from '../src/assets/assets.controller.js';
import { seedDemoUser } from '../src/database/seeds/demo-user.seed.js';
import { jpegWithExif, plainPng } from './support/images.js';
import { sessionToken } from './support/session.js';

const sha256 = (b: Buffer) => createHash('sha256').update(b).digest('hex');
/** Raccoglie il corpo come Buffer, qualunque sia il Content-Type. */
const binary = (
  res: request.Response,
  cb: (err: Error | null, body: Buffer) => void,
) => {
  const chunks: Buffer[] = [];
  res.on('data', (c: Buffer) => chunks.push(c));
  res.on('end', () => cb(null, Buffer.concat(chunks)));
};

describe('GET /api/assets/:id/original (e2e, PostgreSQL reale, storage locale)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let storageDir: string;
  let tokenA: string;
  let tokenB: string;

  const http = () => request(app.getHttpServer());
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
  const original = (id: string, t = tokenA) =>
    http()
      .get(`/api/assets/${id}/original`)
      .set(auth(t))
      .buffer(true)
      .parse(binary);

  async function upload(file: Buffer, filename: string, type: string) {
    const res = await http()
      .post('/api/assets')
      .set(auth(tokenA))
      .attach('file', file, { filename, contentType: type })
      .expect(201);
    return res.body as {
      id: string;
      thumbnailUrl: string;
      previewUrl: string;
    };
  }

  beforeAll(async () => {
    storageDir = await mkdtemp(path.join(tmpdir(), 'icon-e2e-original-'));
    process.env.STORAGE_LOCAL_DIR = storageDir;
    const { createTestApp } = await import('./support/test-app.js');
    ({ app, dataSource } = await createTestApp());
    const tokens: string[] = [];
    for (const email of ['a@example.com', 'b@example.com']) {
      await seedDemoUser(dataSource, {
        email,
        password: 'password-demo-sicura',
        displayName: email,
        bcryptRounds: 4,
      });
      tokens.push(
        sessionToken(
          await http()
            .post('/api/auth/login')
            .send({ email, password: 'password-demo-sicura' }),
        ),
      );
    }
    [tokenA, tokenB] = tokens;
  });

  afterAll(async () => {
    await app.close();
    await rm(storageDir, { recursive: true, force: true });
  });

  it('JPEG con EXIF: byte identici, MIME corretto, download col nome visualizzato', async () => {
    const file = await jpegWithExif(1200, 800, 6);
    const { id } = await upload(file, 'scatto.jpg', 'image/jpeg');
    await http()
      .patch(`/api/assets/${id}/name`)
      .set(auth(tokenA))
      .send({ name: 'Maglia è bella' })
      .expect(200);

    const res = await original(id).expect(200);
    expect(res.headers['content-type']).toBe('image/jpeg');
    expect(res.headers['content-length']).toBe(String(file.length));
    expect(res.headers['cache-control']).toBe('private, no-store');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-disposition']).toBe(
      `attachment; filename="Maglia e bella.jpg"; filename*=UTF-8''Maglia%20%C3%A8%20bella.jpg`,
    );
    expect(sha256(res.body as Buffer)).toBe(sha256(file)); // EXIF inclusi, nessuna ricompressione
  });

  it('PNG: image/png e byte identici', async () => {
    const file = await plainPng(300, 200);
    const { id } = await upload(file, 'grafica.png', 'image/png');
    const res = await original(id).expect(200);
    expect(res.headers['content-type']).toBe('image/png');
    expect((res.body as Buffer).equals(file)).toBe(true);
  });

  it('thumbnail e preview invariate (WebP sugli URL firmati, senza JWT)', async () => {
    const { thumbnailUrl, previewUrl } = await upload(
      await jpegWithExif(2000, 1500),
      'v.jpg',
      'image/jpeg',
    );
    for (const u of [thumbnailUrl, previewUrl]) {
      const url = new URL(u);
      await http()
        .get(url.pathname + url.search)
        .expect(200)
        .expect('Content-Type', 'image/webp');
    }
  });

  it('isolamento: un altro utente riceve 404, come per un ID inesistente', async () => {
    const { id } = await upload(await plainPng(), 'mia.png', 'image/png');
    const other = await original(id, tokenB).expect(404);
    const missing = await original(crypto.randomUUID()).expect(404);
    const parse = (b: Buffer) => JSON.parse(b.toString('utf8'));
    expect(parse(other.body).code).toBe('ASSET_NOT_FOUND');
    expect(parse(missing.body)).toEqual(parse(other.body));
  });

  it('autenticazione: senza JWT o con JWT non valido → 401; la firma media non basta', async () => {
    const { id, previewUrl } = await upload(
      await plainPng(),
      'p.png',
      'image/png',
    );
    await http().get(`/api/assets/${id}/original`).expect(401);
    await http()
      .get(`/api/assets/${id}/original`)
      .set(auth('non.un.token'))
      .expect(401);
    // exp/sig di un URL firmato non autorizzano l'originale
    const { search } = new URL(previewUrl);
    await http().get(`/api/assets/${id}/original${search}`).expect(401);
  });

  it('ID non UUID → 404; dopo l’eliminazione → 404', async () => {
    await original('non-un-uuid').expect(404);
    const { id } = await upload(await plainPng(), 'd.png', 'image/png');
    await http().delete(`/api/assets/${id}`).set(auth(tokenA)).expect(204);
    await original(id).expect(404);
  });

  it('file mancante nello storage → 404 ASSET_NOT_FOUND, senza dettagli interni', async () => {
    const { id } = await upload(await plainPng(), 'm.png', 'image/png');
    const [{ original_key }] = await dataSource.query(
      'SELECT original_key FROM assets WHERE id = $1',
      [id],
    );
    await unlink(path.join(storageDir, original_key));
    const res = await original(id).expect(404);
    const text = (res.body as Buffer).toString('utf8');
    expect(JSON.parse(text).code).toBe('ASSET_NOT_FOUND');
    expect(text).not.toContain(original_key);
  });
});

describe('attachmentDisposition', () => {
  it('ASCII di ripiego senza virgolette o barre; filename* codificato', () => {
    expect(attachmentDisposition('a"b\\c.jpg')).toBe(
      `attachment; filename="a_b_c.jpg"; filename*=UTF-8''a%22b%5Cc.jpg`,
    );
    expect(attachmentDisposition("tè (1)'.png")).toBe(
      `attachment; filename="te (1)'.png"; filename*=UTF-8''t%C3%A8%20%281%29%27.png`,
    );
    expect(attachmentDisposition('写真.jpg')).toBe(
      `attachment; filename="__.jpg"; filename*=UTF-8''%E5%86%99%E7%9C%9F.jpg`,
    );
  });
});
