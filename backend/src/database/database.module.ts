import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import type { EnvironmentVariables } from '../config/env.validation.js';
import { buildTypeOrmOptions } from './typeorm.options.js';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<EnvironmentVariables, true>) => ({
        ...buildTypeOrmOptions({
          url: config.get('DATABASE_URL', { infer: true }),
          ssl: config.get('DATABASE_SSL', { infer: true }),
          sslCa: config.get('DATABASE_SSL_CA', { infer: true }),
        }),
        // Fallisce rapidamente se il DB non è raggiungibile
        retryAttempts: 2,
        retryDelay: 1000,
      }),
    }),
  ],
})
export class DatabaseModule {}
