import { OpenRouterProvider } from './openrouter.provider.js';
import {
  bodyOf,
  chat,
  codeOf,
  failure,
  mockFetch,
  REQUEST,
} from '../../../test/support/ai-provider-helpers.js';

function make(
  responses: Array<Response | Error>,
  overrides: Partial<ConstructorParameters<typeof OpenRouterProvider>[0]> = {},
) {
  const provider = new OpenRouterProvider({
    apiKey: 'sk-test',
    model: 'nvidia/nemotron-3.5-super-vl:free',
    baseUrl: 'https://openrouter.ai/api/v1/',
    timeoutMs: 1000,
    maxOutputTokens: 2048,
    responseFormat: 'json_schema',
    disableReasoning: true,
    requireZdr: true,
    dataCollection: 'deny',
    ...overrides,
  });
  const fetchMock = mockFetch(responses);
  provider.fetchImpl = fetchMock as unknown as typeof fetch;
  return { provider, fetchMock };
}

describe('OpenRouterProvider', () => {
  it('richiesta: prompt di sistema, immagine, schema, reasoning off, vincoli di routing', async () => {
    const { provider, fetchMock } = make([chat()]);
    const res = await provider.complete(REQUEST);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect((init!.headers as Record<string, string>).Authorization).toBe(
      'Bearer sk-test',
    );
    const body = bodyOf(fetchMock);
    expect(body.messages[0]).toEqual({
      role: 'system',
      content: 'ISTRUZIONI DI SISTEMA',
    });
    expect(body.messages[1].content[1].image_url.url).toBe(
      `data:image/jpeg;base64,${REQUEST.imageJpeg.toString('base64')}`,
    );
    expect(body.response_format.json_schema.strict).toBe(true);
    expect(body.max_tokens).toBe(2048);
    expect(body.reasoning).toEqual({ enabled: false });
    expect(body.provider).toEqual({
      data_collection: 'deny',
      require_parameters: true,
      zdr: true,
    });
    expect(res.content).toContain('borsa');
    expect(res.quota).toBeUndefined();
    expect(provider.dataPolicy.training).toBe('routed');
  });

  it('json_object e nessun vincolo ZDR se non richiesto', async () => {
    const { provider, fetchMock } = make([chat()], {
      responseFormat: 'json_object',
      requireZdr: false,
      disableReasoning: false,
    });
    await provider.complete(REQUEST);
    const body = bodyOf(fetchMock);
    expect(body.response_format).toEqual({ type: 'json_object' });
    expect(body.provider).toEqual({
      data_collection: 'deny',
      require_parameters: true,
    });
    expect(body).not.toHaveProperty('reasoning');
  });

  it('404 di routing → AI_NO_COMPATIBLE_PROVIDER, non ripetibile', async () => {
    const { provider } = make([
      failure(
        404,
        {},
        'No endpoints found matching your data policy (Free model training).',
      ),
    ]);
    await expect(provider.complete(REQUEST)).rejects.toMatchObject({
      code: 'AI_NO_COMPATIBLE_PROVIDER',
      retryable: false,
      providerId: 'openrouter',
    });
  });

  it('429 con Retry-After, 5xx transitori, 401 definitivo, timeout', async () => {
    await expect(
      make([failure(429, { 'Retry-After': '2' })]).provider.complete(REQUEST),
    ).rejects.toMatchObject({
      code: 'AI_RATE_LIMITED',
      retryAfterMs: 2000,
    });
    await expect(
      make([failure(502)]).provider.complete(REQUEST),
    ).rejects.toMatchObject({
      code: 'AI_PROVIDER_ERROR',
      retryable: true,
    });
    await expect(
      make([failure(401)]).provider.complete(REQUEST),
    ).rejects.toMatchObject({
      code: 'AI_PROVIDER_ERROR',
      retryable: false,
    });
    expect(
      await codeOf(
        make([new DOMException('t', 'TimeoutError')]).provider.complete(
          REQUEST,
        ),
      ),
    ).toBe('AI_TIMEOUT');
  });

  it('risposta troncata (anche vuota) e risposta vuota: AI_INVALID_RESPONSE con diagnostica', async () => {
    const truncated = make([
      new Response(
        JSON.stringify({
          choices: [{ finish_reason: 'length', message: { content: '' } }],
          usage: {
            completion_tokens: 2048,
            completion_tokens_details: { reasoning_tokens: 2048 },
          },
        }),
      ),
    ]);
    await expect(truncated.provider.complete(REQUEST)).rejects.toThrow(
      /troncata: limite di 2048 token.*reasoning 2048/,
    );
    await expect(make([chat('')]).provider.complete(REQUEST)).rejects.toThrow(
      /senza contenuto \(finish_reason stop/,
    );
  });

  it('contenuto a parti e metadati di utilizzo', async () => {
    const { provider } = make([
      chat([{ type: 'text', text: '{"a":1}' }], {
        provider: 'Nvidia',
        usage: {
          prompt_tokens: 1464,
          completion_tokens: 83,
          completion_tokens_details: { reasoning_tokens: 0 },
        },
      }),
    ]);
    const res = await provider.complete(REQUEST);
    expect(res.content).toBe('{"a":1}');
    expect(res.usage).toMatchObject({
      provider: 'Nvidia',
      promptTokens: 1464,
      completionTokens: 83,
      reasoningTokens: 0,
    });
  });

  it("timeout garantito anche se il client HTTP ignora l'annullamento", async () => {
    const provider = new OpenRouterProvider({
      apiKey: 'k',
      model: 'm',
      baseUrl: 'http://x',
      timeoutMs: 50,
      maxOutputTokens: 100,
      responseFormat: 'json_object',
      disableReasoning: true,
      requireZdr: false,
      dataCollection: 'deny',
    });
    // fetch che non si risolve mai e non reagisce al segnale
    provider.fetchImpl = (() =>
      new Promise<Response>(() => {})) as unknown as typeof fetch;
    const t0 = Date.now();
    await expect(provider.complete(REQUEST)).rejects.toMatchObject({
      code: 'AI_TIMEOUT',
    });
    expect(Date.now() - t0).toBeLessThan(1000);
  });

  it('timeout anche durante la lettura del corpo della risposta', async () => {
    const provider = new OpenRouterProvider({
      apiKey: 'k',
      model: 'm',
      baseUrl: 'http://x',
      timeoutMs: 50,
      maxOutputTokens: 100,
      responseFormat: 'json_object',
      disableReasoning: true,
      requireZdr: false,
      dataCollection: 'deny',
    });
    const stalled = new Response(new ReadableStream({ start() {} }), {
      status: 200,
    });
    provider.fetchImpl = (async () => stalled) as unknown as typeof fetch;
    await expect(provider.complete(REQUEST)).rejects.toMatchObject({
      code: 'AI_TIMEOUT',
    });
  });
});
