import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import type { EnvironmentVariables } from '../../config/env.validation.js';

/**
 * Rate limit applicato solo alle rotte marcate (@LoginRateLimit, @UploadRateLimit, @AnalyzeRateLimit).
 * Contatori in memoria: adeguati a una singola istanza dell'API.
 * ThrottlerModule è globale: il guard è utilizzabile in ogni modulo.
 */
@Module({
  imports: [
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<EnvironmentVariables, true>) => {
        const loginMs =
          config.get('LOGIN_RATE_WINDOW_SECONDS', { infer: true }) * 1000;
        const analyzeMs =
          config.get('AI_ANALYZE_RATE_WINDOW_SECONDS', { infer: true }) * 1000;
        const uploadMs =
          config.get('UPLOAD_RATE_WINDOW_SECONDS', { infer: true }) * 1000;
        return {
          // solo Retry-After, impostato da RateLimitGuard
          setHeaders: false,
          throttlers: [
            {
              // per IP (richiesta non autenticata); superata la soglia, blocco per una finestra
              name: 'login',
              limit: config.get('LOGIN_RATE_LIMIT', { infer: true }),
              ttl: loginMs,
              blockDuration: loginMs,
            },
            {
              // per utente; soglia ampia, pensata per fermare abusi, non i lotti di foto
              name: 'upload',
              limit: config.get('UPLOAD_RATE_LIMIT', { infer: true }),
              ttl: uploadMs,
              blockDuration: uploadMs,
            },
            {
              // per utente: ogni analisi ha un costo presso il provider AI
              name: 'analyze',
              limit: config.get('AI_ANALYZE_RATE_LIMIT', { infer: true }),
              ttl: analyzeMs,
              blockDuration: analyzeMs,
            },
          ],
        };
      },
    }),
  ],
})
export class RateLimitModule {}
