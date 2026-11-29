import { AiError } from './ai.errors.js';
import { ProviderHealth } from './provider-health.js';

describe('ProviderHealth', () => {
  let now = 1_000_000;
  const make = () =>
    new ProviderHealth({ cooldownMs: 60_000, failureThreshold: 3 }, () => now);
  const err = (
    code: AiError['code'],
    retryable = true,
    retryAfterMs?: number,
  ) => new AiError(code, 'x', retryable, retryAfterMs);

  beforeEach(() => {
    now = 1_000_000;
  });

  it('429 con Retry-After: pausa per quel tempo, poi di nuovo disponibile', () => {
    const h = make();
    h.recordFailure(err('AI_RATE_LIMITED', true, 7000));
    expect(h.availability(0)).toMatchObject({
      available: false,
      until: now + 7000,
    });
    now += 7001;
    expect(h.availability(0).available).toBe(true);
  });

  it('429 senza Retry-After: usa il ripristino della quota token o la pausa di default', () => {
    const h = make();
    const e = err('AI_RATE_LIMITED');
    e.quota = { remainingTokens: 0, tokensResetMs: 21_750, at: now };
    h.recordFailure(e);
    expect(h.availability(0).until).toBe(now + 21_750);

    const h2 = make();
    h2.recordFailure(err('AI_RATE_LIMITED'));
    expect(h2.availability(0).until).toBe(now + 60_000);
  });

  it('quota richieste e quota token valutate separatamente', () => {
    const requests = make();
    requests.recordSuccess({
      remainingRequests: 0,
      requestsResetMs: 5000,
      remainingTokens: 8000,
      tokensResetMs: 1000,
      at: now,
    });
    expect(requests.availability(100)).toMatchObject({
      available: false,
      reason: 'quota richieste esaurita',
    });

    const tokens = make();
    tokens.recordSuccess({
      remainingRequests: 900,
      requestsResetMs: 5000,
      remainingTokens: 2000,
      tokensResetMs: 9000,
      at: now,
    });
    expect(tokens.availability(2800)).toMatchObject({
      available: false,
      until: now + 9000,
    });
    expect(tokens.availability(1500).available).toBe(true);
    now += 9001;
    expect(tokens.availability(2800).available).toBe(true);
  });

  it('errori transitori: pausa solo dopo la soglia; successo azzera il conteggio', () => {
    const h = make();
    h.recordFailure(err('AI_TIMEOUT'));
    h.recordFailure(err('AI_PROVIDER_ERROR'));
    h.recordSuccess();
    h.recordFailure(err('AI_TIMEOUT'));
    h.recordFailure(err('AI_TIMEOUT'));
    expect(h.availability(0).available).toBe(true);
    h.recordFailure(err('AI_TIMEOUT'));
    expect(h.availability(0)).toMatchObject({
      available: false,
      reason: 'errori ripetuti',
    });
  });

  it('output non valido ed errori definitivi non mettono in pausa; incompatibilità sì, a lungo', () => {
    const h = make();
    h.recordFailure(err('AI_INVALID_RESPONSE', false));
    h.recordFailure(err('AI_PROVIDER_ERROR', false));
    expect(h.availability(0).available).toBe(true);
    h.recordFailure(err('AI_NO_COMPATIBLE_PROVIDER', false));
    expect(h.availability(0).until).toBe(now + 300_000);
  });
});
