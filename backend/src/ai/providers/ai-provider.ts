/**
 * Contratto comune dei provider AI. Ogni adapter traduce la stessa richiesta
 * (prompt, immagine, schema) nel formato del proprio servizio e restituisce il
 * contenuto testuale grezzo: validazione e normalizzazione restano condivise
 * (ai-analysis.ts), così l'output è identico qualunque provider risponda.
 *
 * Per aggiungere un provider (es. Cloudflare Workers AI): implementare
 * AiProvider, dichiararne la DataPolicy e registrarlo in ai-provider.registry.ts.
 */

/** Provider registrati. 'cloudflare' è previsto ma non ancora implementato. */
export const AI_PROVIDER_IDS = ['openrouter', 'groq'] as const;
export type AiProviderId = (typeof AI_PROVIDER_IDS)[number];

/**
 * Condizioni sui dati di un provider.
 * - `routed`: applicate dal servizio a ogni richiesta (OpenRouter: provider.zdr,
 *   data_collection). Se non soddisfacibili, il servizio rifiuta la richiesta.
 * - altrimenti: dichiarate dal codice e verificate PRIMA di usare il provider.
 */
export interface DataPolicy {
  /** I dati possono essere usati per l'addestramento? */
  training: 'no' | 'yes' | 'unknown' | 'routed';
  /** Conservazione: zdr = nessuna; limited = log temporanei (es. abusi). */
  retention: 'zdr' | 'limited' | 'unknown' | 'routed';
  /** Fonte o motivazione della dichiarazione. */
  note: string;
}

export interface CompletionRequest {
  systemPrompt: string;
  userPrompt: string;
  /** JPEG già ridotto (toAiImage): mai l'originale. */
  imageJpeg: Buffer;
  jsonSchema: object;
}

/** Metadati diagnostici di una risposta: mai contenuti né immagini. */
export interface AiUsage {
  provider: string | null;
  finishReason: string | null;
  promptTokens: number | null;
  completionTokens: number | null;
  reasoningTokens: number | null;
  latencyMs: number;
}

/**
 * Quota residua dichiarata dal provider negli header (es. Groq).
 * Richieste e token sono gestiti separatamente: possono esaurirsi in modo indipendente.
 */
export interface QuotaSnapshot {
  limitRequests?: number;
  remainingRequests?: number;
  /** Ripristino della quota richieste, in ms dal momento `at`. */
  requestsResetMs?: number;
  limitTokens?: number;
  remainingTokens?: number;
  tokensResetMs?: number;
  at: number;
}

export interface Completion {
  content: string;
  model: string;
  usage: AiUsage;
  quota?: QuotaSnapshot;
}

export interface AiProvider {
  readonly id: AiProviderId;
  readonly model: string;
  readonly dataPolicy: DataPolicy;
  /** Token stimati per una richiesta (per decidere se la quota residua basta). */
  estimateTokens(request: CompletionRequest): number;
  complete(request: CompletionRequest): Promise<Completion>;
}
