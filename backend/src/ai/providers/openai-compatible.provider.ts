import { Logger } from '@nestjs/common';
import { AiError } from '../ai.errors.js';
import type {
  AiProvider,
  AiProviderId,
  AiUsage,
  Completion,
  CompletionRequest,
  DataPolicy,
  QuotaSnapshot,
} from './ai-provider.js';

export interface OpenAiCompatibleOptions {
  apiKey: string;
  model: string;
  baseUrl: string;
  timeoutMs: number;
  maxOutputTokens: number;
  responseFormat: 'json_schema' | 'json_object';
  disableReasoning: boolean;
}

interface ChatPayload {
  model?: string;
  provider?: string;
  error?: { code?: number | string; message?: string };
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    completion_tokens_details?: { reasoning_tokens?: number };
  };
  choices?: Array<{
    finish_reason?: string;
    message?: { content?: string | Array<{ type?: string; text?: string }> };
  }>;
}

/**
 * Base per i servizi con API /chat/completions compatibile OpenAI
 * (OpenRouter, Groq; in futuro Cloudflare Workers AI). Gestisce HTTP,
 * timeout, lettura di contenuto e utilizzo, mappatura degli errori.
 * Le sottoclassi definiscono il corpo della richiesta e la lettura delle quote.
 *
 * Non registra mai chiave, immagine o contenuto della risposta.
 */
export abstract class OpenAiCompatibleProvider implements AiProvider {
  abstract readonly id: AiProviderId;
  abstract readonly dataPolicy: DataPolicy;
  protected readonly logger = new Logger(this.constructor.name);

  /** Sostituibile nei test unitari. */
  fetchImpl: typeof fetch = (input, init) => fetch(input, init);

  constructor(protected readonly options: OpenAiCompatibleOptions) {}

  get model(): string {
    return this.options.model;
  }

  abstract estimateTokens(request: CompletionRequest): number;
  protected abstract buildBody(
    request: CompletionRequest,
  ): Record<string, unknown>;

  /** Quota dagli header; di default il servizio non la espone. */
  protected parseQuota(_headers: Headers): QuotaSnapshot | undefined {
    return undefined;
  }

  protected imageDataUrl(request: CompletionRequest): string {
    return `data:image/jpeg;base64,${request.imageJpeg.toString('base64')}`;
  }

  protected responseFormat(request: CompletionRequest) {
    return this.options.responseFormat === 'json_schema'
      ? {
          type: 'json_schema',
          json_schema: {
            name: 'icon_asset_analysis',
            strict: true,
            schema: request.jsonSchema,
          },
        }
      : { type: 'json_object' };
  }

  async complete(request: CompletionRequest): Promise<Completion> {
    const startedAt = Date.now();
    let res: Response;
    let payload: ChatPayload;
    // Scadenza garantita: l'annullamento chiude la richiesta, la corsa con il
    // timer limita comunque l'attesa anche se il client HTTP non lo rispetta
    // (osservato: connessione appesa per 168 s con timeout a 60 s).
    const controller = new AbortController();
    let timer: NodeJS.Timeout | undefined;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new DOMException('timeout', 'TimeoutError'));
      }, this.options.timeoutMs);
    });
    try {
      res = await Promise.race([
        this.fetchImpl(
          `${this.options.baseUrl.replace(/\/+$/, '')}/chat/completions`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${this.options.apiKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(this.buildBody(request)),
            signal: controller.signal,
          },
        ),
        deadline,
      ]);
      payload = ((await Promise.race([
        res.json().catch(() => null),
        deadline,
      ])) ?? {}) as ChatPayload;
    } catch (error) {
      const name = (error as Error).name;
      if (name === 'TimeoutError' || name === 'AbortError') {
        throw this.error(
          'AI_TIMEOUT',
          `Nessuna risposta entro ${this.options.timeoutMs} ms`,
          true,
        );
      }
      throw this.error(
        'AI_PROVIDER_ERROR',
        `Errore di rete: ${(error as Error).message}`,
        true,
      );
    } finally {
      clearTimeout(timer);
    }
    const quota = this.parseQuota(res.headers);

    const errorCode = !res.ok
      ? res.status
      : Number(payload.error?.code) || (payload.error ? 500 : 0);
    if (errorCode) {
      const detail = String(payload.error?.message ?? '').slice(0, 200);
      const err = this.mapError(errorCode, detail, res.headers);
      err.quota = quota;
      throw err;
    }

    const choice = payload.choices?.[0];
    const usage: AiUsage = {
      provider: payload.provider ?? this.id,
      finishReason: choice?.finish_reason ?? null,
      promptTokens: payload.usage?.prompt_tokens ?? null,
      completionTokens: payload.usage?.completion_tokens ?? null,
      reasoningTokens:
        payload.usage?.completion_tokens_details?.reasoning_tokens ?? null,
      latencyMs: Date.now() - startedAt,
    };
    const model = (payload.model ?? this.options.model).slice(0, 100);

    // prima il troncamento: una risposta troncata può anche essere vuota
    if (choice?.finish_reason === 'length') {
      throw this.error(
        'AI_INVALID_RESPONSE',
        `Risposta troncata: limite di ${this.options.maxOutputTokens} token di output raggiunto (reasoning ${usage.reasoningTokens ?? '?'})`,
      );
    }
    const raw = choice?.message?.content;
    const content = Array.isArray(raw)
      ? raw.map((p) => (p.type === 'text' ? (p.text ?? '') : '')).join('')
      : raw;
    if (typeof content !== 'string' || content.trim() === '') {
      throw this.error(
        'AI_INVALID_RESPONSE',
        `Risposta senza contenuto (finish_reason ${usage.finishReason ?? '?'}, token output ${usage.completionTokens ?? '?'}, reasoning ${usage.reasoningTokens ?? '?'})`,
      );
    }
    return { content, model, usage, quota };
  }

  /** Errori HTTP comuni; le sottoclassi possono specializzarli. */
  protected mapError(
    status: number,
    detail: string,
    headers: Headers,
  ): AiError {
    const suffix = detail ? `: ${detail}` : '';
    if (status === 429) {
      const retryAfter = Number(headers.get('retry-after'));
      return this.error(
        'AI_RATE_LIMITED',
        `Rate limit del provider${suffix}`,
        true,
        Number.isFinite(retryAfter) && retryAfter >= 0
          ? retryAfter * 1000
          : undefined,
      );
    }
    const transient = status === 408 || status >= 500;
    return this.error(
      'AI_PROVIDER_ERROR',
      `HTTP ${status}${suffix}`,
      transient,
    );
  }

  protected error(
    code: AiError['code'],
    message: string,
    retryable = false,
    retryAfterMs?: number,
  ): AiError {
    const err = new AiError(code, message, retryable, retryAfterMs);
    err.providerId = this.id;
    return err;
  }
}
