import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import { DEFAULT_ERRORS, type ErrorResponseBody } from '../http/error-codes.js';

/**
 * Uniforma tutte le risposte di errore a `{ statusCode, code, message }`.
 * - Le eccezioni che specificano `code` mantengono codice e messaggio propri.
 * - Le altre ricevono codice e messaggio italiano predefiniti per lo stato,
 *   così i messaggi interni (es. "Cannot GET /x") non arrivano al client.
 * - Gli errori imprevisti diventano 500 senza stack trace; il dettaglio va solo nei log.
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const body = this.toBody(exception);
    response.status(body.statusCode).json(body);
  }

  private toBody(exception: unknown): ErrorResponseBody {
    if (!(exception instanceof HttpException)) {
      this.logger.error(
        'Errore non gestito',
        exception instanceof Error ? exception.stack : String(exception),
      );
      return { statusCode: 500, ...DEFAULT_ERRORS[500] };
    }

    const statusCode = exception.getStatus();
    const fallback = DEFAULT_ERRORS[statusCode] ?? {
      code: HttpStatus[statusCode] ?? 'ERROR',
      message: 'Richiesta non riuscita.',
    };
    const res = exception.getResponse();
    const custom =
      typeof res === 'object' && res !== null
        ? (res as Partial<ErrorResponseBody>)
        : {};

    const body: ErrorResponseBody = {
      statusCode,
      code: typeof custom.code === 'string' ? custom.code : fallback.code,
      message:
        typeof custom.code === 'string' && typeof custom.message === 'string'
          ? custom.message
          : fallback.message,
    };
    if (Array.isArray(custom.details)) body.details = custom.details;
    return body;
  }
}
