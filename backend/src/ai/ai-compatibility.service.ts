import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../config/env.validation.js';
import { configuredProviderIds } from './providers/ai-provider.registry.js';

export interface EndpointInfo {
  provider: string;
  tag: string;
  jsonObject: boolean;
  jsonSchema: boolean;
  zdr: boolean;
}

export interface CompatibilityReport {
  model: string;
  responseFormat: string;
  requireZdr: boolean;
  modelFound: boolean;
  imageInput: boolean;
  endpoints: EndpointInfo[];
  /** Endpoint che soddisfano formato e ZDR configurati. */
  eligible: EndpointInfo[];
  compatible: boolean;
  /** Router di OpenRouter (es. openrouter/free): sceglie il modello a ogni richiesta. */
  router: boolean;
  problems: string[];
}

/** Esito della verifica di un modello Groq (API ufficiale /models). */
export interface GroqModelReport {
  model: string;
  found: boolean;
  active: boolean | null;
  contextWindow: number | null;
  problems: string[];
}

interface EndpointsResponse {
  data?: {
    architecture?: { input_modalities?: string[] };
    endpoints?: Array<{
      provider_name?: string;
      tag?: string;
      supported_parameters?: string[];
    }>;
  };
}

/**
 * Verifica, dai metadati pubblici di OpenRouter, che il modello configurato
 * accetti immagini e abbia almeno un endpoint con il formato di output e la
 * policy ZDR richiesti. È solo diagnostica: il vincolo vero è applicato da
 * OpenRouter a ogni richiesta (`provider.zdr`, `require_parameters`).
 * `data_collection` non è verificabile dai metadati pubblici.
 */
@Injectable()
export class AiCompatibilityService implements OnApplicationBootstrap {
  private readonly logger = new Logger(AiCompatibilityService.name);
  fetchImpl: typeof fetch = (input, init) => fetch(input, init);

  constructor(
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (this.config.get('NODE_ENV', { infer: true }) === 'test') return;
    const ids = configuredProviderIds(this.config);
    if (ids.includes('groq')) {
      void this.checkGroq()
        .then((r) =>
          r.problems.length
            ? this.logger.warn(
                `Modello Groq ${r.model} NON utilizzabile: ${r.problems.join('; ')}`,
              )
            : this.logger.log(
                `Modello Groq ${r.model} disponibile (contesto ${r.contextWindow ?? '?'} token)`,
              ),
        )
        .catch((e: Error) =>
          this.logger.warn(`Verifica Groq non eseguita: ${e.message}`),
        );
    }
    if (!ids.includes('openrouter')) return;
    // non blocca l'avvio: un errore di rete non deve impedire di servire la galleria
    void this.check()
      .then((r) =>
        r.router && r.compatible
          ? this.logger.log(
              `Router AI ${r.model}: modello scelto a ogni richiesta, vincoli di formato e privacy applicati da OpenRouter`,
            )
          : r.compatible
            ? this.logger.log(
                `Modello AI ${r.model} compatibile (${r.eligible.length} endpoint, formato ${r.responseFormat}, ZDR ${r.requireZdr ? 'obbligatoria' : 'non richiesta'})`,
              )
            : this.logger.warn(
                `Modello AI ${r.model} NON compatibile con la configurazione: ${r.problems.join('; ')}. Le analisi falliranno con AI_NO_COMPATIBLE_PROVIDER.`,
              ),
      )
      .catch((e: Error) =>
        this.logger.warn(
          `Verifica di compatibilità AI non eseguita: ${e.message}`,
        ),
      );
  }

  async check(): Promise<CompatibilityReport> {
    const base = this.config
      .get('AI_BASE_URL', { infer: true })
      .replace(/\/+$/, '');
    const model = this.config.get('AI_MODEL', { infer: true }) ?? '';
    const responseFormat = this.config.get('AI_RESPONSE_FORMAT', {
      infer: true,
    });
    const requireZdr = this.config.get('AI_REQUIRE_ZDR', { infer: true });

    const [modelRes, zdrRes] = await Promise.all([
      this.getJson<EndpointsResponse>(`${base}/models/${model}/endpoints`),
      this.getJson<{ data?: Array<{ model_id?: string; tag?: string }> }>(
        `${base}/endpoints/zdr`,
      ),
    ]);

    const zdrTags = new Set(
      (zdrRes?.data ?? [])
        .filter((e) => e.model_id === model)
        .map((e) => e.tag),
    );
    const endpoints: EndpointInfo[] = (modelRes?.data?.endpoints ?? []).map(
      (e) => {
        const params = e.supported_parameters ?? [];
        return {
          provider: e.provider_name ?? '?',
          tag: e.tag ?? '?',
          jsonObject: params.includes('response_format'),
          jsonSchema: params.includes('structured_outputs'),
          zdr: zdrTags.has(e.tag),
        };
      },
    );
    const modelFound = !!modelRes?.data;
    const imageInput = (
      modelRes?.data?.architecture?.input_modalities ?? []
    ).includes('image');
    const eligible = endpoints.filter(
      (e) =>
        (responseFormat === 'json_schema' ? e.jsonSchema : e.jsonObject) &&
        (!requireZdr || e.zdr),
    );

    // i router non hanno endpoint propri: la compatibilità si verifica solo a runtime,
    // dove `require_parameters`, `data_collection` e `zdr` restano applicati
    const router = model.startsWith('openrouter/');
    if (router && modelFound && endpoints.length === 0) {
      return {
        model,
        responseFormat,
        requireZdr,
        modelFound,
        imageInput,
        endpoints,
        eligible,
        router,
        compatible: imageInput,
        problems: imageInput ? [] : ['il router non dichiara input immagini'],
      };
    }

    const problems: string[] = [];
    if (!modelFound) problems.push('modello non trovato su OpenRouter');
    else if (!imageInput) problems.push('il modello non accetta immagini');
    if (modelFound && endpoints.length === 0) {
      problems.push('nessun endpoint disponibile al momento');
    }
    if (modelFound && endpoints.length > 0 && eligible.length === 0) {
      const byFormat = endpoints.filter((e) =>
        responseFormat === 'json_schema' ? e.jsonSchema : e.jsonObject,
      );
      if (byFormat.length === 0) {
        problems.push(
          responseFormat === 'json_schema'
            ? 'nessun endpoint supporta JSON Schema (provare AI_RESPONSE_FORMAT=json_object)'
            : 'nessun endpoint supporta la modalità JSON',
        );
      }
      if (requireZdr && byFormat.length > 0) {
        problems.push('nessun endpoint compatibile offre Zero Data Retention');
      }
    }
    return {
      model,
      responseFormat,
      requireZdr,
      modelFound,
      imageInput,
      endpoints,
      eligible,
      router: false,
      compatible: problems.length === 0 && eligible.length > 0,
      problems,
    };
  }

  /**
   * Groq: il modello esiste ed è attivo? (GET /models/{id}, con la chiave:
   * non consuma quota di inferenza). Le capacità visive non sono esposte
   * dall'API: si verificano con `npm run ai:smoke`.
   */
  async checkGroq(): Promise<GroqModelReport> {
    const base = this.config
      .get('GROQ_BASE_URL', { infer: true })
      .replace(/\/+$/, '');
    const model = this.config.get('GROQ_MODEL', { infer: true }) ?? '';
    const key = this.config.get('GROQ_API_KEY', { infer: true }) ?? '';
    const res = await this.fetchImpl(`${base}/models/${model}`, {
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(15000),
    });
    if (res.status === 401 || res.status === 403) {
      return {
        model,
        found: false,
        active: null,
        contextWindow: null,
        problems: ['chiave Groq non valida'],
      };
    }
    if (res.status === 404) {
      return {
        model,
        found: false,
        active: null,
        contextWindow: null,
        problems: ['modello non trovato su Groq'],
      };
    }
    if (!res.ok) throw new Error(`HTTP ${res.status} da Groq /models`);
    const info = (await res.json()) as {
      active?: boolean;
      context_window?: number;
    };
    const active = info.active ?? null;
    return {
      model,
      found: true,
      active,
      contextWindow: info.context_window ?? null,
      problems: active === false ? ['modello non attivo'] : [],
    };
  }

  /** Metadati pubblici: nessuna chiave inviata. 404 → null. */
  private async getJson<T>(url: string): Promise<T | null> {
    const res = await this.fetchImpl(url, {
      signal: AbortSignal.timeout(15000),
    });
    if (res.status === 404) return null;
    if (!res.ok)
      throw new Error(`HTTP ${res.status} da ${new URL(url).pathname}`);
    return (await res.json()) as T;
  }
}
