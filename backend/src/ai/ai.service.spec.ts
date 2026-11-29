import type { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../config/env.validation.js';
import { AiError } from './ai.errors.js';
import { AiService, isPolicyCompatible } from './ai.service.js';
import type {
  AiProvider,
  AiProviderId,
  Completion,
  DataPolicy,
  QuotaSnapshot,
} from './providers/ai-provider.js';

const OUTPUT = JSON.stringify({
  color: 'beige',
  productType: 't-shirt',
  background: 'grigio',
  shotType: 'still life',
  tags: [],
  description: 'T-shirt beige.',
});

type Step = Completion | AiError;

/** Provider simulato: restituisce in ordine le risposte preparate e conta le chiamate. */
class FakeProvider implements AiProvider {
  calls = 0;
  constructor(
    readonly id: AiProviderId,
    private readonly steps: Step[],
    readonly dataPolicy: DataPolicy = {
      training: 'no',
      retention: 'limited',
      note: 'test',
    },
    private readonly tokens = 0,
    readonly model = `${id}-model`,
  ) {}
  estimateTokens() {
    return this.tokens;
  }
  async complete(): Promise<Completion> {
    this.calls++;
    const step = this.steps.shift() ?? ok();
    if (step instanceof AiError) throw step;
    return step;
  }
}

const ok = (content = OUTPUT, quota?: QuotaSnapshot): Completion => ({
  content,
  model: 'effettivo',
  quota,
  usage: {
    provider: null,
    finishReason: 'stop',
    promptTokens: 1,
    completionTokens: 1,
    reasoningTokens: 0,
    latencyMs: 5,
  },
});
const fail = (
  code: AiError['code'],
  retryable = true,
  retryAfterMs?: number,
  quota?: QuotaSnapshot,
) => {
  const e = new AiError(code, code, retryable, retryAfterMs);
  e.quota = quota;
  return e;
};

const ROUTED: DataPolicy = {
  training: 'routed',
  retention: 'routed',
  note: 'openrouter',
};
const jpeg = Buffer.from([1]);

function make(providers: AiProvider[], env: Record<string, unknown> = {}) {
  const values: Record<string, unknown> = {
    AI_MAX_RETRIES: 1,
    AI_RETRY_BASE_DELAY_MS: 1,
    AI_TIMEOUT_MS: 1000,
    AI_MAX_CONCURRENCY: 2,
    AI_REQUIRE_ZDR: false,
    AI_DATA_COLLECTION: 'deny',
    AI_PROVIDER_COOLDOWN_SECONDS: 60,
    AI_PROVIDER_FAILURE_THRESHOLD: 3,
    ...env,
  };
  const svc = new AiService(
    { get: (k: string) => values[k] } as unknown as ConfigService<
      EnvironmentVariables,
      true
    >,
    providers,
  );
  svc.sleep = async () => {};
  let t = 1_000_000;
  svc.now = () => t;
  return { svc, advance: (ms: number) => (t += ms) };
}

describe('AiService (orchestratore multi-provider)', () => {
  it('usa il primario; restituisce provider, modello effettivo e analisi validata', async () => {
    const groq = new FakeProvider('groq', [ok()]);
    const or = new FakeProvider('openrouter', [], ROUTED);
    const { svc } = make([groq, or]);
    const res = await svc.analyzeImage(jpeg);
    expect(res).toMatchObject({
      provider: 'groq',
      model: 'effettivo',
      analysis: { color: 'beige' },
    });
    expect(or.calls).toBe(0);
  });

  it('429 sul primario: nessuna ripetizione, fallback; la richiesta successiva salta il primario', async () => {
    const groq = new FakeProvider('groq', [
      fail('AI_RATE_LIMITED', true, 30_000),
    ]);
    const or = new FakeProvider('openrouter', [ok(), ok()], ROUTED);
    const { svc, advance } = make([groq, or]);

    expect((await svc.analyzeImage(jpeg)).provider).toBe('openrouter');
    expect(groq.calls).toBe(1);
    expect((await svc.analyzeImage(jpeg)).provider).toBe('openrouter');
    expect(groq.calls).toBe(1); // in pausa: non chiamato

    advance(30_001);
    expect((await svc.analyzeImage(jpeg)).provider).toBe('groq');
  });

  it('errore transitorio: una sola ripetizione sullo stesso provider, poi fallback', async () => {
    const groq = new FakeProvider('groq', [
      fail('AI_TIMEOUT'),
      fail('AI_TIMEOUT'),
    ]);
    const or = new FakeProvider('openrouter', [ok()], ROUTED);
    const { svc } = make([groq, or]);
    expect((await svc.analyzeImage(jpeg)).provider).toBe('openrouter');
    expect(groq.calls).toBe(2);
  });

  it('output non valido: nessuna ripetizione, si prova il provider successivo', async () => {
    const groq = new FakeProvider('groq', [ok('{"color":"rosso"}')]);
    const or = new FakeProvider('openrouter', [ok()], ROUTED);
    const { svc } = make([groq, or]);
    expect((await svc.analyzeImage(jpeg)).provider).toBe('openrouter');
    expect(groq.calls).toBe(1);
  });

  it('quota token insufficiente (dagli header): il provider viene saltato senza chiamarlo', async () => {
    const now = 1_000_000;
    const groq = new FakeProvider(
      'groq',
      [
        ok(OUTPUT, {
          remainingTokens: 1000,
          tokensResetMs: 20_000,
          remainingRequests: 500,
          at: now,
        }),
      ],
      undefined,
      2800,
    );
    const or = new FakeProvider('openrouter', [ok()], ROUTED);
    const { svc } = make([groq, or]);
    await svc.analyzeImage(jpeg); // Groq risponde, ma restano solo 1000 token
    expect((await svc.analyzeImage(jpeg)).provider).toBe('openrouter');
    expect(groq.calls).toBe(1);
  });

  it('nessun provider disponibile: sospensione senza chiamate, con attesa minima', async () => {
    const groq = new FakeProvider('groq', [
      fail('AI_RATE_LIMITED', true, 40_000),
    ]);
    const or = new FakeProvider(
      'openrouter',
      [fail('AI_RATE_LIMITED', true, 15_000)],
      ROUTED,
    );
    const { svc } = make([groq, or]);

    expect(svc.suspension()).toBeNull();
    await expect(svc.analyzeImage(jpeg)).rejects.toMatchObject({
      code: 'AI_RATE_LIMITED',
    });
    expect(svc.suspension()).toMatchObject({ retryAfterMs: 15_000 });
    await expect(svc.analyzeImage(jpeg)).rejects.toMatchObject({
      code: 'AI_SUSPENDED',
      retryAfterMs: 15_000,
    });
    expect(groq.calls + or.calls).toBe(2);
  });

  it('errore più significativo quando tutti falliscono', async () => {
    const groq = new FakeProvider('groq', [fail('AI_RATE_LIMITED')]);
    const or = new FakeProvider('openrouter', [ok('non json')], ROUTED);
    const { svc } = make([groq, or]);
    await expect(svc.analyzeImage(jpeg)).rejects.toMatchObject({
      code: 'AI_INVALID_RESPONSE',
    });
  });

  it('condizioni sui dati: provider incompatibile escluso, mai usato come fallback', async () => {
    const groq = new FakeProvider('groq', [ok()], {
      training: 'no',
      retention: 'limited',
      note: 'groq',
    });
    const or = new FakeProvider(
      'openrouter',
      [fail('AI_RATE_LIMITED')],
      ROUTED,
    );
    const { svc } = make([or, groq], { AI_REQUIRE_ZDR: true });
    expect(svc.providerIds).toEqual(['openrouter']);
    await expect(svc.analyzeImage(jpeg)).rejects.toMatchObject({
      code: 'AI_RATE_LIMITED',
    });
    expect(groq.calls).toBe(0);
  });

  it('isPolicyCompatible', () => {
    const groq: DataPolicy = { training: 'no', retention: 'limited', note: '' };
    expect(isPolicyCompatible(groq, false, 'deny').compatible).toBe(true);
    expect(isPolicyCompatible(groq, true, 'allow').compatible).toBe(false);
    expect(
      isPolicyCompatible({ ...groq, retention: 'zdr' }, true, 'deny')
        .compatible,
    ).toBe(true);
    expect(
      isPolicyCompatible({ ...groq, training: 'unknown' }, false, 'deny')
        .compatible,
    ).toBe(false);
    expect(
      isPolicyCompatible({ ...groq, training: 'unknown' }, false, 'allow')
        .compatible,
    ).toBe(true);
    expect(isPolicyCompatible(ROUTED, true, 'deny').compatible).toBe(true);
  });

  it('nessun provider configurato: disabilitato', () => {
    expect(make([]).svc.enabled).toBe(false);
  });
});
