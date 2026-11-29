import 'reflect-metadata';
import { plainToInstance, Transform, Type } from 'class-transformer';
import { AI_PROVIDER_IDS } from '../ai/providers/ai-provider.js';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  MaxLength,
  MinLength,
  Max,
  Min,
  validateSync,
} from 'class-validator';

/** Legge il valore grezzo: la conversione implicita trasformerebbe "false" in true. */
const toBoolean = ({
  obj,
  key,
}: {
  obj: Record<string, unknown>;
  key: string;
}) => {
  const raw = obj[key];
  return typeof raw === 'string' ? raw.toLowerCase() === 'true' : raw;
};

/**
 * Variabili d'ambiente del backend. Vengono validate all'avvio: se manca
 * qualcosa di obbligatorio l'applicazione si ferma con un messaggio chiaro.
 * Ogni provider AI usato (primario o fallback) richiede le proprie credenziali:
 * openrouter → AI_API_KEY e AI_MODEL; groq → GROQ_API_KEY e GROQ_MODEL. DEMO_* sono lette solo dallo script di seed.
 */
export class EnvironmentVariables {
  @IsIn(['development', 'test', 'production'])
  NODE_ENV: string = 'development';

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT: number = 3000;

  @Matches(/^postgres(ql)?:\/\//, {
    message: 'DATABASE_URL deve iniziare con postgres:// o postgresql://',
  })
  DATABASE_URL: string;

  /** Abilita TLS verso PostgreSQL (necessario su Supabase/Render). */
  @IsOptional()
  // si legge il valore grezzo: la conversione implicita trasformerebbe "false" in true
  @Transform(({ obj, key }: { obj: Record<string, unknown>; key: string }) => {
    const raw = obj[key];
    return typeof raw === 'string' ? raw.toLowerCase() === 'true' : raw;
  })
  @IsBoolean()
  DATABASE_SSL: boolean = false;

  /** Certificato CA PEM per la verifica TLS (opzionale). */
  @IsOptional()
  @IsString()
  DATABASE_SSL_CA?: string;

  /** Origin del frontend autorizzato da CORS; più valori separati da virgola. */
  @IsString()
  FRONTEND_ORIGIN: string = 'http://localhost:4200';

  /**
   * Cartella del build Angular (`dist/icon/browser`) da servire sullo stesso
   * dominio dell'API: frontend su `/`, API su `/api`. Vuota: solo API.
   * Percorso assoluto o relativo alla cartella di avvio del backend.
   */
  @IsOptional()
  @IsString()
  FRONTEND_DIST_DIR?: string;

  /** Chiave HS256: almeno 32 caratteri (es. `openssl rand -base64 48`). */
  @IsString()
  @MinLength(32, { message: 'JWT_SECRET deve avere almeno 32 caratteri' })
  JWT_SECRET: string;

  /** Durata dell'access token in secondi (default 1 ora). */
  @Type(() => Number)
  @IsInt()
  @Min(60)
  @Max(86400)
  JWT_EXPIRES_IN: number = 3600;

  /** Costo bcrypt; 12 in sviluppo/produzione, valori bassi solo nei test. */
  @Type(() => Number)
  @IsInt()
  @Min(4)
  @Max(15)
  BCRYPT_ROUNDS: number = 12;

  /** Tentativi di login consentiti per IP nella finestra. */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  LOGIN_RATE_LIMIT: number = 5;

  /** Finestra (e durata del blocco) del rate limit di login, in secondi. */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(3600)
  LOGIN_RATE_WINDOW_SECONDS: number = 60;

  /**
   * Upload consentiti per utente nella finestra. Con concorrenza 2 e qualche
   * secondo di elaborazione per foto, un lotto reale resta sotto i 60–100 al
   * minuto: 120 non ostacola i caricamenti multipli e ferma gli abusi.
   */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10000)
  UPLOAD_RATE_LIMIT: number = 120;

  /** Finestra (e durata del blocco) del rate limit di upload, in secondi. */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(3600)
  UPLOAD_RATE_WINDOW_SECONDS: number = 60;

  /**
   * true quando l'API è dietro un reverse proxy (es. Render): l'IP del client
   * viene letto da X-Forwarded-For (un solo hop). Senza, tutti i client
   * condividerebbero l'IP del proxy nel rate limit.
   */
  @IsOptional()
  @Transform(({ obj, key }: { obj: Record<string, unknown>; key: string }) => {
    const raw = obj[key];
    return typeof raw === 'string' ? raw.toLowerCase() === 'true' : raw;
  })
  @IsBoolean()
  TRUST_PROXY: boolean = false;

  /** `local` (filesystem, sviluppo) oppure `supabase` (bucket privato, deploy). */
  @IsIn(['local', 'supabase'])
  STORAGE_PROVIDER: string = 'local';

  /** URL del progetto Supabase (es. https://xyzcompany.supabase.co). */
  @IsOptional()
  @IsUrl({
    require_tld: false,
    require_protocol: true,
    protocols: ['http', 'https'],
  })
  SUPABASE_URL?: string;

  /** Chiave service_role: solo lato server, mai nel frontend né nei log. */
  @IsOptional()
  @IsString()
  SUPABASE_SERVICE_ROLE_KEY?: string;

  /** Nome del bucket PRIVATO che contiene originali, thumbnail e preview. */
  @IsOptional()
  @IsString()
  @Matches(/^[a-z0-9][a-z0-9._-]{1,62}$/, {
    message: 'STORAGE_BUCKET non valido',
  })
  STORAGE_BUCKET?: string;

  /**
   * Intervallo della pulizia degli oggetti di storage rimasti da rimuovere
   * dopo un'eliminazione non riuscita, in secondi (0 = solo all'eliminazione).
   */
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(86400)
  STORAGE_CLEANUP_INTERVAL_SECONDS: number = 300;

  /** Timeout delle richieste allo storage remoto fino alla risposta, in millisecondi. */
  @Type(() => Number)
  @IsInt()
  @Min(100)
  @Max(120000)
  STORAGE_TIMEOUT_MS: number = 30000;

  /** Directory dello storage locale (fuori da risorse statiche, esclusa da Git). */
  @IsString()
  @MinLength(1)
  STORAGE_LOCAL_DIR: string = 'storage';

  /** Peso massimo di un file caricato, in byte (default 25 MB). */
  @Type(() => Number)
  @IsInt()
  @Min(1024)
  @Max(209715200)
  MAX_UPLOAD_BYTES: number = 26214400;

  /** Numero massimo di pixel (larghezza × altezza) di un'immagine (default 100 MP). */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000000000)
  MAX_IMAGE_PIXELS: number = 100000000;

  /** Chiave HMAC degli URL firmati di thumbnail e preview (almeno 32 caratteri). */
  @IsString()
  @MinLength(32, { message: 'MEDIA_URL_SECRET deve avere almeno 32 caratteri' })
  MEDIA_URL_SECRET: string;

  /** Validità minima degli URL firmati, in secondi (default 15 minuti). */
  @Type(() => Number)
  @IsInt()
  @Min(60)
  @Max(86400)
  MEDIA_URL_TTL_SECONDS: number = 900;

  /** URL pubblico dell'API, usato per comporre gli URL assoluti delle immagini. */
  @IsUrl({
    require_tld: false,
    require_protocol: true,
    protocols: ['http', 'https'],
  })
  PUBLIC_API_URL: string = 'http://localhost:3000';

  /** Provider AI primario. `disabled` (default): POST /analyze risponde 503 AI_UNAVAILABLE. */
  @IsIn(['disabled', ...AI_PROVIDER_IDS])
  AI_PROVIDER: string = 'disabled';

  /**
   * Fallback in ordine, separati da virgola (es. "openrouter"). Usati solo se
   * il primario non è disponibile e solo se le loro condizioni sui dati sono
   * compatibili con AI_REQUIRE_ZDR / AI_DATA_COLLECTION.
   */
  @IsOptional()
  @Matches(
    new RegExp(
      `^\\s*(${AI_PROVIDER_IDS.join('|')})?(\\s*,\\s*(${AI_PROVIDER_IDS.join('|')}))*\\s*$`,
    ),
    {
      message: `AI_FALLBACK_PROVIDERS: valori ammessi ${AI_PROVIDER_IDS.join(', ')}`,
    },
  )
  AI_FALLBACK_PROVIDERS: string = '';

  /** Chiave OpenRouter: solo lato server, mai nel frontend né nei log. */
  @IsOptional()
  @IsString()
  AI_API_KEY?: string;

  /** ID del modello multimodale del provider (es. da openrouter.ai/models). */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  AI_MODEL?: string;

  @IsUrl({
    require_tld: false,
    require_protocol: true,
    protocols: ['http', 'https'],
  })
  AI_BASE_URL: string = 'https://openrouter.ai/api/v1';

  /** Timeout di ogni singola richiesta al provider, in millisecondi. */
  @Type(() => Number)
  @IsInt()
  @Min(100)
  @Max(120000)
  AI_TIMEOUT_MS: number = 30000;

  /** Ripetizioni dopo il primo tentativo, solo per errori transitori. */
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(5)
  AI_MAX_RETRIES: number = 1;

  /** Attesa base del backoff esponenziale tra i tentativi, in millisecondi. */
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(30000)
  AI_RETRY_BASE_DELAY_MS: number = 1000;

  /** Richieste contemporanee massime verso il provider (tutti gli utenti). */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  AI_MAX_CONCURRENCY: number = 2;

  /**
   * Formato richiesto al modello. `json_schema`: schema stretto (solo endpoint
   * con `structured_outputs`). `json_object`: modalità JSON semplice, per i
   * modelli che non supportano lo schema (es. Gemma 4 26B gratuito).
   * In entrambi i casi l'output viene validato rigorosamente lato server.
   */
  @IsIn(['json_schema', 'json_object'])
  AI_RESPONSE_FORMAT: string = 'json_schema';

  /**
   * Zero Data Retention: OpenRouter instrada solo verso endpoint ZDR. Se il
   * modello non ne ha, la richiesta fallisce (AI_NO_COMPATIBLE_PROVIDER):
   * il vincolo non viene mai allentato automaticamente.
   */
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  AI_REQUIRE_ZDR: boolean = true;

  /**
   * Limite dei token di output. Va lasciato margine: i modelli con reasoning
   * possono consumare token prima della risposta e restituirla vuota o troncata.
   */
  @Type(() => Number)
  @IsInt()
  @Min(64)
  @Max(32768)
  AI_MAX_OUTPUT_TOKENS: number = 2048;

  /**
   * Reasoning disattivato per la classificazione (default true): OpenRouter
   * `reasoning: { enabled: false }` (con require_parameters, solo endpoint che
   * supportano il parametro); Groq `reasoning_effort: "none"`.
   */
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  AI_DISABLE_REASONING: boolean = true;

  /** `deny`: OpenRouter usa solo provider che non conservano né riusano i dati. */
  @IsIn(['deny', 'allow'])
  AI_DATA_COLLECTION: string = 'deny';

  /** Analisi consentite per utente nella finestra. */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10000)
  AI_ANALYZE_RATE_LIMIT: number = 30;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(3600)
  AI_ANALYZE_RATE_WINDOW_SECONDS: number = 60;

  /** Pausa di un provider dopo un 429 senza indicazioni o errori ripetuti, in secondi. */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(3600)
  AI_PROVIDER_COOLDOWN_SECONDS: number = 60;

  /** Errori transitori consecutivi prima di mettere in pausa un provider. */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  AI_PROVIDER_FAILURE_THRESHOLD: number = 3;

  /** Chiave Groq (console.groq.com): solo lato server. */
  @IsOptional()
  @IsString()
  GROQ_API_KEY?: string;

  /** Modello multimodale Groq, es. qwen/qwen3.8-27b. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  GROQ_MODEL?: string;

  @IsUrl({
    require_tld: false,
    require_protocol: true,
    protocols: ['http', 'https'],
  })
  GROQ_BASE_URL: string = 'https://api.groq.com/openai/v1';

  /** json_schema (strict, supportato da qwen/qwen3.8-27b) oppure json_object. */
  @IsIn(['json_schema', 'json_object'])
  GROQ_RESPONSE_FORMAT: string = 'json_schema';

  /**
   * Dichiarazione: Zero Data Retention attivata in Groq Console → Data Controls.
   * Solo con true Groq è utilizzabile quando AI_REQUIRE_ZDR=true.
   */
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  GROQ_ZDR_ENABLED: boolean = false;
}

function safeHost(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
}

export function validateEnv(
  config: Record<string, unknown>,
): EnvironmentVariables {
  const instance = plainToInstance(EnvironmentVariables, config, {
    // "true"/"false" e numeri arrivano come stringhe dall'ambiente
    enableImplicitConversion: true,
    exposeDefaultValues: true,
  });
  const errors = validateSync(instance, { skipMissingProperties: false });
  if (errors.length > 0) {
    const details = errors
      .map(
        (e) =>
          `- ${e.property}: ${Object.values(e.constraints ?? {}).join(', ')}`,
      )
      .join('\n');
    throw new Error(`Configurazione ambiente non valida:\n${details}`);
  }
  const crossErrors: string[] = [];
  if (instance.STORAGE_PROVIDER === 'supabase') {
    const missing = (
      ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'STORAGE_BUCKET'] as const
    ).filter((k) => !instance[k]?.trim());
    if (missing.length) {
      crossErrors.push(
        `${missing.join(', ')} obbligatorie con STORAGE_PROVIDER=supabase`,
      );
    }
  }
  if (instance.NODE_ENV === 'production') {
    // vincoli del deploy (vedi docs/DEPLOY.md)
    if (instance.STORAGE_PROVIDER !== 'supabase') {
      crossErrors.push(
        'in produzione STORAGE_PROVIDER deve essere supabase: il filesystem del servizio non è persistente',
      );
    }
    const dbHost = safeHost(instance.DATABASE_URL);
    if (
      !instance.DATABASE_SSL &&
      !['localhost', '127.0.0.1'].includes(dbHost)
    ) {
      crossErrors.push(
        'in produzione DATABASE_SSL deve essere true per un database remoto',
      );
    }
    for (const key of ['PUBLIC_API_URL'] as const) {
      if (!instance[key].startsWith('https://'))
        crossErrors.push(`in produzione ${key} deve usare https`);
    }
    if (
      instance.FRONTEND_ORIGIN.split(',').some(
        (o) => !o.trim().startsWith('https://'),
      )
    ) {
      crossErrors.push(
        'in produzione FRONTEND_ORIGIN deve contenere solo origin https',
      );
    }
  }
  if (crossErrors.length) {
    throw new Error(
      `Configurazione ambiente non valida:\n- ${crossErrors.join('\n- ')}`,
    );
  }
  const credentials: Record<
    string,
    readonly ('AI_API_KEY' | 'AI_MODEL' | 'GROQ_API_KEY' | 'GROQ_MODEL')[]
  > = {
    openrouter: ['AI_API_KEY', 'AI_MODEL'],
    groq: ['GROQ_API_KEY', 'GROQ_MODEL'],
  };
  const used =
    instance.AI_PROVIDER === 'disabled'
      ? []
      : [
          instance.AI_PROVIDER,
          ...instance.AI_FALLBACK_PROVIDERS.split(',').map((p) => p.trim()),
        ];
  for (const provider of new Set(used.filter(Boolean))) {
    const missing = (credentials[provider] ?? []).filter(
      (k) => !instance[k]?.trim(),
    );
    if (missing.length > 0) {
      throw new Error(
        `Configurazione ambiente non valida:\n- ${missing.join(', ')} obbligatorie con il provider AI ${provider}`,
      );
    }
  }
  return instance;
}
