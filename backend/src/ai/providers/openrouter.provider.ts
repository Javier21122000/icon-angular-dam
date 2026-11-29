import type { AiError } from '../ai.errors.js';
import type { CompletionRequest, DataPolicy } from './ai-provider.js';
import {
  type OpenAiCompatibleOptions,
  OpenAiCompatibleProvider,
} from './openai-compatible.provider.js';

export interface OpenRouterOptions extends OpenAiCompatibleOptions {
  requireZdr: boolean;
  dataCollection: 'deny' | 'allow';
}

/**
 * OpenRouter: i vincoli sui dati sono applicati da OpenRouter a ogni richiesta
 * (`provider.zdr`, `data_collection`, `require_parameters`). Se nessun endpoint
 * del modello li soddisfa la richiesta fallisce (404 → AI_NO_COMPATIBLE_PROVIDER),
 * senza ripieghi meno restrittivi.
 */
export class OpenRouterProvider extends OpenAiCompatibleProvider {
  readonly id = 'openrouter' as const;
  readonly dataPolicy: DataPolicy = {
    training: 'routed',
    retention: 'routed',
    note: 'vincoli applicati da OpenRouter a ogni richiesta (provider.zdr, data_collection)',
  };

  constructor(protected override readonly options: OpenRouterOptions) {
    super(options);
  }

  /** OpenRouter non espone quote negli header: nessuna stima necessaria. */
  estimateTokens(): number {
    return 0;
  }

  protected buildBody(request: CompletionRequest): Record<string, unknown> {
    return {
      model: this.options.model,
      temperature: 0.2,
      max_tokens: this.options.maxOutputTokens,
      // senza reasoning i token vanno tutti alla risposta (es. Nemotron)
      ...(this.options.disableReasoning && { reasoning: { enabled: false } }),
      messages: [
        { role: 'system', content: request.systemPrompt },
        {
          role: 'user',
          content: [
            { type: 'text', text: request.userPrompt },
            {
              type: 'image_url',
              image_url: { url: this.imageDataUrl(request) },
            },
          ],
        },
      ],
      response_format: this.responseFormat(request),
      provider: {
        data_collection: this.options.dataCollection,
        // solo endpoint che supportano davvero formato e parametri richiesti
        require_parameters: true,
        ...(this.options.requireZdr && { zdr: true }),
      },
    };
  }

  protected override mapError(
    status: number,
    detail: string,
    headers: Headers,
  ): AiError {
    // routing: nessun endpoint rispetta privacy (ZDR, data_collection) o parametri
    if (status === 404 && /no endpoints found/i.test(detail)) {
      return this.error('AI_NO_COMPATIBLE_PROVIDER', detail);
    }
    return super.mapError(status, detail, headers);
  }
}
