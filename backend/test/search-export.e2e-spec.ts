import type { INestApplication } from '@nestjs/common';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import type { DataSource } from 'typeorm';
import { seedDemoUser } from '../src/database/seeds/demo-user.seed.js';
import { plainPng } from './support/images.js';
import { sessionToken } from './support/session.js';

const BOM = '﻿';
/** Righe di dati di un CSV (senza BOM, intestazione e riga finale vuota). */
const csvRows = (text: string) =>
  text.replace(BOM, '').split('\r\n').slice(1).filter(Boolean);
const names = (res: request.Response) =>
  (res.body.items as Array<{ originalName: string }>).map(
    (a) => a.originalName,
  );

describe('Ricerca ed export esteso (e2e, PostgreSQL reale)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let storageDir: string;
  let tokenA: string;
  let tokenB: string;
  const ids: Record<string, string> = {};
  let otherId: string;

  const http = () => request(app.getHttpServer());
  const auth = (t = tokenA) => ({ Authorization: `Bearer ${t}` });
  const list = (query: Record<string, string | number>, t = tokenA) =>
    http()
      .get('/api/assets')
      .query({ limit: 100, ...query })
      .set(auth(t));
  const exportGet = (query: Record<string, string | number> = {}, t = tokenA) =>
    http().get('/api/assets/export.csv').query(query).set(auth(t));
  const exportPost = (body: object, t = tokenA) =>
    http().post('/api/assets/export.csv').set(auth(t)).send(body);

  async function upload(name: string, t = tokenA) {
    const res = await http()
      .post('/api/assets')
      .set(auth(t))
      .attach('file', await plainPng(40, 30), {
        filename: name,
        contentType: 'image/png',
      })
      .expect(201);
    return res.body.id as string;
  }

  beforeAll(async () => {
    storageDir = await mkdtemp(path.join(tmpdir(), 'icon-e2e-search-'));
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

    // dati noti, in ordine di caricamento (la galleria li restituisce dal più recente)
    const fixtures: Array<[string, string[], string | null, string]> = [
      [
        'colazione.png',
        ['tazzina', 'bianco', 'still life'],
        'Tazzina da caffè in ceramica.',
        'APPROVED',
      ],
      [
        'mug.png',
        ['tazza grande', 'blu'],
        'Mug blu con manico.',
        'PENDING_REVIEW',
      ],
      [
        'IMG_0003.png',
        ['borsa', 'nero'],
        'Borsa nera; con "tracolla".',
        'REJECTED',
      ],
      [
        'sconto_100%.png',
        ['t-shirt', 'beige'],
        '=SOMMA(A1:A2) formula sospetta',
        'APPROVED',
      ],
      ['vaso.png', ['ceramica', 'verde'], null, 'PENDING_REVIEW'],
    ];
    for (const [name, tags, description, status] of fixtures) {
      ids[name] = await upload(name);
      await dataSource.query(
        'UPDATE assets SET tags = $2, description = $3, status = $4 WHERE id = $1',
        [ids[name], tags, description, status],
      );
    }
    otherId = await upload('tazzina-altrui.png', tokenB);
    await dataSource.query(
      `UPDATE assets SET tags = '{tazzina}' WHERE id = $1`,
      [otherId],
    );
  });

  afterAll(async () => {
    await app.close();
    await rm(storageDir, { recursive: true, force: true });
  });

  describe('ricerca', () => {
    it('tag: corrispondenza parziale e senza distinzione maiuscole/minuscole', async () => {
      expect(names(await list({ tag: 'tazz' }).expect(200)).sort()).toEqual([
        'colazione.png',
        'mug.png',
      ]);
      expect(names(await list({ tag: 'TAZZINA' }))).toEqual(['colazione.png']);
      expect(names(await list({ tag: 'still' }))).toEqual(['colazione.png']);
      expect(names(await list({ tag: 'inesistente' }))).toEqual([]);
    });

    it('tag: % e _ sono letterali; il filtro resta sul singolo tag', async () => {
      expect(names(await list({ tag: '%' }))).toEqual([]);
      expect(names(await list({ tag: '_' }))).toEqual([]);
      // "o n" non attraversa due tag diversi ("nero" e "borsa")
      expect(names(await list({ tag: 'a n' }))).toEqual([]);
    });

    it('q: cerca in nome file, tag e descrizione', async () => {
      expect(names(await list({ q: 'IMG_00' }))).toEqual(['IMG_0003.png']); // nome
      expect(names(await list({ q: 'tazzin' }))).toEqual(['colazione.png']); // tag
      expect(names(await list({ q: 'CERAMICA' })).sort()).toEqual([
        'colazione.png',
        'vaso.png',
      ]); // descrizione e tag
      expect(names(await list({ q: '100%' }))).toEqual(['sconto_100%.png']); // % letterale
      expect(names(await list({ q: 'manico' }))).toEqual(['mug.png']);
    });

    it('combinazione in AND con lo stato; paginazione reale con totale', async () => {
      expect(names(await list({ q: 'ceramica', status: 'APPROVED' }))).toEqual([
        'colazione.png',
      ]);
      expect(names(await list({ tag: 'tazz', q: 'mug' }))).toEqual(['mug.png']);
      const p1 = await list({ q: 'a', limit: 2, page: 1 }).expect(200);
      const p2 = await list({ q: 'a', limit: 2, page: 2 }).expect(200);
      expect(p1.body.total).toBe(p2.body.total);
      expect(p1.body.items).toHaveLength(2);
      expect(new Set([...names(p1), ...names(p2)]).size).toBe(
        names(p1).length + names(p2).length,
      );
    });

    it('isolamento: mai risultati di altri utenti', async () => {
      expect(names(await list({ tag: 'tazzina' }))).not.toContain(
        'tazzina-altrui.png',
      );
      expect(names(await list({ tag: 'tazzina' }, tokenB))).toEqual([
        'tazzina-altrui.png',
      ]);
    });
  });

  describe('export CSV', () => {
    it('intero archivio (GET senza parametri, compatibile): tutte le righe, senza paginazione', async () => {
      const res = await exportGet()
        .expect(200)
        .expect('Content-Type', 'text/csv; charset=utf-8');
      expect(res.headers['x-export-count']).toBe('5');
      expect(csvRows(res.text)).toHaveLength(5);
      expect(res.text).not.toContain('altrui');
    });

    it('stessa ricerca della galleria (tag parziale e q)', async () => {
      const res = await exportGet({ tag: 'tazz' }).expect(200);
      expect(res.headers['x-export-count']).toBe('2');
      expect(csvRows(res.text).map((r) => r.split(';')[0])).toEqual([
        '"mug.png"',
        '"colazione.png"',
      ]);
      expect(
        (await exportGet({ q: 'ceramica' })).headers['x-export-count'],
      ).toBe('2');
    });

    it('per stato: approvate, da rivedere, scartate', async () => {
      const count = async (status: string) =>
        (await exportGet({ status }).expect(200)).headers['x-export-count'];
      expect(await count('APPROVED')).toBe('2');
      expect(await count('PENDING_REVIEW')).toBe('2');
      expect(await count('REJECTED')).toBe('1');
      expect(csvRows((await exportGet({ status: 'REJECTED' })).text)[0]).toBe(
        '"IMG_0003.png";"borsa, nero";"Borsa nera; con ""tracolla"".";"Scartata";"IMG_0003.png"',
      );
    });

    it('ultime N caricate, anche combinate con i filtri', async () => {
      const last2 = await exportGet({ latest: 2 }).expect(200);
      expect(csvRows(last2.text).map((r) => r.split(';')[0])).toEqual([
        '"vaso.png"',
        '"sconto_100%.png"',
      ]);
      const lastApproved = await exportGet({
        latest: 1,
        status: 'APPROVED',
      }).expect(200);
      expect(csvRows(lastApproved.text)[0]).toContain('sconto_100%.png');
    });

    it('selezione per ID (POST): solo gli ID del proprietario, ordinamento della galleria', async () => {
      const res = await exportPost({
        ids: [ids['colazione.png'], ids['IMG_0003.png'], otherId],
      }).expect(200);
      expect(res.headers['x-export-count']).toBe('2'); // l'ID di un altro utente è ignorato
      expect(res.headers['content-disposition']).toMatch(
        /attachment; filename="icon-export-/,
      );
      expect(csvRows(res.text).map((r) => r.split(';')[0])).toEqual([
        '"IMG_0003.png"',
        '"colazione.png"',
      ]);
      expect(res.text).not.toContain('altrui');
    });

    it('POST con filtri e selezione insieme (AND); POST senza ids = come la GET', async () => {
      const both = await exportPost({
        ids: [ids['colazione.png'], ids['mug.png']],
        status: 'APPROVED',
      }).expect(200);
      expect(both.headers['x-export-count']).toBe('1');
      expect((await exportPost({}).expect(200)).headers['x-export-count']).toBe(
        '5',
      );
    });

    it('protezione delle formule mantenuta', async () => {
      const res = await exportPost({ ids: [ids['sconto_100%.png']] }).expect(
        200,
      );
      expect(csvRows(res.text)[0]).toBe(
        `"sconto_100%.png";"t-shirt, beige";"'=SOMMA(A1:A2) formula sospetta";"Approvata";"sconto_100%.png"`,
      );
    });

    it('validazione: ID, limiti e parametri sconosciuti → 400 INVALID_INPUT', async () => {
      const bad: object[] = [
        { ids: [] },
        { ids: ['non-un-uuid'] },
        { ids: [ids['mug.png'], ids['mug.png']] },
        { ids: 'x' },
        { ids: Array.from({ length: 1001 }, () => crypto.randomUUID()) },
        { latest: 0 },
        { latest: 10001 },
        { status: 'CANCELLATA' },
        { sconosciuto: true },
      ];
      for (const body of bad) {
        const res = await exportPost(body).expect(400);
        expect(res.body.code).toBe('INVALID_INPUT');
      }
      const badQueries: Array<Record<string, string | number>> = [
        { latest: 'tutte' },
        { page: 1 },
        { ids: ids['mug.png'] },
      ];
      for (const query of badQueries) {
        expect((await exportGet(query).expect(400)).body.code).toBe(
          'INVALID_INPUT',
        );
      }
    });

    it('autenticazione richiesta su GET e POST', async () => {
      await http().get('/api/assets/export.csv').expect(401);
      await http().post('/api/assets/export.csv').send({}).expect(401);
    });
  });
});
