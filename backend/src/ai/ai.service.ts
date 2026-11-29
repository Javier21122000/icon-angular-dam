import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../config/env.validation.js';
import {
  AI_OUTPUT_JSON_SCHEMA,
  type AiAnalysis,
  AiOutputValidationError,
  extractJson,
  validateAiOutput,
} from './ai-analysis.js';
import { AI_SYSTEM_PROMPT, AI_USER_PROMPT } from './ai-prompt.js';
import { AiError } from './ai.errors.js';
import { ProviderHealth } from './provider-health.js';
import type {
  AiProvider,
  AiProviderId,
  AiUsage,
  CompletionRequest,
  DataPolicy,
  QuotaSnapshot,
} from './providers/ai-provider.js';
import { Semaphore } from './semaphore.js';

export type { AiUsage } from './providers/ai-provider.js';

/** Token: elenco ordinato dei provider configurati (vedi AiModule). */
export const AI_PROVIDERS = Symbol('AI_PROVIDERS');

export interface AiResult {
  analysis: AiAnalysis;
  provider: AiProviderId;
  model: string;
  usage: AiUsage;
}

export interface Suspension {
  /** Attesa prima che almeno un provider torni disponibile. */
  retryAfterMs: number;
  reasons: string[];
}

/** Oltre questa attesa suggerita non si ripete sullo stesso provider. */
const MAX_RETRY_AFTER_MS = 10_000;

/** Le condizioni sui dati del provider soddisfano la configurazione? */
export function isPolicyCompatible(
  policy: DataPolicy,
  requireZdr: boolean,
  dataCollection: string,
): { compatible: boolean; reason?: string } {
  if (policy.training === 'routed' && policy.retention === 'routed') {
    return { compatible: true }; // applicate dal servizio a ogni richiesta
  }
  if (requireZdr && policy.retention !== 'zdr') {
    return {
      compatible: false,
      reason: 'Zero Data Retention richiesta ma non garantita',
    };
  }
  if (dataCollection === 'deny' && policy.training !== 'no') {
    return {
      compatible: false,
      reason: 'possibile uso dei dati per addestramento (data_collection=deny)',
    };
  }
  return { compatible: true };
}

/**
 * Orchestratore multi-provider:
 * - usa il primario e, se non disponibile, i fallback configurati, ma solo tra
 *   provider con condizioni sui dati compatibili (mai ripieghi meno restrittivi);
 * - salta senza chiamarlo un provider in pausa (429, errori ripetuti) o con quota
 *   di richieste o token insufficiente;
 * - ripete sullo stesso provider solo errori transitori (rete, 5xx, timeout),
 *   al massimo AI_MAX_RETRIES volte; un 429 non viene ripetuto: si passa oltre;
 * - prompt, schema e validazione sono gli stessi per ogni provider.
 */
@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);
  private readonly semaphore: Semaphore;
  private readonly eligible: AiProvider[];
  private readonly health = new Map<AiProvider, ProviderHealth>();
  private readonly maxRetries: number;
  private readonly retryBaseMs: number;
  private readonly timeoutMs: number;
  private readonly healthOptions: {
    cooldownMs: number;
    failureThreshold: number;
  };

  /** Sostituibili nei test. */
  sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
  now: () => number = () => Date.now();

  constructor(
    config: ConfigService<EnvironmentVariables, true>,
    @Inject(AI_PROVIDERS) providers: AiProvider[],
  ) {
    this.maxRetries = config.get('AI_MAX_RETRIES', { infer: true });
    this.retryBaseMs = config.get('AI_RETRY_BASE_DELAY_MS', { infer: true });
    this.timeoutMs = config.get('AI_TIMEOUT_MS', { infer: true });
    this.semaphore = new Semaphore(
      config.get('AI_MAX_CONCURRENCY', { infer: true }),
    );
    const requireZdr = config.get('AI_REQUIRE_ZDR', { infer: true });
    const dataCollection = config.get('AI_DATA_COLLECTION', { infer: true });
    const healthOptions = (this.healthOptions = {
      cooldownMs:
        config.get('AI_PROVIDER_COOLDOWN_SECONDS', { infer: true }) * 1000,
      failureThreshold: config.get('AI_PROVIDER_FAILURE_THRESHOLD', {
        infer: true,
      }),
    });

    this.eligible = providers.filter((p) => {
      const check = isPolicyCompatible(
        p.dataPolicy,
        requireZdr,
        dataCollection,
      );
      if (!check.compatible) {
        this.logger.warn(
          `Provider AI ${p.id} escluso: ${check.reason} (${p.dataPolicy.note})`,
        );
      }
      return check.compatible;
    });
    for (const p of this.eligible) {
      this.health.set(p, new ProviderHealth(healthOptions, () => this.now()));
    }
    if (providers.length) {
      this.logger.log(
        `Provider AI in uso: ${this.eligible.map((p) => `${p.id} (${p.model})`).join(' → ') || 'nessuno'}`,
      );
    }
  }

  /** Azzera pause e quote memorizzate (test; eventuali operazioni amministrative). */
  resetProviderState(): void {
    for (const p of this.eligible)
      this.health.set(
        p,
        new ProviderHealth(this.healthOptions, () => this.now()),
      );
  }

  /** Almeno un provider configurato e compatibile con le condizioni sui dati. */
  get enabled(): boolean {
    return this.eligible.length > 0;
  }

  get providerIds(): AiProviderId[] {
    return this.eligible.map((p) => p.id);
  }

  /**
   * Durata massima plausibile di un'analisi su tutti i provider: oltre, un
   * PROCESSING è considerato interrotto e può ripartire.
   */
  get staleAfterMs(): number {
    const attempts = (this.maxRetries + 1) * Math.max(1, this.eligible.length);
    return attempts * (this.timeoutMs + MAX_RETRY_AFTER_MS) + 60_000;
  }

  /** null se almeno un provider è disponibile ora; altrimenti quando lo sarà. */
  suspension(): Suspension | null {
    const request = this.request(Buffer.alloc(0));
    const states = this.eligible.map((p) => ({
      p,
      a: this.health.get(p)!.availability(p.estimateTokens(request)),
    }));
    if (!states.length || states.some((s) => s.a.available)) return null;
    const until = Math.min(...states.map((s) => s.a.until ?? this.now()));
    return {
      retryAfterMs: Math.max(1000, until - this.now()),
      reasons: states.map((s) => `${s.p.id}: ${s.a.reason}`),
    };
  }

  /** @param jpeg immagine già ridotta (vedi toAiImage). */
  analyzeImage(jpeg: Buffer): Promise<AiResult> {
    return this.semaphore.run(() => this.runChain(jpeg));
  }

  private request(jpeg: Buffer): CompletionRequest {
    return {
      systemPrompt: AI_SYSTEM_PROMPT,
      userPrompt: AI_USER_PROMPT,
      imageJpeg: jpeg,
      jsonSchema: AI_OUTPUT_JSON_SCHEMA,
    };
  }

  private async runChain(jpeg: Buffer): Promise<AiResult> {
    const request = this.request(jpeg);
    const errors: AiError[] = [];
    let skipped: { until: number; reason: string } | null = null;

    for (const provider of this.eligible) {
      const health = this.health.get(provider)!;
      const availability = health.availability(
        provider.estimateTokens(request),
      );
      if (!availability.available) {
        this.logger.log(
          `Provider ${provider.id} saltato: ${availability.reason}`,
        );
        const until = availability.until ?? this.now();
        if (!skipped || until < skipped.until) {
          skipped = { until, reason: `${provider.id}: ${availability.reason}` };
        }
        continue;
      }
      try {
        return await this.tryProvider(provider, health, request);
      } catch (error) {
        const err = this.asAiError(error, provider);
        errors.push(err);
        if (errors.length < this.eligible.length) {
          this.logger.warn(
            `Provider ${provider.id} non disponibile (${err.code}): si prova il successivo`,
          );
        }
      }
    }

    if (!errors.length) {
      throw new AiError(
        'AI_SUSPENDED',
        `Nessun provider AI disponibile (${skipped?.reason ?? 'nessuno'})`,
        true,
        skipped ? Math.max(1000, skipped.until - this.now()) : undefined,
      );
    }
    // errore più significativo: prima i problemi della risposta, poi quelli del servizio
    const order: AiError['code'][] = [
      'AI_INVALID_RESPONSE',
      'AI_TIMEOUT',
      'AI_PROVIDER_ERROR',
      'AI_RATE_LIMITED',
      'AI_NO_COMPATIBLE_PROVIDER',
    ];
    errors.sort((a, b) => order.indexOf(a.code) - order.indexOf(b.code));
    throw errors[0];
  }

  /** Un provider: ripete solo errori transitori non legati alle quote. */
  private async tryProvider(
    provider: AiProvider,
    health: ProviderHealth,
    request: CompletionRequest,
  ): Promise<AiResult> {
    for (let attempt = 0; ; attempt++) {
      try {
        const completion = await provider.complete(request);
        health.recordSuccess(completion.quota);
        this.logger.log(
          `Risposta AI · ${describeUsage(provider.id, completion.model, completion.usage)}${describeQuota(completion.quota)}`,
        );
        try {
          return {
            analysis: validateAiOutput(extractJson(completion.content)),
            provider: provider.id,
            model: completion.model,
            usage: completion.usage,
          };
        } catch (error) {
          if (error instanceof AiOutputValidationError) {
            throw new AiError(
              'AI_INVALID_RESPONSE',
              `Output non valido: ${error.message}`,
            );
          }
          throw error;
        }
      } catch (error) {
        const err = this.asAiError(error, provider);
        health.recordFailure(err);
        const delay =
          this.retryBaseMs * 2 ** attempt +
          Math.random() * this.retryBaseMs * 0.2;
        // 429: nessuna ripetizione sullo stesso provider (si rispettano le quote)
        const canRetry =
          err.retryable &&
          err.code !== 'AI_RATE_LIMITED' &&
          attempt < this.maxRetries &&
          health.availability(0).available;
        this.logger.warn(
          `Analisi AI fallita · ${provider.id} (tentativo ${attempt + 1}): ${err.code} – ${err.message}${describeQuota(err.quota)}${canRetry ? ', nuovo tentativo' : ''}`,
        );
        if (!canRetry) throw err;
        await this.sleep(delay);
      }
    }
  }

  private asAiError(error: unknown, provider: AiProvider): AiError {
    if (error instanceof AiError) {
      error.providerId ??= provider.id;
      return error;
    }
    const err = new AiError('AI_INTERNAL_ERROR', (error as Error).message);
    err.providerId = provider.id;
    return err;
  }
}

/** Riga di log con i soli metadati di utilizzo. */
export function describeUsage(
  provider: string,
  model: string,
  u: AiUsage,
): string {
  const n = (v: number | null) => (v === null ? '?' : String(v));
  return `provider ${provider}${u.provider && u.provider !== provider ? ` (${u.provider})` : ''} · modello ${model} · finish_reason ${u.finishReason ?? '?'} · token prompt ${n(u.promptTokens)}, output ${n(u.completionTokens)}, reasoning ${n(u.reasoningTokens)} · ${u.latencyMs} ms`;
}

function describeQuota(q?: QuotaSnapshot): string {
  if (!q) return '';
  const parts = [
    q.remainingRequests !== undefined &&
      `richieste residue ${q.remainingRequests}/${q.limitRequests ?? '?'}`,
    q.remainingTokens !== undefined &&
      `token residui ${q.remainingTokens}/${q.limitTokens ?? '?'}`,
  ].filter(Boolean);
  return parts.length ? ` · ${parts.join(', ')}` : '';
}
