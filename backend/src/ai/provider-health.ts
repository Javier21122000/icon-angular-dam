import type { AiError } from './ai.errors.js';
import type { QuotaSnapshot } from './providers/ai-provider.js';

export interface Availability {
  available: boolean;
  /** Se non disponibile: istante (ms epoch) in cui lo sarà di nuovo. */
  until?: number;
  reason?: string;
}

export interface HealthOptions {
  /** Pausa dopo errori ripetuti o 429 senza indicazioni. */
  cooldownMs: number;
  /** Errori transitori consecutivi prima della pausa. */
  failureThreshold: number;
}

/**
 * Stato di un provider in memoria (una sola istanza dell'API): pausa dopo
 * 429 o errori ripetuti e quota residua letta dagli header. Richieste e token
 * sono valutati separatamente: basta che uno dei due sia esaurito per saltare
 * il provider fino al ripristino, senza chiamarlo.
 */
export class ProviderHealth {
  private cooldownUntil = 0;
  private cooldownReason = '';
  private failures = 0;
  private quota?: QuotaSnapshot;

  constructor(
    private readonly options: HealthOptions,
    private readonly now: () => number = Date.now,
  ) {}

  availability(estimatedTokens: number): Availability {
    const now = this.now();
    if (this.cooldownUntil > now) {
      return {
        available: false,
        until: this.cooldownUntil,
        reason: this.cooldownReason,
      };
    }
    const q = this.quota;
    if (q) {
      const requestsReset = q.at + (q.requestsResetMs ?? 0);
      if (
        q.remainingRequests !== undefined &&
        q.remainingRequests <= 0 &&
        requestsReset > now
      ) {
        return {
          available: false,
          until: requestsReset,
          reason: 'quota richieste esaurita',
        };
      }
      const tokensReset = q.at + (q.tokensResetMs ?? 0);
      if (
        q.remainingTokens !== undefined &&
        estimatedTokens > 0 &&
        q.remainingTokens < estimatedTokens &&
        tokensReset > now
      ) {
        return {
          available: false,
          until: tokensReset,
          reason: `quota token insufficiente (${q.remainingTokens} < ${estimatedTokens} stimati)`,
        };
      }
    }
    return { available: true };
  }

  recordSuccess(quota?: QuotaSnapshot): void {
    this.failures = 0;
    if (quota) this.quota = quota;
  }

  recordFailure(error: AiError): void {
    if (error.quota) this.quota = error.quota;
    const now = this.now();
    switch (error.code) {
      case 'AI_RATE_LIMITED': {
        // Retry-After, altrimenti il ripristino della quota indicato dagli header
        const q = error.quota;
        const fromQuota = Math.max(
          q?.tokensResetMs ?? 0,
          q?.remainingRequests === 0 ? (q?.requestsResetMs ?? 0) : 0,
        );
        const wait =
          error.retryAfterMs ?? (fromQuota || this.options.cooldownMs);
        this.pause(now + wait, 'rate limit del provider');
        return;
      }
      case 'AI_NO_COMPATIBLE_PROVIDER':
        // configurazione o policy: inutile riprovare a breve
        this.pause(
          now + this.options.cooldownMs * 5,
          'nessun endpoint compatibile',
        );
        return;
      case 'AI_TIMEOUT':
      case 'AI_PROVIDER_ERROR':
        if (!error.retryable) return;
        this.failures++;
        if (this.failures >= this.options.failureThreshold) {
          this.failures = 0;
          this.pause(now + this.options.cooldownMs, 'errori ripetuti');
        }
        return;
      default:
        // output non valido: il servizio funziona, nessuna pausa
        return;
    }
  }

  private pause(until: number, reason: string): void {
    if (until > this.cooldownUntil) {
      this.cooldownUntil = until;
      this.cooldownReason = reason;
    }
  }
}
