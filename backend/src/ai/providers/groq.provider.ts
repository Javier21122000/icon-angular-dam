import type { AiError } from '../ai.errors.js';
import type {
  CompletionRequest,
  DataPolicy,
  QuotaSnapshot,
} from './ai-provider.js';
import { parseDurationMs } from './duration.js';
import {
  type OpenAiCompatibleOptions,
  OpenAiCompatibleProvider,
} from './openai-compatible.provider.js';

export interface GroqOptions extends OpenAiCompatibleOptions {
  /** Dichiarazione: ZDR attivata in Groq Console → Data Controls. */
  zdrEnabled: boolean;
}

/** Token di input conteggiati da Groq per ogni immagine (qwen/qwen3.8-27b). */
export const GROQ_IMAGE_TOKENS = 2048;

/**
 * Groq (API ufficiale compatibile OpenAI, https://api.groq.com/openai/v1).
 * - Reasoning disattivato con `reasoning_effort: "none"`; con l'output JSON il
 *   reasoning deve essere `parsed` o `hidden` (con `raw` Groq risponde 400).
 * - Istruzioni in un unico messaggio utente: Groq lo raccomanda per Qwen.
 *   Il testo del prompt è invariato.
 * - Quote dagli header: richieste = RPD, token = TPM, gestite separatamente.
 *
 * Dati (console.groq.com/docs/your-data): per default Groq non conserva i dati
 * delle richieste di inferenza, salvo log temporanei (fino a 30 giorni) per
 * affidabilità e abusi; la ZDR elimina anche questi.
 */
export class GroqProvider extends OpenAiCompatibleProvider {
  readonly id = 'groq' as const;
  readonly dataPolicy: DataPolicy;

  constructor(protected override readonly options: GroqOptions) {
    super(options);
    this.dataPolicy = {
      training: 'no',
      retention: options.zdrEnabled ? 'zdr' : 'limited',
      note: options.zdrEnabled
        ? 'ZDR dichiarata attiva in Groq Console (Data Controls)'
        : 'nessuna conservazione di default; log temporanei fino a 30 giorni per affidabilità e abusi',
    };
  }

  /** Immagine (2048) + testo del prompt (~3,5 caratteri per token) + risposta attesa. */
  estimateTokens(request: CompletionRequest): number {
    const text = request.systemPrompt.length + request.userPrompt.length;
    return (
      GROQ_IMAGE_TOKENS +
      Math.ceil(text / 3.5) +
      Math.min(this.options.maxOutputTokens, 400)
    );
  }

  protected buildBody(request: CompletionRequest): Record<string, unknown> {
    return {
      model: this.options.model,
      temperature: 0.2,
      max_completion_tokens: this.options.maxOutputTokens,
      ...(this.options.disableReasoning && { reasoning_effort: 'none' }),
      reasoning_format: 'hidden',
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: `${request.systemPrompt}\n\n${request.userPrompt}`,
            },
            {
              type: 'image_url',
              image_url: { url: this.imageDataUrl(request) },
            },
          ],
        },
      ],
      response_format: this.responseFormat(request),
    };
  }

  protected override parseQuota(headers: Headers): QuotaSnapshot | undefined {
    const num = (name: string) => {
      const v = headers.get(name);
      return v === null || v === '' || !Number.isFinite(Number(v))
        ? undefined
        : Number(v);
    };
    const snapshot: QuotaSnapshot = {
      limitRequests: num('x-ratelimit-limit-requests'),
      remainingRequests: num('x-ratelimit-remaining-requests'),
      requestsResetMs: parseDurationMs(
        headers.get('x-ratelimit-reset-requests'),
      ),
      limitTokens: num('x-ratelimit-limit-tokens'),
      remainingTokens: num('x-ratelimit-remaining-tokens'),
      tokensResetMs: parseDurationMs(headers.get('x-ratelimit-reset-tokens')),
      at: Date.now(),
    };
    return snapshot.remainingRequests === undefined &&
      snapshot.remainingTokens === undefined
      ? undefined
      : snapshot;
  }

  protected override mapError(
    status: number,
    detail: string,
    headers: Headers,
  ): AiError {
    // 498: capacità del tier "flex" esaurita → indisponibilità temporanea
    if (status === 498) {
      return this.error(
        'AI_PROVIDER_ERROR',
        `Capacità Groq esaurita (498)${detail ? `: ${detail}` : ''}`,
        true,
      );
    }
    // 413: richiesta troppo grande (immagine): non ha senso ripetere
    if (status === 413) {
      return this.error(
        'AI_PROVIDER_ERROR',
        `Richiesta troppo grande per Groq (413)`,
        false,
      );
    }
    return super.mapError(status, detail, headers);
  }
}
