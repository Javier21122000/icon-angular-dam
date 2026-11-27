import 'dotenv/config';
import { DataSource } from 'typeorm';
import { buildTypeOrmOptions } from './typeorm.options.js';

/** Data source usato solo dalla CLI TypeORM (migrazioni). */
const url = process.env.DATABASE_URL;
if (!url) {
  throw new Error('DATABASE_URL non impostata (vedi .env.example)');
}

export default new DataSource(
  buildTypeOrmOptions({
    url,
    ssl: process.env.DATABASE_SSL?.toLowerCase() === 'true',
    sslCa: process.env.DATABASE_SSL_CA,
  }),
);
