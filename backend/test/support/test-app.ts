import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';

/**
 * App completa contro il database di test (.env.test): migrazioni applicate
 * e tabelle svuotate, così ogni file parte da uno stato noto.
 */
export async function createTestApp(): Promise<{
  app: INestApplication<App>;
  dataSource: DataSource;
}> {
  if (!process.env.DATABASE_URL?.includes('test')) {
    throw new Error(
      'I test e2e richiedono un database il cui nome contiene "test"',
    );
  }
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = moduleRef.createNestApplication<INestApplication<App>>();
  configureApp(app);
  await app.init();

  const dataSource = app.get(DataSource);
  await dataSource.runMigrations();
  await resetDatabase(dataSource);
  return { app, dataSource };
}

export async function resetDatabase(dataSource: DataSource): Promise<void> {
  await dataSource.query('TRUNCATE TABLE "users", "storage_deletions" CASCADE');
}
