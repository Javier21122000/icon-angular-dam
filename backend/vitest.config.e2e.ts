import { existsSync, readFileSync } from 'node:fs';
import { parse } from 'dotenv';
import { defineConfig } from 'vitest/config';

// I test e2e usano un database dedicato configurato in .env.test (mai .env).
const envFile = '.env.test';
if (!existsSync(envFile)) {
  throw new Error(
    `${envFile} mancante: copia .env.test.example e punta a un database di test dedicato.`,
  );
}

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    env: { ...parse(readFileSync(envFile)), NODE_ENV: 'test' },
    // i file e2e condividono il database di test: niente esecuzione parallela
    fileParallelism: false,
  },
});
