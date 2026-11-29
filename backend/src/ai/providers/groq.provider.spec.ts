import { GROQ_IMAGE_TOKENS, GroqProvider } from './groq.provider.js';
import {
  bodyOf,
  chat,
  failure,
  mockFetch,
  REQUEST,
} from '../../../test/support/ai-provider-helpers.js';

const QUOTA_HEADERS = {
  'x-ratelimit-limit-requests': '1000',
  'x-ratelimit-remaining-requests': '997',
  'x-ratelimit-reset-requests': '4m19.2s',
  'x-ratelimit-limit-tokens': '8000',
  'x-ratelimit-remaining-tokens': '5100',
  'x-ratelimit-reset-tokens': '21.75s',
};

function make(
  responses: Array<Response | Error>,
  overrides: Partial<ConstructorParameters<typeof GroqProvider>[0]> = {},
) {
  const provider = new GroqProvider({
    apiKey: 'gsk-test',
    model: 'qwen/qwen3.8-27b',
    baseUrl: 'https://api.groq.com/openai/v1',
    timeoutMs: 1000,
    maxOutputTokens: 2048,
    responseFormat: 'json_schema',
    disableReasoning: true,
    zdrEnabled: false,
    ...overrides,
  });
  const fetchMock = mockFetch(responses);
  provider.fetchImpl = fetchMock as unknown as typeof fetch;
  return { provider, fetchMock };
}

describe('GroqProvider', () => {
  it('richiesta: messaggio utente unico con le stesse istruzioni, reasoning none/hidden, schema strict', async () => {
    const { provider, fetchMock } = make([chat()]);
    await provider.complete(REQUEST);

    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://api.groq.com/openai/v1/chat/completions',
    );
    const body = bodyOf(fetchMock);
    expect(body.model).toBe('qwen/qwen3.8-27b');
    expect(body.messages).toHaveLength(1);
    expect(body.messages[0].role).toBe('user');
    expect(body.messages[0].content[0].text).toBe(
      'ISTRUZIONI DI SISTEMA\n\nAnalizza la foto.',
    );
    expect(body.messages[0].content[1].image_url.url).toMatch(
      /^data:image\/jpeg;base64,/,
    );
    expect(body.reasoning_effort).toBe('none');
    // con l'output JSON Groq accetta solo parsed/hidden
    expect(body.reasoning_format).toBe('hidden');
    expect(body.max_completion_tokens).toBe(2048);
    expect(body).not.toHaveProperty('max_tokens');
    expect(body.response_format).toMatchObject({
      type: 'json_schema',
      json_schema: { strict: true },
    });
    // nessun parametro specifico di OpenRouter
    expect(body).not.toHaveProperty('provider');
  });

  it('quote dagli header: richieste e token separati, con tempi di ripristino', async () => {
    const { provider } = make([
      chat(undefined, {}, { headers: QUOTA_HEADERS }),
    ]);
    const res = await provider.complete(REQUEST);
    expect(res.quota).toMatchObject({
      limitRequests: 1000,
      remainingRequests: 997,
      requestsResetMs: 259200,
      limitTokens: 8000,
      remainingTokens: 5100,
      tokensResetMs: 21750,
    });
    expect(res.usage.provider).toBe('groq');
  });

  it("429: Retry-After e quota allegati all'errore; 498 transitorio; 413 definitivo", async () => {
    await expect(
      make([
        failure(429, {
          'retry-after': '7',
          ...QUOTA_HEADERS,
          'x-ratelimit-remaining-tokens': '0',
        }),
      ]).provider.complete(REQUEST),
    ).rejects.toMatchObject({
      code: 'AI_RATE_LIMITED',
      retryAfterMs: 7000,
      quota: { remainingTokens: 0 },
    });
    await expect(
      make([failure(498)]).provider.complete(REQUEST),
    ).rejects.toMatchObject({
      code: 'AI_PROVIDER_ERROR',
      retryable: true,
    });
    await expect(
      make([failure(413)]).provider.complete(REQUEST),
    ).rejects.toMatchObject({
      code: 'AI_PROVIDER_ERROR',
      retryable: false,
    });
  });

  it('condizioni sui dati: nessun addestramento; ZDR solo se dichiarata', () => {
    expect(make([]).provider.dataPolicy).toMatchObject({
      training: 'no',
      retention: 'limited',
    });
    expect(make([], { zdrEnabled: true }).provider.dataPolicy.retention).toBe(
      'zdr',
    );
  });

  it('stima dei token: immagine (2048) + prompt + risposta', () => {
    const estimate = make([]).provider.estimateTokens(REQUEST);
    expect(estimate).toBeGreaterThan(GROQ_IMAGE_TOKENS);
    expect(estimate).toBeLessThan(GROQ_IMAGE_TOKENS + 500);
  });
});
