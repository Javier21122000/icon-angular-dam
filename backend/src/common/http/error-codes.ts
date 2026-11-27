/** Codice e messaggio predefiniti per stato HTTP (formato errori di PROGETTAZIONE.md). */
export const DEFAULT_ERRORS: Record<number, { code: string; message: string }> =
  {
    400: { code: 'INVALID_INPUT', message: 'Dati non validi.' },
    401: {
      code: 'UNAUTHORIZED',
      message: 'Autenticazione richiesta o sessione scaduta.',
    },
    403: { code: 'FORBIDDEN', message: 'Operazione non consentita.' },
    404: { code: 'NOT_FOUND', message: 'Risorsa non trovata.' },
    413: {
      code: 'FILE_TOO_LARGE',
      message: 'Il file supera il peso massimo consentito.',
    },
    415: {
      code: 'UNSUPPORTED_FORMAT',
      message: 'Formato non supportato: sono accettati solo JPEG e PNG.',
    },
    422: {
      code: 'INVALID_IMAGE',
      message: 'Immagine non leggibile o danneggiata.',
    },
    429: {
      code: 'RATE_LIMITED',
      message: 'Troppe richieste. Riprova più tardi.',
    },
    500: { code: 'INTERNAL_ERROR', message: 'Errore interno del server.' },
    503: { code: 'SERVICE_UNAVAILABLE', message: 'Servizio non disponibile.' },
  };

export interface ErrorResponseBody {
  statusCode: number;
  code: string;
  message: string;
  /** Solo per INVALID_INPUT: elenco dei problemi di validazione. */
  details?: string[];
}
