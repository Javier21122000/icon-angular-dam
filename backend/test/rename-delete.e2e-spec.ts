import type { INestApplication } from '@nestjs/common';
import { readdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import type { DataSource } from 'typeorm';
import { seedDemoUser } from '../src/database/seeds/demo-user.seed.js';
import { StorageCleanupService } from '../src/storage/cleanup/storage-cleanup.service.js';
import { StorageService } from '../src/storage/storage.service.js';
import { jpegWithExif, plainPng } from './support/images.js';
import { sessionToken } from './support/session.js';

describe('Rinomina ed eliminazione (e2e, PostgreSQL reale, storage locale)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let storageDir: string;
  let tokenA: string;
  let tokenB: string;

  const http = () => request(app.getHttpServer());
  const auth = (t = tokenA) => ({ Authorization: `Bearer ${t}` });
  const rename = (id: string, name: unknown, t = tokenA) =>
    http().patch(`/api/assets/${id}/name`).set(auth(t)).send({ name });
  const remove = (id: string, t = tokenA) =>
    http().delete(`/api/assets/${id}`).set(auth(t));
  const dbRow = async (id: string) =>
    (await dataSource.query('SELECT * FROM assets WHERE id = $1', [id]))[0] as
      Record<string, unknown> | undefined;
  /** File dell'asset presenti nello storage. */
  const filesOf = async (id: string) => {
    const all = await readdir(storageDir, { recursive: true }).catch(
      () => [] as string[],
    );
    return all
      .filter((f) => f.includes(id) && /\.(jpg|png|webp)$/.test(f))
      .sort();
  };

  async function upload(name = 'IMG_0001.jpg', t = tokenA, buffer?: Buffer) {
    const res = await http()
      .post('/api/assets')
      .set(auth(t))
      .attach('file', buffer ?? (await jpegWithExif(800, 600)), {
        filename: name,
        contentType: 'image/jpeg',
      })
      .expect(201);
    return res.body as { id: string; thumbnailUrl: string; previewUrl: string };
  }

  beforeAll(async () => {
    storageDir = await mkdtemp(path.join(tmpdir(), 'icon-e2e-rename-'));
    process.env.STORAGE_LOCAL_DIR = storageDir;
    process.env.STORAGE_CLEANUP_INTERVAL_SECONDS = '0';
    const { createTestApp } = await import('./support/test-app.js');
    ({ app, dataSource } = await createTestApp());
    await dataSource.query('TRUNCATE TABLE storage_deletions');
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

  describe('PATCH /api/assets/:id/name', () => {
    it('cambia solo il nome visualizzato: originale, chiavi, EXIF, stato e AI invariati', async () => {
      const { id } = await upload('IMG_0001.jpg');
      await dataSource.query(
        `UPDATE assets SET tags = '{tazzina}', description = 'Tazzina.', ai_status = 'COMPLETED', status = 'APPROVED' WHERE id = $1`,
        [id],
      );
      const before = await dbRow(id);

      const res = await rename(id, '  Tazzina rossa  ').expect(200);
      expect(res.body).toMatchObject({
        id,
        displayName: 'Tazzina rossa.jpg',
        originalName: 'IMG_0001.jpg',
        cameraMake: 'Canon',
        status: 'APPROVED',
        aiStatus: 'COMPLETED',
        tags: ['tazzina'],
        description: 'Tazzina.',
      });
      const after = await dbRow(id);
      for (const col of [
        'original_name',
        'original_key',
        'thumbnail_key',
        'preview_key',
        'size_bytes',
        'captured_at',
        'camera_model',
        'tags',
        'description',
        'ai_status',
        'status',
      ]) {
        expect(after![col]).toEqual(before![col]);
      }
      expect(await filesOf(id)).toHaveLength(3);
    });

    it('galleria, dettaglio, ricerca e CSV usano il nuovo nome; il nome originale resta cercabile', async () => {
      const { id } = await upload('DSC_9999.jpg');
      await rename(id, 'Vaso blu.JPEG').expect(200);

      const detail = await http()
        .get(`/api/assets/${id}`)
        .set(auth())
        .expect(200);
      expect(detail.body.displayName).toBe('Vaso blu.JPEG');
      const byNew = await http()
        .get('/api/assets')
        .query({ q: 'vaso BLU' })
        .set(auth())
        .expect(200);
      expect(byNew.body.items.map((a: { id: string }) => a.id)).toContain(id);
      const byOriginal = await http()
        .get('/api/assets')
        .query({ q: 'DSC_9999' })
        .set(auth())
        .expect(200);
      expect(byOriginal.body.items[0]).toMatchObject({
        id,
        displayName: 'Vaso blu.JPEG',
      });

      const csv = await http()
        .post('/api/assets/export.csv')
        .set(auth())
        .send({ ids: [id] })
        .expect(200);
      const [header, row] = csv.text.replace('﻿', '').split('\r\n');
      expect(header).toBe(
        '"Nome file";"Tag";"Descrizione";"Stato";"Nome originale"',
      );
      expect(row).toBe('"Vaso blu.JPEG";"";"";"Da rivedere";"DSC_9999.jpg"');
    });

    it('validazione: estensione incoerente, caratteri vietati, lunghezza, tipo, campi extra', async () => {
      const { id } = await upload();
      const cases: unknown[] = [
        'foto.png',
        'a/b.jpg',
        '../x',
        'riga\nnuova',
        '',
        '   ',
        'x'.repeat(256),
        42,
        null,
      ];
      for (const name of cases) {
        const res = await rename(id, name).expect(400);
        expect(res.body.code).toBe('INVALID_INPUT');
      }
      expect(
        (await rename(id, 'foto.png').expect(400)).body.details[0],
      ).toMatch(/non coerente/);
      await http()
        .patch(`/api/assets/${id}/name`)
        .set(auth())
        .send({ name: 'ok', status: 'APPROVED' })
        .expect(400);
      expect((await dbRow(id))!.display_name).toBe('IMG_0001.jpg');
    });

    it('isolamento e protezione: 404 per asset altrui o ID non valido, 401 senza token', async () => {
      const { id } = await upload();
      expect((await rename(id, 'mio', tokenB).expect(404)).body.code).toBe(
        'ASSET_NOT_FOUND',
      );
      await rename('non-un-uuid', 'x').expect(404);
      await http()
        .patch(`/api/assets/${id}/name`)
        .send({ name: 'x' })
        .expect(401);
      expect((await dbRow(id))!.display_name).toBe('IMG_0001.jpg');
    });
  });

  describe('DELETE /api/assets/:id', () => {
    it('204: rimuove record, originale, thumbnail e preview; immagini non più servite', async () => {
      const { id, thumbnailUrl } = await upload();
      expect(await filesOf(id)).toHaveLength(3);
      const res = await remove(id).expect(204);
      expect(res.text).toBe('');

      expect(await dbRow(id)).toBeUndefined();
      expect(await filesOf(id)).toEqual([]);
      expect(await app.get(StorageCleanupService).pendingCount()).toBe(0);
      await http().get(`/api/assets/${id}`).set(auth()).expect(404);
      const thumb = new URL(thumbnailUrl);
      expect(
        (
          await http()
            .get(thumb.pathname + thumb.search)
            .expect(404)
        ).body.code,
      ).toBe('ASSET_NOT_FOUND');
      // seconda eliminazione: l'asset non esiste più
      expect((await remove(id).expect(404)).body.code).toBe('ASSET_NOT_FOUND');
    });

    it('isolamento: un altro utente riceve 404 e i file restano', async () => {
      const { id } = await upload();
      await remove(id, tokenB).expect(404);
      expect(await dbRow(id)).toBeDefined();
      expect(await filesOf(id)).toHaveLength(3);
      await remove('non-un-uuid').expect(404);
      await http().delete(`/api/assets/${id}`).expect(401);
    });

    it('Scartata non è Eliminata: lo stato REJECTED conserva foto e file', async () => {
      const { id } = await upload();
      await http()
        .patch(`/api/assets/${id}/status`)
        .set(auth())
        .send({ status: 'REJECTED' })
        .expect(200);
      expect(
        (await http().get(`/api/assets/${id}`).set(auth()).expect(200)).body
          .status,
      ).toBe('REJECTED');
      expect(await filesOf(id)).toHaveLength(3);
      await remove(id).expect(204);
      expect(await filesOf(id)).toEqual([]);
    });

    it('analisi AI in corso: 409 e nulla viene eliminato; analisi interrotta da tempo: eliminabile', async () => {
      const { id } = await upload();
      await dataSource.query(
        `UPDATE assets SET ai_status = 'PROCESSING', ai_started_at = now() WHERE id = $1`,
        [id],
      );
      expect((await remove(id).expect(409)).body.code).toBe(
        'AI_ANALYSIS_IN_PROGRESS',
      );
      expect(await dbRow(id)).toBeDefined();
      expect(await filesOf(id)).toHaveLength(3);

      await dataSource.query(
        `UPDATE assets SET ai_started_at = now() - interval '1 day' WHERE id = $1`,
        [id],
      );
      await remove(id).expect(204);
      expect(await filesOf(id)).toEqual([]);
    });

    it('errore dello storage: record eliminato, file in coda e rimossi alla ripresa', async () => {
      const { id } = await upload();
      const storage = app.get(StorageService);
      const spy = vi
        .spyOn(storage, 'delete')
        .mockRejectedValue(new Error('storage non raggiungibile'));

      await remove(id).expect(204);
      expect(await dbRow(id)).toBeUndefined(); // nessun record senza file visibile all'utente
      expect(await filesOf(id)).toHaveLength(3); // file non ancora rimossi...
      const queued = await dataSource.query(
        'SELECT object_key, attempts, last_error FROM storage_deletions',
      );
      expect(queued).toHaveLength(3); // ...ma in coda, non orfani
      expect(queued[0]).toMatchObject({
        attempts: 1,
        last_error: 'storage non raggiungibile',
      });

      // ripresa: storage di nuovo disponibile e tentativo scaduto
      spy.mockRestore();
      await dataSource.query(
        `UPDATE storage_deletions SET next_attempt_at = now()`,
      );
      expect(await app.get(StorageCleanupService).processDue()).toBe(0);
      expect(await filesOf(id)).toEqual([]);
      expect(await app.get(StorageCleanupService).pendingCount()).toBe(0);
    });

    it('errore parziale: rimosso ciò che si può, in coda solo il resto', async () => {
      const { id } = await upload();
      const storage = app.get(StorageService);
      const original = storage.delete.bind(storage);
      const spy = vi
        .spyOn(storage, 'delete')
        .mockImplementation((key) =>
          key.includes('preview')
            ? Promise.reject(new Error('timeout'))
            : original(key),
        );
      await remove(id).expect(204);
      spy.mockRestore();
      expect(await filesOf(id)).toEqual([
        expect.stringContaining('preview.webp'),
      ]);
      const queued = await dataSource.query(
        'SELECT object_key FROM storage_deletions',
      );
      expect(queued).toEqual([
        { object_key: expect.stringContaining('preview.webp') },
      ]);
      await dataSource.query(
        `UPDATE storage_deletions SET next_attempt_at = now()`,
      );
      await app.get(StorageCleanupService).processDue();
      expect(await filesOf(id)).toEqual([]);
    });

    it("dopo l'eliminazione: ricerca, totale ed export non includono la foto", async () => {
      const { id } = await upload(
        'da-eliminare.png',
        tokenA,
        await plainPng(40, 30),
      );
      await remove(id).expect(204);
      const list = await http()
        .get('/api/assets')
        .query({ q: 'da-eliminare' })
        .set(auth())
        .expect(200);
      expect(list.body).toMatchObject({ items: [], total: 0 });
      const csv = await http()
        .post('/api/assets/export.csv')
        .set(auth())
        .send({ ids: [id] })
        .expect(200);
      expect(csv.headers['x-export-count']).toBe('0');
    });
  });
});
