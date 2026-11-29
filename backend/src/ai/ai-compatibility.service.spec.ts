import type { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../config/env.validation.js';
import { AiCompatibilityService } from './ai-compatibility.service.js';

const MODEL = 'google/gemma-4-26b-a4b-it:free';

/** Metadati nella forma reale delle API pubbliche di OpenRouter (novembre 2026). */
const modelEndpoints = {
  data: {
    id: MODEL,
    architecture: { input_modalities: ['image', 'text', 'video'] },
    endpoints: [
      {
        provider_name: 'Google AI Studio',
        tag: 'google-ai-studio',
        supported_parameters: [
          'max_tokens',
          'temperature',
          'response_format',
          'seed',
        ],
      },
    ],
  },
};

function make(env: Record<string, unknown>, zdrList: unknown[] = []) {
  const svc = new AiCompatibilityService({
    get: (k: string) =>
      ({
        AI_BASE_URL: 'https://openrouter.ai/api/v1',
        AI_MODEL: MODEL,
        AI_RESPONSE_FORMAT: 'json_object',
        AI_REQUIRE_ZDR: false,
        ...env,
      })[k],
  } as unknown as ConfigService<EnvironmentVariables, true>);
  const fetchMock = vi.fn(async (url: string) => {
    if (url.endsWith('/endpoints/zdr')) return Response.json({ data: zdrList });
    if (url.includes(`/models/${MODEL}/endpoints`))
      return Response.json(modelEndpoints);
    return new Response('{}', { status: 404 });
  });
  svc.fetchImpl = fetchMock as unknown as typeof fetch;
  return { svc, fetchMock };
}

describe('AiCompatibilityService', () => {
  it('Gemma 4 26B gratuito: compatibile in modalità JSON senza ZDR', async () => {
    const { svc, fetchMock } = make({});
    const r = await svc.check();
    expect(r).toMatchObject({
      compatible: true,
      imageInput: true,
      problems: [],
    });
    expect(r.eligible.map((e) => e.provider)).toEqual(['Google AI Studio']);
    // metadati pubblici: nessuna chiave inviata
    for (const call of fetchMock.mock.calls as unknown as Array<
      [string, RequestInit?]
    >) {
      expect(JSON.stringify(call[1]?.headers ?? {})).not.toMatch(
        /Authorization/i,
      );
    }
  });

  it('non compatibile con ZDR obbligatoria (endpoint non ZDR)', async () => {
    const r = await make({ AI_REQUIRE_ZDR: true }).svc.check();
    expect(r.compatible).toBe(false);
    expect(r.problems).toEqual([
      'nessun endpoint compatibile offre Zero Data Retention',
    ]);
  });

  it("compatibile con ZDR se l'endpoint è nell'elenco ZDR", async () => {
    const r = await make({ AI_REQUIRE_ZDR: true }, [
      { model_id: MODEL, tag: 'google-ai-studio' },
    ]).svc.check();
    expect(r.compatible).toBe(true);
  });

  it('non compatibile con JSON Schema (manca structured_outputs)', async () => {
    const r = await make({ AI_RESPONSE_FORMAT: 'json_schema' }).svc.check();
    expect(r.compatible).toBe(false);
    expect(r.problems[0]).toMatch(/AI_RESPONSE_FORMAT=json_object/);
  });

  it('modello inesistente', async () => {
    const r = await make({ AI_MODEL: 'nessuno/modello' }).svc.check();
    expect(r).toMatchObject({ compatible: false, modelFound: false });
  });

  it('router openrouter/free: nessun endpoint proprio, compatibile se accetta immagini', async () => {
    const { svc } = make({ AI_MODEL: 'openrouter/free' });
    svc.fetchImpl = (async (url: string) =>
      url.endsWith('/endpoints/zdr')
        ? Response.json({ data: [] })
        : Response.json({
            data: {
              architecture: { input_modalities: ['text', 'image'] },
              endpoints: [],
            },
          })) as unknown as typeof fetch;
    expect(await svc.check()).toMatchObject({
      router: true,
      compatible: true,
      problems: [],
    });
  });

  it('modello senza endpoint disponibili: non compatibile', async () => {
    const { svc } = make({ AI_MODEL: 'inclusionai/ling-3.2-flash:free' });
    svc.fetchImpl = (async (url: string) =>
      url.endsWith('/endpoints/zdr')
        ? Response.json({ data: [] })
        : Response.json({
            data: {
              architecture: { input_modalities: ['text', 'image'] },
              endpoints: [],
            },
          })) as unknown as typeof fetch;
    const r = await svc.check();
    expect(r.compatible).toBe(false);
    expect(r.problems).toContain('nessun endpoint disponibile al momento');
  });
});
