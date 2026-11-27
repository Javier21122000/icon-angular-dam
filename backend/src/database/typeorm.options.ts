import pg from 'pg';
import type { DataSourceOptions } from 'typeorm';
import { entities } from './entities.js';
import { migrations } from './migrations/index.js';

/**
 * `timestamp without time zone` (OID 1114) restituito come stringa, senza
 * conversioni nel fuso del server. È usato solo per la data di scatto EXIF,
 * che è l'ora locale della fotocamera e non ha un fuso affidabile.
 */
pg.types.setTypeParser(pg.types.builtins.TIMESTAMP, (value) => value);

export interface DatabaseSettings {
  url: string;
  /** Abilita TLS verso PostgreSQL. */
  ssl: boolean;
  /** Certificato CA in formato PEM (opzionale, per CA non presenti nello store di Node). */
  sslCa?: string;
}

/**
 * Con TLS attivo il certificato del server viene sempre verificato
 * (`rejectUnauthorized: true`): nessuna scorciatoia insicura. Se il provider usa
 * una CA propria (es. Supabase), si fornisce con DATABASE_SSL_CA.
 * Le newline possono essere scritte come `\n` letterale nelle variabili d'ambiente.
 */
export function buildSsl({
  ssl,
  sslCa,
}: Pick<DatabaseSettings, 'ssl' | 'sslCa'>) {
  if (!ssl) return false;
  const ca = sslCa?.trim() ? sslCa.replace(/\\n/g, '\n') : undefined;
  return { rejectUnauthorized: true, ...(ca && { ca }) };
}

/**
 * Opzioni TypeORM condivise da applicazione (DatabaseModule) e CLI
 * migrazioni (data-source.ts).
 *
 * `synchronize` è sempre false: lo schema cambia solo tramite migrazioni
 * esplicite (vedi PROGETTAZIONE.md, "Database e storage").
 */
export function buildTypeOrmOptions(
  settings: DatabaseSettings,
): DataSourceOptions {
  return {
    type: 'postgres',
    url: settings.url,
    ssl: buildSsl(settings),
    synchronize: false,
    migrationsRun: false,
    entities,
    migrations,
  };
}
