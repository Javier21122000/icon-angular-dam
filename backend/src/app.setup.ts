import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ConfigService } from '@nestjs/config';
import { HttpExceptionFilter } from './common/filters/http-exception.filter.js';
import { createValidationPipe } from './common/pipes/validation.pipe.js';
import type { EnvironmentVariables } from './config/env.validation.js';
import { serveFrontend } from './frontend/serve-frontend.js';

/** Configurazione HTTP condivisa da main.ts e dai test e2e. */
export function configureApp(app: INestApplication): void {
  const config =
    app.get<ConfigService<EnvironmentVariables, true>>(ConfigService);

  // nessuna indicazione sul framework nelle risposte
  (app as NestExpressApplication).disable('x-powered-by');

  if (config.get('TRUST_PROXY', { infer: true })) {
    // un solo hop: il proxy della piattaforma di deploy
    (app as NestExpressApplication).set('trust proxy', 1);
  }

  app.setGlobalPrefix('api');

  // Servizio unico: Angular su /, API su /api (stesso dominio, cookie SameSite=Strict).
  const frontend = config.get('FRONTEND_DIST_DIR', { infer: true });
  if (frontend) serveFrontend(app, frontend);

  app.useGlobalPipes(createValidationPipe());
  // margine di 1 MB oltre il limite di upload per le parti non-file del multipart
  app.useGlobalFilters(
    new HttpExceptionFilter(
      config.get('MAX_UPLOAD_BYTES', { infer: true }) + 1024 * 1024,
    ),
  );
  app.enableCors({
    origin: config
      .get('FRONTEND_ORIGIN', { infer: true })
      .split(',')
      .map((o) => o.trim()),
    // senza questo il browser nasconde questi header ad Angular nelle richieste cross-origin
    exposedHeaders: ['Retry-After', 'Content-Disposition', 'X-Export-Count'],
  });
}
