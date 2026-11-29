import type { INestApplication } from '@nestjs/common';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import type { DataSource } from 'typeorm';
import { seedDemoUser } from '../src/database/seeds/demo-user.seed.js';
import { reply, startFakeAiProvider } from './support/fake-ai-provider.js';
import { jpegWithExif, plainPng } from './support/images.js';
import { sessionToken } from './support/session.js';

const QUOTA = {
  'x-ratelimit-limit-requests': '1000',
  'x-ratelimit-remaining-requests': '990',
  'x-ratelimit-reset-requests': '2m',
  'x-ratelimit-limit-tokens': '8000',
  'x-ratelimit-remaining-tokens': '7000',
  'x-ratelimit-reset-tokens': '10s',
};

describe('AI multi-provider (e2e, PostgreSQL reale, Groq e OpenRouter simulati)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let storageDir: string;
  let groq: Awaited<ReturnType<typeof startFakeAiProvider>>;
  let openrouter: Awaited<ReturnType<typeof startFakeAiProvider>>;
  let token: string;

  const http = () => request(app.getHttpServer());
  const auth = () => ({ Authorization: `Bearer ${token}` });
  const upload = async (buffer?: Buffer) =>
    (
      await http()
        .post('/api/assets')
        .set(auth())
        .attach('file', buffer ?? (await plainPng(80, 60)), {
          filename: 'sintetica.png',
          contentType: 'image/png',
        })
        .expect(201)
    ).body.id as string;
  const analyze = (id: string) =>
    http().post(`/api/assets/${id}/analyze`).set(auth()).send({});
  const row = async (id: string) =>
    (
      await dataSource.query(
        'SELECT ai_status, ai_error_code, ai_provider, ai_model FROM assets WHERE id = $1',
        [id],
      )
    )[0];

  beforeAll(async () => {
    groq = await startFakeAiProvider();
    openrouter = await startFakeAiProvider();
    storageDir = await mkdtemp(path.join(tmpdir(), 'icon-e2e-multi-'));
    Object.assign(process.env, {
      STORAGE_LOCAL_DIR: storageDir,
      AI_PROVIDER: 'groq',
      AI_FALLBACK_PROVIDERS: 'openrouter',
      GROQ_API_KEY: 'gsk-di-test',
      GROQ_MODEL: 'qwen/qwen3.8-27b',
      GROQ_BASE_URL: groq.groqBaseUrl,
      AI_API_KEY: 'sk-or-di-test',
      AI_MODEL: 'nvidia/nemotron-3.5-super-vl:free',
      AI_BASE_URL: openrouter.baseUrl,
      AI_DATA_COLLECTION: 'deny',
      AI_REQUIRE_ZDR: 'false',
      AI_TIMEOUT_MS: '2000',
      AI_MAX_RETRIES: '1',
      AI_RETRY_BASE_DELAY_MS: '10',
      AI_PROVIDER_COOLDOWN_SECONDS: '60',
    });
    const { createTestApp } = await import('./support/test-app.js');
    ({ app, dataSource } = await createTestApp());
    await seedDemoUser(dataSource, {
      email: 'a@example.com',
      password: 'password-demo-sicura',
      displayName: 'A',
      bcryptRounds: 4,
    });
    token = sessionToken(
      await http()
        .post('/api/auth/login')
        .send({ email: 'a@example.com', password: 'password-demo-sicura' }),
    );
  });

  afterAll(async () => {
    await app.close();
    await groq.close();
    await openrouter.close();
    await rm(storageDir, { recursive: true, force: true });
  });

  beforeEach(() => {
    groq.reset();
    openrouter.reset();
  });

  // I test condividono lo stato dei provider (pause in memoria): l'ordine conta.

  it('1. primario Groq: richiesta in formato Groq, provider e modello registrati', async () => {
    const id = await upload(await jpegWithExif(1200, 800));
    groq.queue.push(
      reply(
        JSON.stringify({
          color: 'beige',
          productType: 't-shirt',
          background: 'grigio',
          shotType: 'still life',
          tags: [],
          description: 'T-shirt beige.',
        }),
        200,
        QUOTA,
      ),
    );
    const res = await analyze(id).expect(200);
    expect(res.body).toMatchObject({ aiStatus: 'COMPLETED', color: 'beige' });
    // contratto invariato: provider e modello non sono esposti
    expect(res.body).not.toHaveProperty('aiProvider');
    expect(await row(id)).toMatchObject({
      ai_provider: 'groq',
      ai_model: 'test/vision',
    });

    const [req] = groq.requests;
    expect(req.headers.authorization).toBe('Bearer gsk-di-test');
    expect(req.body).toMatchObject({
      model: 'qwen/qwen3.8-27b',
      reasoning_effort: 'none',
      reasoning_format: 'hidden',
    });
    expect(req.body.messages).toHaveLength(1);
    expect(openrouter.requests).toHaveLength(0);
  });

  it('2. Groq 429 con Retry-After: fallback su OpenRouter, senza ripetere su Groq', async () => {
    const id = await upload();
    groq.queue.push(
      reply(null, 429, {
        'Retry-After': '30',
        ...QUOTA,
        'x-ratelimit-remaining-tokens': '0',
      }),
    );
    const res = await analyze(id).expect(200);
    expect(res.body.aiStatus).toBe('COMPLETED');
    expect(groq.requests).toHaveLength(1);
    expect(openrouter.requests).toHaveLength(1);
    expect(await row(id)).toMatchObject({ ai_provider: 'openrouter' });
    // OpenRouter riceve i propri vincoli di routing
    expect(openrouter.requests[0].body.provider).toMatchObject({
      data_collection: 'deny',
    });
  });

  it('3. Groq in pausa: la richiesta successiva non lo chiama affatto', async () => {
    const id = await upload();
    await analyze(id).expect(200);
    expect(groq.requests).toHaveLength(0);
    expect(openrouter.requests).toHaveLength(1);
  });

  it('4. anche OpenRouter in 429: FAILED con AI_RATE_LIMITED e Retry-After', async () => {
    const id = await upload();
    openrouter.queue.push(reply(null, 429, { 'Retry-After': '20' }));
    const res = await analyze(id).expect(503);
    expect(res.body.code).toBe('AI_RATE_LIMITED');
    expect(Number(res.headers['retry-after'])).toBe(20);
    expect(openrouter.requests).toHaveLength(1); // nessuna ripetizione
    expect(await row(id)).toMatchObject({
      ai_status: 'FAILED',
      ai_error_code: 'AI_RATE_LIMITED',
    });
  });

  it("5. tutti in pausa: AI_SUSPENDED prima di toccare l'asset, nessuna chiamata", async () => {
    const id = await upload();
    const res = await analyze(id).expect(503);
    expect(res.body).toEqual({
      statusCode: 503,
      code: 'AI_SUSPENDED',
      message: expect.stringContaining('La foto è salvata'),
    });
    const retryAfter = Number(res.headers['retry-after']);
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(20);
    expect(await row(id)).toMatchObject({
      ai_status: 'PENDING',
      ai_error_code: null,
    });
    expect(groq.requests.length + openrouter.requests.length).toBe(0);
  });

  it('6. durante la sospensione gli upload multipli funzionano e non consumano quota AI', async () => {
    const png = await plainPng(80, 60);
    const ids = await Promise.all(Array.from({ length: 8 }, () => upload(png)));
    expect(new Set(ids).size).toBe(8);
    // l'analisi automatica dopo ogni upload viene sospesa senza chiamare i provider
    for (const id of ids) {
      expect((await analyze(id).expect(503)).body.code).toBe('AI_SUSPENDED');
    }
    expect(groq.requests.length + openrouter.requests.length).toBe(0);
    const list = await http()
      .get('/api/assets')
      .query({ limit: 100 })
      .set(auth())
      .expect(200);
    expect(
      list.body.items.filter(
        (a: { aiStatus: string }) => a.aiStatus === 'PENDING',
      ).length,
    ).toBeGreaterThanOrEqual(8);
  });
});
