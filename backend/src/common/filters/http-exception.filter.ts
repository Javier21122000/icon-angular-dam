import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { drainRequest } from '../http/drain-request.js';
import { DEFAULT_ERRORS, type ErrorResponseBody } from '../http/error-codes.js';

/**
 * Uniforma tutte le risposte di errore a `{ statusCode, code, message }`.
 * - Le eccezioni che specificano `code` mantengono codice e messaggio propri.
 * - Le altre ricevono codice e messaggio italiano predefiniti per lo stato,
 *   così i messaggi interni (es. "Cannot GET /x") non arrivano al client.
 * - Gli errori imprevisti diventano 500 senza stack trace; il dettaglio va solo nei log.
 * - Il corpo non letto della richiesta viene consumato prima di rispondere
 *   (vedi drainRequest), così un upload rifiutato riceve comunque la risposta.
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  /** @param maxDrainBytes byte non letti oltre i quali la connessione viene chiusa. */
  constructor(private readonly maxDrainBytes = 32 * 1024 * 1024) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const body = this.toBody(exception);
    const retryAfter = retryAfterSeconds(exception);
    void drainRequest(request, this.maxDrainBytes).then((canRespond) => {
      if (canRespond && !response.headersSent) {
        if (retryAfter !== undefined)
          response.setHeader('Retry-After', String(retryAfter));
        response.status(body.statusCode).json(body);
      }
    });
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

/** `retryAfterSeconds` nella risposta dell'eccezione → header Retry-After (non nel body). */
function retryAfterSeconds(exception: unknown): number | undefined {
  if (!(exception instanceof HttpException)) return undefined;
  const res = exception.getResponse() as { retryAfterSeconds?: unknown };
  const v =
    typeof res === 'object' && res !== null ? res.retryAfterSeconds : undefined;
  return typeof v === 'number' && Number.isFinite(v) && v > 0
    ? Math.ceil(v)
    : undefined;
}
