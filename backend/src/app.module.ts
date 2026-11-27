import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AssetsModule } from './assets/assets.module.js';
import { AuthModule } from './auth/auth.module.js';
import { RateLimitModule } from './common/rate-limit/rate-limit.module.js';
import { validateEnv } from './config/env.validation.js';
import { DatabaseModule } from './database/database.module.js';
import { HealthModule } from './health/health.module.js';
import { UsersModule } from './users/users.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
      // nei test l'ambiente arriva da .env.test tramite vitest.config.e2e.ts
      ignoreEnvFile: process.env.NODE_ENV === 'test',
    }),
    DatabaseModule,
    RateLimitModule,
    UsersModule,
    AuthModule,
    AssetsModule,
    HealthModule,
  ],
})
export class AppModule {}
