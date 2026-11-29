import type { INestApplication } from '@nestjs/common';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import type { DataSource } from 'typeorm';
import { seedDemoUser } from '../src/database/seeds/demo-user.seed.js';
import {
  delayed,
  ok,
  reply,
  startFakeAiProvider,
  VALID_OUTPUT,
} from './support/fake-ai-provider.js';
import { jpegWithExif } from './support/images.js';
import { sessionToken } from './support/session.js';

describe('Analisi AI (e2e, PostgreSQL reale e provider finto locale)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let storageDir: string;
  let provider: Awaited<ReturnType<typeof startFakeAiProvider>>;
  let tokenA: string;
  let tokenB: string;
  let photo: Buffer;

  const http = () => request(app.getHttpServer());
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
  const analyze = (id: string, body: object = {}, token = tokenA) =>
    http().post(`/api/assets/${id}/analyze`).set(auth(token)).send(body);
  const getAsset = async (id: string) =>
    (await http().get(`/api/assets/${id}`).set(auth(tokenA)).expect(200)).body;
  const uploadOne = async () =>
    (
      await http()
        .post('/api/assets')
        .set(auth(tokenA))
        .attach('file', photo, {
          filename: 'maglia-riservata.jpg',
          contentType: 'image/jpeg',
        })
        .expect(201)
    ).body.id as string;

  beforeAll(async () => {
    provider = await startFakeAiProvider();
    storageDir = await mkdtemp(path.join(tmpdir(), 'icon-e2e-ai-'));
    Object.assign(process.env, {
      STORAGE_LOCAL_DIR: storageDir,
      AI_PROVIDER: 'openrouter',
      AI_API_KEY: 'chiave-di-test',
      AI_MODEL: 'test/vision',
      AI_BASE_URL: provider.baseUrl,
      AI_TIMEOUT_MS: '400',
      AI_MAX_RETRIES: '1',
      AI_RETRY_BASE_DELAY_MS: '10',
      // limiti di default: la foto sintetica è da 6 MP
      MAX_UPLOAD_BYTES: '26214400',
      MAX_IMAGE_PIXELS: '100000000',
    });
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
      const res = await http()
        .post('/api/auth/login')
        .send({ email, password: 'password-demo-sicura' });
      tokens.push(sessionToken(res));
    }
    [tokenA, tokenB] = tokens;
    photo = await jpegWithExif(3000, 2000);
  });

  afterAll(async () => {
    await app.close();
    await provider.close();
    await rm(storageDir, { recursive: true, force: true });
  });

  beforeEach(async () => {
    provider.reset();
    // pause e quote dei provider sono in memoria: ogni test parte da zero
    const { AiService } = await import('../src/ai/ai.service.js');
    app.get(AiService).resetProviderState();
  });

  it('200: analisi completata, dati validati e tag uniti; stato di revisione invariato', async () => {
    const id = await uploadOne();
    const res = await analyze(id).expect(200);

    expect(res.body).toMatchObject({
      id,
      status: 'PENDING_REVIEW',
      aiStatus: 'COMPLETED',
      aiErrorCode: null,
      color: 'beige',
      productType: 't-shirt',
      background: 'grigio neutro',
      tags: [
        'beige',
        't-shirt',
        'grigio neutro',
        'still life',
        'maniche corte',
        'girocollo',
      ],
      description: VALID_OUTPUT.description,
      aiAnalyzedAt: expect.any(String),
    });
    expect(res.body.previewUrl).toBeDefined();
    // il tag prodotto dall'AI è subito filtrabile in galleria
    const list = await http()
      .get('/api/assets')
      .query({ tag: 'Girocollo' })
      .set(auth(tokenA));
    expect(list.body.total).toBe(1);
  });

  it('al provider va solo un JPEG ridotto (≤1024 px), con chiave e preferenze sui dati', async () => {
    const id = await uploadOne();
    await analyze(id).expect(200);

    const [req] = provider.requests;
    expect(req.headers.authorization).toBe('Bearer chiave-di-test');
    expect(req.body.model).toBe('test/vision');
    expect(req.body.provider).toEqual({
      data_collection: 'deny',
      require_parameters: true,
      zdr: true,
    });
    expect(req.body.response_format).toMatchObject({ type: 'json_schema' });
    // nessun dato dell'asset oltre all'immagine (nome file, EXIF...)
    expect(req.raw).not.toContain('maglia-riservata');
    expect(req.raw).not.toContain('Canon');

    const content = req.body.messages[1].content as Array<{
      image_url?: { url: string };
    }>;
    const url = content.find((p) => p.image_url)!.image_url!.url;
    expect(url.startsWith('data:image/jpeg;base64,')).toBe(true);
    const sent = Buffer.from(url.split(',')[1], 'base64');
    const meta = await sharp(sent).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(['jpeg', 1024, 683]);
    expect(meta.exif).toBeUndefined();
    expect(sent.length).toBeLessThan(photo.length);
  });

  it('output non conforme: 502 AI_INVALID_RESPONSE, stato FAILED, foto intatta; Riprova funziona', async () => {
    const id = await uploadOne();
    provider.queue.push(ok({ ...VALID_OUTPUT, brand: 'Inventata' }));
    const res = await analyze(id).expect(502);
    expect(res.body).toMatchObject({ code: 'AI_INVALID_RESPONSE' });
    expect(provider.requests).toHaveLength(1); // nessun retry per output non valido

    const failed = await getAsset(id);
    expect(failed).toMatchObject({
      aiStatus: 'FAILED',
      aiErrorCode: 'AI_INVALID_RESPONSE',
      tags: [],
    });
    const thumb = new URL(failed.thumbnailUrl);
    await http()
      .get(thumb.pathname + thumb.search)
      .expect(200);

    const retry = await analyze(id).expect(200);
    expect(retry.body).toMatchObject({
      aiStatus: 'COMPLETED',
      aiErrorCode: null,
    });
  });

  it('JSON non valido o testo libero: AI_INVALID_RESPONSE', async () => {
    const id = await uploadOne();
    provider.queue.push(reply('Ecco una bella maglietta beige!'));
    expect((await analyze(id).expect(502)).body.code).toBe(
      'AI_INVALID_RESPONSE',
    );
  });

  it('timeout: un retry, poi 504 AI_TIMEOUT e stato FAILED', async () => {
    const id = await uploadOne();
    provider.queue.push(delayed(1500), delayed(1500));
    const res = await analyze(id).expect(504);
    expect(res.body.code).toBe('AI_TIMEOUT');
    expect(provider.requests).toHaveLength(2);
    expect(await getAsset(id)).toMatchObject({
      aiStatus: 'FAILED',
      aiErrorCode: 'AI_TIMEOUT',
    });
  });

  it('429 del provider: nessuna ripetizione sullo stesso provider, 503 AI_RATE_LIMITED', async () => {
    const id = await uploadOne();
    provider.queue.push(reply(null, 429, { 'Retry-After': '0' }));
    const res = await analyze(id).expect(503);
    expect(res.body.code).toBe('AI_RATE_LIMITED');
    expect(provider.requests).toHaveLength(1);
  });

  it('429 persistente: 503 AI_RATE_LIMITED', async () => {
    const id = await uploadOne();
    provider.queue.push(reply(null, 429), reply(null, 429));
    expect((await analyze(id).expect(503)).body.code).toBe('AI_RATE_LIMITED');
  });

  it('errore definitivo del provider (401): nessun retry, 502 AI_PROVIDER_ERROR', async () => {
    const id = await uploadOne();
    provider.queue.push(reply(null, 401));
    expect((await analyze(id).expect(502)).body.code).toBe('AI_PROVIDER_ERROR');
    expect(provider.requests).toHaveLength(1);
  });

  it('analisi completata: 409 senza force; con force sostituisce i dati e non tocca lo stato', async () => {
    const id = await uploadOne();
    await analyze(id).expect(200);
    await http()
      .patch(`/api/assets/${id}/status`)
      .set(auth(tokenA))
      .send({ status: 'APPROVED' })
      .expect(200);

    const conflict = await analyze(id).expect(409);
    expect(conflict.body.code).toBe('AI_ALREADY_COMPLETED');
    expect(provider.requests).toHaveLength(1);

    provider.queue.push(ok({ ...VALID_OUTPUT, color: 'nero', tags: [] }));
    const forced = await analyze(id, { force: true }).expect(200);
    expect(forced.body).toMatchObject({ status: 'APPROVED', color: 'nero' });
    expect(forced.body.tags).toEqual([
      'nero',
      't-shirt',
      'grigio neutro',
      'still life',
    ]);
  });

  it('errore in una nuova analisi: i dati AI precedenti restano', async () => {
    const id = await uploadOne();
    await analyze(id).expect(200);
    provider.queue.push(reply(null, 401));
    await analyze(id, { force: true }).expect(502);
    expect(await getAsset(id)).toMatchObject({
      aiStatus: 'FAILED',
      aiErrorCode: 'AI_PROVIDER_ERROR',
      color: 'beige',
      description: VALID_OUTPUT.description,
    });
  });

  it("richieste concorrenti sullo stesso asset: una sola analisi, l'altra 409", async () => {
    const id = await uploadOne();
    provider.queue.push(delayed(200));
    const [a, b] = await Promise.all([analyze(id), analyze(id)]);
    expect([a.status, b.status].sort((x, y) => x - y)).toEqual([200, 409]);
    expect([a, b].find((r) => r.status === 409)!.body.code).toBe(
      'AI_ANALYSIS_IN_PROGRESS',
    );
    expect(provider.requests).toHaveLength(1);
  });

  it('PROCESSING recente → 409; PROCESSING interrotto da tempo → ripartenza', async () => {
    const id = await uploadOne();
    await dataSource.query(
      `UPDATE assets SET ai_status = 'PROCESSING', ai_started_at = now() WHERE id = $1`,
      [id],
    );
    expect((await analyze(id).expect(409)).body.code).toBe(
      'AI_ANALYSIS_IN_PROGRESS',
    );
    await dataSource.query(
      `UPDATE assets SET ai_started_at = now() - interval '1 day' WHERE id = $1`,
      [id],
    );
    expect((await analyze(id).expect(200)).body.aiStatus).toBe('COMPLETED');
  });

  it('ZDR obbligatoria e modello senza endpoint ZDR: 503 AI_NO_COMPATIBLE_PROVIDER, nessun ripiego', async () => {
    const id = await uploadOne();
    provider.capabilities.zdr = false;
    const res = await analyze(id).expect(503);
    expect(res.body.code).toBe('AI_NO_COMPATIBLE_PROVIDER');
    // una sola richiesta, sempre con zdr: true (mai ripetuta senza il vincolo)
    expect(provider.requests).toHaveLength(1);
    expect(
      provider.requests.every(
        (r) => (r.body.provider as { zdr?: boolean }).zdr,
      ),
    ).toBe(true);
    expect(await getAsset(id)).toMatchObject({
      aiStatus: 'FAILED',
      aiErrorCode: 'AI_NO_COMPATIBLE_PROVIDER',
      tags: [],
    });
  });

  it('JSON Schema non supportato dal modello: AI_NO_COMPATIBLE_PROVIDER (serve json_object)', async () => {
    const id = await uploadOne();
    provider.capabilities.jsonSchema = false;
    expect((await analyze(id).expect(503)).body.code).toBe(
      'AI_NO_COMPATIBLE_PROVIDER',
    );
    expect(provider.requests).toHaveLength(1);
  });

  it('protezione: 401 senza token, 404 per asset altrui o ID non valido, 400 per body non valido', async () => {
    const id = await uploadOne();
    await http().post(`/api/assets/${id}/analyze`).send({}).expect(401);
    expect((await analyze(id, {}, tokenB).expect(404)).body.code).toBe(
      'ASSET_NOT_FOUND',
    );
    await analyze('non-un-uuid').expect(404);
    expect((await analyze(id, { force: 'sì' }).expect(400)).body.code).toBe(
      'INVALID_INPUT',
    );
    expect((await analyze(id, { extra: 1 }).expect(400)).body.code).toBe(
      'INVALID_INPUT',
    );
    expect(provider.requests).toHaveLength(0);
    expect((await getAsset(id)).aiStatus).toBe('PENDING');
  });
});
