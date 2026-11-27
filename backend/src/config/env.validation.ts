import 'reflect-metadata';
import { plainToInstance, Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MinLength,
  Max,
  Min,
  validateSync,
} from 'class-validator';

/**
 * Variabili d'ambiente del backend. Vengono validate all'avvio: se manca
 * qualcosa di obbligatorio l'applicazione si ferma con un messaggio chiaro.
 * Le variabili delle fasi successive (storage, AI...) verranno aggiunte
 * quando serviranno. DEMO_* sono lette solo dallo script di seed.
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
  return instance;
}
