import type { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../../config/env.validation.js';
import type { AiProvider, AiProviderId } from './ai-provider.js';
import { GroqProvider } from './groq.provider.js';
import { OpenRouterProvider } from './openrouter.provider.js';

type Config = ConfigService<EnvironmentVariables, true>;

/**
 * Registro dei provider: un adapter per id. Per aggiungerne uno (es.
 * Cloudflare Workers AI, API compatibile OpenAI su
 * /accounts/{id}/ai/v1/chat/completions) basta una classe che estende
 * OpenAiCompatibleProvider, una voce qui e in AI_PROVIDER_IDS, e le sue
 * variabili d'ambiente.
 */
const FACTORIES: Record<AiProviderId, (config: Config) => AiProvider> = {
  openrouter: (c) =>
    new OpenRouterProvider({
      apiKey: c.get('AI_API_KEY', { infer: true }) ?? '',
      model: c.get('AI_MODEL', { infer: true }) ?? '',
      baseUrl: c.get('AI_BASE_URL', { infer: true }),
      timeoutMs: c.get('AI_TIMEOUT_MS', { infer: true }),
      maxOutputTokens: c.get('AI_MAX_OUTPUT_TOKENS', { infer: true }),
      responseFormat: c.get('AI_RESPONSE_FORMAT', { infer: true }) as
        'json_schema' | 'json_object',
      disableReasoning: c.get('AI_DISABLE_REASONING', { infer: true }),
      requireZdr: c.get('AI_REQUIRE_ZDR', { infer: true }),
      dataCollection: c.get('AI_DATA_COLLECTION', { infer: true }) as
        'deny' | 'allow',
    }),
  groq: (c) =>
    new GroqProvider({
      apiKey: c.get('GROQ_API_KEY', { infer: true }) ?? '',
      model: c.get('GROQ_MODEL', { infer: true }) ?? '',
      baseUrl: c.get('GROQ_BASE_URL', { infer: true }),
      timeoutMs: c.get('AI_TIMEOUT_MS', { infer: true }),
      maxOutputTokens: c.get('AI_MAX_OUTPUT_TOKENS', { infer: true }),
      responseFormat: c.get('GROQ_RESPONSE_FORMAT', { infer: true }) as
        'json_schema' | 'json_object',
      disableReasoning: c.get('AI_DISABLE_REASONING', { infer: true }),
      zdrEnabled: c.get('GROQ_ZDR_ENABLED', { infer: true }),
    }),
};

/** Ordine di utilizzo: primario, poi fallback (senza duplicati). */
export function configuredProviderIds(config: Config): AiProviderId[] {
  const primary = config.get('AI_PROVIDER', { infer: true });
  if (primary === 'disabled') return [];
  const fallbacks = (config.get('AI_FALLBACK_PROVIDERS', { infer: true }) ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean) as AiProviderId[];
  return [...new Set([primary as AiProviderId, ...fallbacks])];
}

export function buildAiProviders(config: Config): AiProvider[] {
  return configuredProviderIds(config).map((id) => FACTORIES[id](config));
}
