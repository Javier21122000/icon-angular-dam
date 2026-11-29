import type { INestApplication } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { createHash } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import type { DataSource, Repository } from 'typeorm';
import { Asset } from '../src/assets/entities/asset.entity.js';
import { seedDemoUser } from '../src/database/seeds/demo-user.seed.js';
import {
  fakeCr2,
  jpegWithExif,
  noisy,
  plainPng,
  truncatedJpeg,
} from './support/images.js';
import { sessionToken } from './support/session.js';

const sha256 = (b: Buffer) => createHash('sha256').update(b).digest('hex');
const PASSWORD = 'password-demo-sicura';

describe('Assets (e2e, PostgreSQL reale)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let storageDir: string;
  let tokenA: string;
  let tokenB: string;

  const http = () => request(app.getHttpServer());
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const upload = (
    token: string,
    buffer: Buffer,
    filename: string,
    contentType = 'image/jpeg',
  ) =>
    http()
      .post('/api/assets')
      .set(auth(token))
      .attach('file', buffer, { filename, contentType });

  /** File effettivamente presenti nello storage (percorsi relativi). */
  async function storedFiles(): Promise<string[]> {
    const entries = await readdir(storageDir, {
      recursive: true,
      withFileTypes: true,
    }).catch(() => []);
    return entries
      .filter((e) => e.isFile())
      .map((e) => path.relative(storageDir, path.join(e.parentPath, e.name)))
      .sort();
  }

  async function login(email: string) {
    const res = await http()
      .post('/api/auth/login')
      .send({ email, password: PASSWORD })
      .expect(200);
    return sessionToken(res);
  }

  beforeAll(async () => {
    storageDir = await mkdtemp(path.join(tmpdir(), 'icon-e2e-storage-'));
    process.env.STORAGE_LOCAL_DIR = storageDir;
    const { createTestApp } = await import('./support/test-app.js');
    ({ app, dataSource } = await createTestApp());
    for (const email of ['a@example.com', 'b@example.com']) {
      await seedDemoUser(dataSource, {
        email,
        password: PASSWORD,
        displayName: email,
        bcryptRounds: 4,
      });
    }
    tokenA = await login('a@example.com');
    tokenB = await login('b@example.com');
  });

  afterAll(async () => {
    await app.close();
    await rm(storageDir, { recursive: true, force: true });
  });

  beforeEach(async () => {
    await dataSource.query('TRUNCATE TABLE "assets"');
    await rm(storageDir, { recursive: true, force: true });
  });

  describe('POST /api/assets', () => {
    it('201: JPEG con EXIF, metadati reali, varianti e originale inalterato', async () => {
      const original = await jpegWithExif(1200, 800, 6);
      const res = await upload(tokenA, original, 'maglia-è.jpg').expect(201);

      expect(res.body).toEqual({
        id: expect.stringMatching(/^[0-9a-f-]{36}$/),
        displayName: 'maglia-è.jpg',
        originalName: 'maglia-è.jpg',
        mimeType: 'image/jpeg',
        sizeBytes: original.length,
        width: 800, // orientamento 6: dimensioni visualizzate
        height: 1200,
        capturedAt: '2024-05-01T10:20:30',
        cameraMake: 'Canon',
        cameraModel: 'EOS R5',
        status: 'PENDING_REVIEW',
        aiStatus: 'PENDING',
        aiErrorCode: null,
        aiAnalyzedAt: null,
        color: null,
        productType: null,
        background: null,
        tags: [],
        description: null,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
        thumbnailUrl: expect.stringContaining(
          `/api/assets/${res.body.id}/thumbnail?exp=`,
        ),
        previewUrl: expect.stringContaining(
          `/api/assets/${res.body.id}/preview?exp=`,
        ),
      });
      expect(JSON.stringify(res.body)).not.toMatch(
        // chiavi interne: assets/{ownerId}/{assetId}/original.jpg …
        /Key|original\.|assets\/[0-9a-f-]{36}\/[0-9a-f-]{36}/,
      );

      const files = await storedFiles();
      expect(files).toHaveLength(3);
      const originalFile = files.find((f) => f.endsWith('original.jpg'))!;
      expect(sha256(await readFile(path.join(storageDir, originalFile)))).toBe(
        sha256(original),
      );
    });

    it('201: PNG senza EXIF → campi EXIF null, mai inventati', async () => {
      const res = await upload(
        tokenA,
        await plainPng(),
        'scatto.png',
        'image/png',
      ).expect(201);
      expect(res.body).toMatchObject({
        mimeType: 'image/png',
        width: 600,
        height: 400,
        capturedAt: null,
        cameraMake: null,
        cameraModel: null,
      });
    });

    it('il tipo è rilevato dal contenuto, non da nome o MIME dichiarato', async () => {
      const res = await upload(
        tokenA,
        await plainPng(),
        'falso.jpg',
        'image/jpeg',
      ).expect(201);
      expect(res.body.mimeType).toBe('image/png');
    });

    it('415 UNSUPPORTED_FORMAT con messaggio dedicato per i RAW', async () => {
      const res = await upload(
        tokenA,
        fakeCr2(),
        'IMG_0001.CR2',
        'image/x-canon-cr2',
      ).expect(415);
      expect(res.body).toEqual({
        statusCode: 415,
        code: 'UNSUPPORTED_FORMAT',
        message: expect.stringContaining('RAW'),
      });
    });

    it('415 UNSUPPORTED_FORMAT per un file di testo travestito da JPEG', async () => {
      const res = await upload(
        tokenA,
        Buffer.from('non sono una foto'),
        'foto.jpg',
      ).expect(415);
      expect(res.body.code).toBe('UNSUPPORTED_FORMAT');
      expect(res.body.message).not.toContain('RAW');
    });

    it('422 INVALID_IMAGE per un JPEG troncato', async () => {
      const res = await upload(
        tokenA,
        await truncatedJpeg(),
        'rotta.jpg',
      ).expect(422);
      expect(res.body).toEqual({
        statusCode: 422,
        code: 'INVALID_IMAGE',
        message: 'Immagine non leggibile o danneggiata.',
      });
    });

    it('413 FILE_TOO_LARGE oltre MAX_UPLOAD_BYTES (2 MB nei test)', async () => {
      const big = await noisy(2000, 1900)
        .png({ compressionLevel: 0 })
        .toBuffer();
      expect(big.length).toBeGreaterThan(2 * 1024 * 1024);
      const res = await upload(tokenA, big, 'pesante.png', 'image/png').expect(
        413,
      );
      expect(res.body.code).toBe('FILE_TOO_LARGE');
    });

    it('413 IMAGE_TOO_LARGE oltre MAX_IMAGE_PIXELS (4 MP nei test)', async () => {
      const huge = await sharp({
        create: { width: 2500, height: 2000, channels: 3, background: '#fff' },
      })
        .png()
        .toBuffer();
      const res = await upload(tokenA, huge, 'enorme.png', 'image/png').expect(
        413,
      );
      expect(res.body.code).toBe('IMAGE_TOO_LARGE');
    });

    it('400 INVALID_INPUT senza file o con campo diverso da "file"', async () => {
      const none = await http()
        .post('/api/assets')
        .set(auth(tokenA))
        .field('x', '1')
        .expect(400);
      expect(none.body.code).toBe('INVALID_INPUT');
      const wrong = await http()
        .post('/api/assets')
        .set(auth(tokenA))
        .attach('foto', await plainPng(), 'a.png')
        .expect(400);
      expect(wrong.body.code).toBe('INVALID_INPUT');
    });

    it('401 senza token', async () => {
      await http()
        .post('/api/assets')
        .attach('file', await plainPng(), 'a.png')
        .expect(401);
    });

    it('un errore non lascia record né file; gli altri upload proseguono', async () => {
      await upload(tokenA, await truncatedJpeg(), 'rotta.jpg').expect(422);
      await upload(tokenA, await plainPng(), 'buona.png', 'image/png').expect(
        201,
      );
      const [{ count }] = await dataSource.query(
        'SELECT count(*)::int AS count FROM assets',
      );
      expect(count).toBe(1);
      expect(await storedFiles()).toHaveLength(3);
    });

    it('se il salvataggio nel DB fallisce, i file già scritti vengono rimossi', async () => {
      const repo = app.get<Repository<Asset>>(getRepositoryToken(Asset));
      const spy = vi
        .spyOn(repo, 'insert')
        .mockRejectedValueOnce(new Error('DB giù'));
      const res = await upload(
        tokenA,
        await plainPng(),
        'a.png',
        'image/png',
      ).expect(500);
      spy.mockRestore();
      expect(res.body).toEqual({
        statusCode: 500,
        code: 'INTERNAL_ERROR',
        message: 'Errore interno del server.',
      });
      expect(await storedFiles()).toEqual([]);
    });
  });

  describe('thumbnail e preview tramite URL firmati', () => {
    it('200 image/webp senza JWT; 403 se la firma è alterata', async () => {
      const { body } = await upload(
        tokenA,
        await jpegWithExif(),
        'a.jpg',
      ).expect(201);
      const thumbUrl = new URL(body.thumbnailUrl);
      const thumb = await http()
        .get(thumbUrl.pathname + thumbUrl.search)
        .buffer(true)
        .parse((res, cb) => {
          const chunks: Buffer[] = [];
          res.on('data', (c: Buffer) => chunks.push(c));
          res.on('end', () => cb(null, Buffer.concat(chunks)));
        })
        .expect(200)
        .expect('Content-Type', 'image/webp')
        .expect('X-Content-Type-Options', 'nosniff');
      expect(thumb.headers['cache-control']).toMatch(/^private, max-age=\d+$/);
      const meta = await sharp(thumb.body as Buffer).metadata();
      expect(Math.max(meta.width!, meta.height!)).toBeLessThanOrEqual(400);

      const prevUrl = new URL(body.previewUrl);
      await http()
        .get(prevUrl.pathname + prevUrl.search)
        .expect(200);

      const bad = await http()
        .get(
          `${thumbUrl.pathname}?exp=${thumbUrl.searchParams.get('exp')}&sig=falsa`,
        )
        .expect(403);
      expect(bad.body.code).toBe('INVALID_MEDIA_URL');
      // la firma della thumbnail non vale per la preview
      await http().get(`${prevUrl.pathname}${thumbUrl.search}`).expect(403);
      await http().get(thumbUrl.pathname).expect(403);
    });
  });

  describe('POST /api/assets/:id/analyze con AI disattivata', () => {
    it('503 AI_UNAVAILABLE e asset invariato', async () => {
      const { body } = await upload(
        tokenA,
        await plainPng(),
        'a.png',
        'image/png',
      ).expect(201);
      const res = await http()
        .post(`/api/assets/${body.id}/analyze`)
        .set(auth(tokenA))
        .expect(503);
      expect(res.body.code).toBe('AI_UNAVAILABLE');
      const after = await http()
        .get(`/api/assets/${body.id}`)
        .set(auth(tokenA))
        .expect(200);
      expect(after.body).toMatchObject({
        aiStatus: 'PENDING',
        aiErrorCode: null,
        aiAnalyzedAt: null,
      });
    });
  });

  describe('GET /api/assets/export.csv', () => {
    const BOM = '\uFEFF';

    async function seedCsv() {
      const png = await plainPng(60, 40);
      const a = await upload(
        tokenA,
        png,
        'maglia-è, "speciale".png',
        'image/png',
      ).expect(201);
      const b = await upload(
        tokenA,
        png,
        '=HYPERLINK("x").png',
        'image/png',
      ).expect(201);
      await upload(tokenB, png, 'altrui.png', 'image/png').expect(201);
      await dataSource.query(
        `UPDATE assets SET tags = '{beige,"maniche corte"}', status = 'APPROVED',
           description = $2 WHERE id = $1`,
        [
          a.body.id,
          'Riga uno; con "virgolette".\nRiga due, accentata: perché.',
        ],
      );
      await dataSource.query(
        `UPDATE assets SET description = '-1+1' WHERE id = $1`,
        [b.body.id],
      );
    }

    it('CSV per Excel: intestazioni, BOM, ";" , CRLF, escaping e formule neutralizzate', async () => {
      await seedCsv();
      const res = await http()
        .get('/api/assets/export.csv')
        .set(auth(tokenA))
        .buffer(true)
        .parse((r, cb) => {
          let data = '';
          r.setEncoding('utf8');
          r.on('data', (c: string) => (data += c));
          r.on('end', () => cb(null, data));
        })
        .expect(200)
        .expect('Content-Type', 'text/csv; charset=utf-8')
        .expect('Cache-Control', 'no-store');
      expect(res.headers['content-disposition']).toMatch(
        /^attachment; filename="icon-export-\d{4}-\d{2}-\d{2}\.csv"$/,
      );
      const csv = res.body as string;
      expect(csv.startsWith(BOM)).toBe(true);
      expect(csv.slice(1).split('\r\n')).toEqual([
        '"Nome file";"Tag";"Descrizione";"Stato";"Nome originale"',
        `"'=HYPERLINK(""x"").png";"";"'-1+1";"Da rivedere";"'=HYPERLINK(""x"").png"`,
        '"maglia-è, ""speciale"".png";"beige, maniche corte";"Riga uno; con ""virgolette"".\nRiga due, accentata: perché.";"Approvata";"maglia-è, ""speciale"".png"',
        '',
      ]);
      expect(csv).not.toContain('altrui.png');
    });

    it('applica gli stessi filtri della galleria', async () => {
      await seedCsv();
      const res = await http()
        .get('/api/assets/export.csv')
        .query({ status: 'APPROVED', tag: 'BEIGE' })
        .set(auth(tokenA))
        .expect(200);
      const lines = res.text.split('\r\n').filter(Boolean);
      expect(lines).toHaveLength(2);
      expect(lines[1]).toContain('Approvata');
      await http()
        .get('/api/assets/export.csv')
        .query({ page: 1 })
        .set(auth(tokenA))
        .expect(400);
    });

    it('richiede autenticazione e non viene confusa con :id', async () => {
      await http().get('/api/assets/export.csv').expect(401);
      const res = await http()
        .get('/api/assets/export.csv')
        .set(auth(tokenB))
        .expect(200);
      expect(res.text).toBe(
        `${BOM}"Nome file";"Tag";"Descrizione";"Stato";"Nome originale"\r\n`,
      );
    });
  });

  describe('galleria, dettaglio e stati', () => {
    /** Crea N asset per l'utente A con nomi e tag noti (i tag simulano l'AI). */
    async function seedGallery() {
      const png = await plainPng(60, 40);
      const ids: string[] = [];
      for (const name of [
        'uno.png',
        'due.png',
        'tre.png',
        'quattro_100%.png',
        'cinque.png',
      ]) {
        const res = await upload(tokenA, png, name, 'image/png').expect(201);
        ids.push(res.body.id);
      }
      await dataSource.query(
        `UPDATE assets SET tags = '{beige,t-shirt}' WHERE id = ANY($1)`,
        [[ids[0], ids[2]]],
      );
      await dataSource.query(
        `UPDATE assets SET tags = '{nero}', status = 'APPROVED' WHERE id = $1`,
        [ids[1]],
      );
      await dataSource.query(
        `UPDATE assets SET status = 'APPROVED' WHERE id = $1`,
        [ids[2]],
      );
      return ids;
    }

    const list = (
      query: Record<string, string | number> = {},
      token = tokenA,
    ) => http().get('/api/assets').query(query).set(auth(token));

    it('paginazione con ordinamento stabile (createdAt DESC, id DESC) e totale', async () => {
      const ids = await seedGallery();
      const p1 = await list({ limit: 2, page: 1 }).expect(200);
      const p2 = await list({ limit: 2, page: 2 }).expect(200);
      const p3 = await list({ limit: 2, page: 3 }).expect(200);
      expect(p1.body).toMatchObject({ total: 5, page: 1, limit: 2 });
      const seen = [...p1.body.items, ...p2.body.items, ...p3.body.items].map(
        (a: { id: string }) => a.id,
      );
      expect(seen).toEqual([...ids].reverse());
      expect(p1.body.items[0]).not.toHaveProperty('previewUrl');
      expect(p1.body.items[0].thumbnailUrl).toContain('/thumbnail?');
    });

    it('default page=1, limit=24; pagina oltre la fine → items vuoti', async () => {
      await seedGallery();
      const res = await list().expect(200);
      expect(res.body).toMatchObject({ total: 5, page: 1, limit: 24 });
      expect((await list({ page: 9 }).expect(200)).body).toEqual({
        items: [],
        total: 5,
        page: 9,
        limit: 24,
      });
    });

    it('filtri per stato, tag (normalizzato), nome, e loro combinazione in AND', async () => {
      const ids = await seedGallery();
      const names = (res: request.Response) =>
        res.body.items.map((a: { originalName: string }) => a.originalName);

      expect(names(await list({ status: 'APPROVED' }))).toEqual([
        'tre.png',
        'due.png',
      ]);
      expect(names(await list({ tag: '  BEIGE ' }))).toEqual([
        'tre.png',
        'uno.png',
      ]);
      expect(names(await list({ tag: 'beige', status: 'APPROVED' }))).toEqual([
        'tre.png',
      ]);
      expect(names(await list({ tag: 'beige', status: 'REJECTED' }))).toEqual(
        [],
      );
      expect(names(await list({ q: 'UNO' }))).toEqual(['uno.png']);
      // % e _ sono caratteri letterali, non jolly
      expect(names(await list({ q: '100%' }))).toEqual(['quattro_100%.png']);
      expect(names(await list({ q: '_' }))).toEqual(['quattro_100%.png']);
      expect((await list({ status: 'PENDING_REVIEW' })).body.total).toBe(3);
      expect(ids).toHaveLength(5);
    });

    it('400 INVALID_INPUT per query non valide', async () => {
      const invalid: Record<string, string | number>[] = [
        { limit: 101 },
        { limit: 0 },
        { page: 0 },
        { page: 'abc' },
        { status: 'DELETED' },
        { sconosciuto: 1 },
      ];
      for (const query of invalid) {
        const res = await list(query).expect(400);
        expect(res.body.code).toBe('INVALID_INPUT');
      }
    });

    it('isolamento tra utenti: lista, dettaglio e stato', async () => {
      const [id] = await seedGallery();
      expect((await list({}, tokenB).expect(200)).body.total).toBe(0);
      const other = await http()
        .get(`/api/assets/${id}`)
        .set(auth(tokenB))
        .expect(404);
      expect(other.body.code).toBe('ASSET_NOT_FOUND');
      await http()
        .patch(`/api/assets/${id}/status`)
        .set(auth(tokenB))
        .send({ status: 'APPROVED' })
        .expect(404);
      const mine = await http()
        .get(`/api/assets/${id}`)
        .set(auth(tokenA))
        .expect(200);
      expect(mine.body.status).toBe('PENDING_REVIEW');
    });

    it('dettaglio: previewUrl presente; ID inesistente o non UUID → 404', async () => {
      const [id] = await seedGallery();
      const res = await http()
        .get(`/api/assets/${id}`)
        .set(auth(tokenA))
        .expect(200);
      expect(res.body.previewUrl).toContain('/preview?');
      for (const bad of [
        '00000000-0000-4000-8000-000000000000',
        'non-un-uuid',
      ]) {
        const r = await http()
          .get(`/api/assets/${bad}`)
          .set(auth(tokenA))
          .expect(404);
        expect(r.body.code).toBe('ASSET_NOT_FOUND');
      }
    });

    it('PATCH status: aggiorna, è reversibile e rifiuta valori non validi', async () => {
      const [id] = await seedGallery();
      const patch = (body: object) =>
        http().patch(`/api/assets/${id}/status`).set(auth(tokenA)).send(body);

      const approved = await patch({ status: 'APPROVED' }).expect(200);
      expect(approved.body).toMatchObject({ id, status: 'APPROVED' });
      expect(approved.body.previewUrl).toBeDefined();
      await patch({ status: 'REJECTED' }).expect(200);
      const back = await patch({ status: 'PENDING_REVIEW' }).expect(200);
      expect(back.body.status).toBe('PENDING_REVIEW');

      for (const body of [
        { status: 'DELETED' },
        {},
        { status: 'APPROVED', tags: ['x'] },
      ]) {
        expect((await patch(body).expect(400)).body.code).toBe('INVALID_INPUT');
      }
      await http()
        .patch(`/api/assets/${id}/status`)
        .send({ status: 'APPROVED' })
        .expect(401);
    });
  });
});
