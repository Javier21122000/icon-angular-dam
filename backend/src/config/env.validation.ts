import 'reflect-metadata';
import { plainToInstance, Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  validateSync,
} from 'class-validator';

/**
 * Variabili d'ambiente del backend. Vengono validate all'avvio: se manca
 * qualcosa di obbligatorio l'applicazione si ferma con un messaggio chiaro.
 * Le variabili delle fasi successive (JWT, storage, AI...) verranno aggiunte
 * quando serviranno.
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
