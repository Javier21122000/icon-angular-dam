import type { QuotaSnapshot } from './providers/ai-provider.js';

/** Codici salvati in `aiErrorCode` e restituiti dall'endpoint di analisi. */
export type AiErrorCode =
  | 'AI_TIMEOUT'
  | 'AI_RATE_LIMITED'
  | 'AI_PROVIDER_ERROR'
  | 'AI_INVALID_RESPONSE'
  | 'AI_NO_COMPATIBLE_PROVIDER'
  | 'AI_SUSPENDED'
  | 'AI_IMAGE_UNAVAILABLE'
  | 'AI_INTERNAL_ERROR';

export class AiError extends Error {
  constructor(
    readonly code: AiErrorCode,
    message: string,
    /** Errore transitorio: ha senso ripetere la richiesta. */
    readonly retryable = false,
    /** Attesa suggerita dal provider (header Retry-After), in millisecondi. */
    readonly retryAfterMs?: number,
  ) {
    super(message);
  }

  /** Quota letta dagli header della risposta di errore (es. 429 di Groq). */
  quota?: QuotaSnapshot;

  /** Provider che ha prodotto l'errore (diagnostica). */
  providerId?: string;
}
