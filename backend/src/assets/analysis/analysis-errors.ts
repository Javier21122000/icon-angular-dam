import { ConflictException, HttpException, HttpStatus } from '@nestjs/common';
import type { AiErrorCode } from '../../ai/ai.errors.js';

const make = (
  status: HttpStatus,
  code: string,
  message: string,
  retryAfterMs?: number,
) =>
  new HttpException(
    {
      code,
      message,
      // diventa l'header Retry-After (vedi HttpExceptionFilter), non è nel body
      ...(retryAfterMs !== undefined && {
        retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
      }),
    },
    status,
  );

/** Errori di POST /api/assets/:id/analyze. */
export const AnalysisErrors = {
  unavailable: () =>
    make(
      HttpStatus.SERVICE_UNAVAILABLE,
      'AI_UNAVAILABLE',
      "L'analisi AI non è configurata su questo server.",
    ),
  inProgress: () =>
    new ConflictException({
      code: 'AI_ANALYSIS_IN_PROGRESS',
      message: "Un'analisi di questa foto è già in corso.",
    }),
  alreadyCompleted: () =>
    new ConflictException({
      code: 'AI_ALREADY_COMPLETED',
      message:
        "La foto è già stata analizzata. Conferma per ripetere l'analisi e sostituire tag e descrizione.",
    }),
  /**
   * Nessun provider autorizzato disponibile (quote esaurite, pause): l'analisi
   * non parte e l'asset non viene toccato. Retry-After indica quando riprovare.
   */
  suspended: (retryAfterMs: number) =>
    make(
      HttpStatus.SERVICE_UNAVAILABLE,
      'AI_SUSPENDED',
      'Analisi AI sospesa: quota dei servizi AI temporaneamente esaurita. La foto è salvata; riprova più tardi.',
      retryAfterMs,
    ),
  /** Errore del provider, dopo aver salvato aiStatus=FAILED con lo stesso codice. */
  fromCode: (code: AiErrorCode, retryAfterMs?: number): HttpException => {
    switch (code) {
      case 'AI_TIMEOUT':
        return make(
          HttpStatus.GATEWAY_TIMEOUT,
          code,
          'Il servizio AI non ha risposto in tempo. Riprova.',
        );
      case 'AI_RATE_LIMITED':
        return make(
          HttpStatus.SERVICE_UNAVAILABLE,
          code,
          'Il servizio AI è momentaneamente sovraccarico. Riprova tra poco.',
          retryAfterMs,
        );
      case 'AI_SUSPENDED':
        return AnalysisErrors.suspended(retryAfterMs ?? 60_000);
      case 'AI_INVALID_RESPONSE':
        return make(
          HttpStatus.BAD_GATEWAY,
          code,
          'Il servizio AI ha restituito dati non validi. Riprova.',
        );
      case 'AI_PROVIDER_ERROR':
        return make(
          HttpStatus.BAD_GATEWAY,
          code,
          'Il servizio AI ha restituito un errore. Riprova più tardi.',
        );
      case 'AI_NO_COMPATIBLE_PROVIDER':
        return make(
          HttpStatus.SERVICE_UNAVAILABLE,
          code,
          'Nessun provider AI rispetta i requisiti di privacy o di formato configurati.',
        );
      case 'AI_IMAGE_UNAVAILABLE':
        return make(
          HttpStatus.SERVICE_UNAVAILABLE,
          code,
          "Immagine non disponibile per l'analisi. Riprova più tardi.",
        );
      default:
        return make(
          HttpStatus.INTERNAL_SERVER_ERROR,
          'AI_INTERNAL_ERROR',
          "Errore interno durante l'analisi. Riprova.",
        );
    }
  },
};
