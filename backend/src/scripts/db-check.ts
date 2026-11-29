import 'reflect-metadata';
import dataSource from '../database/data-source.js';

/**
 * `npm run db:check`: verifica la connessione al database configurato in
 * DATABASE_URL (anche quello di produzione, prima del deploy): TLS e
 * certificato, versione, migrazioni applicate. Non modifica nulla.
 */
try {
  await dataSource.initialize();
  const [tls] = (await dataSource.query(
    `SELECT ssl, version AS tls_version, cipher FROM pg_stat_ssl WHERE pid = pg_backend_pid()`,
  )) as Array<{
    ssl: boolean;
    tls_version: string | null;
    cipher: string | null;
  }>;
  const [{ server_version }] = (await dataSource.query(
    'SHOW server_version',
  )) as Array<{
    server_version: string;
  }>;
  const pending = await dataSource.showMigrations();
  console.log(`Connessione riuscita · PostgreSQL ${server_version}`);
  console.log(
    tls?.ssl
      ? `TLS attivo (${tls.tls_version}, ${tls.cipher}) · certificato verificato: ${process.env.DATABASE_SSL === 'true' ? 'sì' : 'no'}`
      : 'TLS NON attivo',
  );
  console.log(
    pending
      ? 'Migrazioni da applicare: sì (npm run migration:run:prod)'
      : 'Migrazioni: tutte applicate',
  );
  if (process.env.NODE_ENV === 'production' && !tls?.ssl) process.exitCode = 1;
} catch (error) {
  console.error(`Connessione fallita: ${(error as Error).message}`);
  process.exitCode = 1;
} finally {
  if (dataSource.isInitialized) await dataSource.destroy();
}
