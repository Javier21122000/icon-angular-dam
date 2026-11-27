import {
  Controller,
  Get,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';

@Controller('health')
export class HealthController {
  private readonly logger = new Logger(HealthController.name);

  constructor(private readonly dataSource: DataSource) {}

  /** Smoke test: nessun dettaglio sensibile nella risposta. */
  @Get()
  async check() {
    try {
      await this.dataSource.query('SELECT 1');
    } catch (error) {
      this.logger.error('Controllo database fallito', (error as Error).message);
      throw new ServiceUnavailableException({
        statusCode: 503,
        code: 'SERVICE_UNAVAILABLE',
        message: 'Servizio non disponibile.',
      });
    }
    return {
      status: 'ok',
      database: 'up',
      timestamp: new Date().toISOString(),
    };
  }
}
