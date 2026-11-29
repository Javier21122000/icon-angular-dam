import { HttpErrorResponse } from '@angular/common/http';

/** Messaggi controllati: non mostrare stack trace o testo arbitrario del server. */
export function apiErrorMessage(error: unknown, login = false): string {
  if (!(error instanceof HttpErrorResponse)) return 'Richiesta non riuscita. Riprova.';
  const code = error.error?.code;
  if (
    ['FILE_TOO_LARGE', 'IMAGE_TOO_LARGE', 'UNSUPPORTED_FORMAT', 'INVALID_IMAGE'].includes(code) &&
    typeof error.error.message === 'string'
  )
    return error.error.message;
  if (code === 'CSRF_INVALID') return 'Sessione non verificata. Ricarica la pagina e riprova.';
  if (code === 'INVALID_MEDIA_URL')
    return 'URL immagine scaduto. Ricarica la lista o il dettaglio.';
  if (code === 'IMAGE_TOO_LARGE') return 'L’immagine supera il limite di pixel consentito.';
  if (code === 'UNSUPPORTED_FORMAT' && typeof error.error.message === 'string')
    return error.error.message;
  if (code === 'NOT_FOUND')
    return 'Questa funzione non è ancora disponibile sul servizio. Riprova più tardi.';
  if (code === 'ASSET_NOT_FOUND') return 'Fotografia non trovata o non accessibile.';
  if (error.status === 413) return 'Il file supera il limite consentito dal server.';
  if (error.status === 415) return 'Formato non supportato. Scegli JPEG o PNG.';
  if (error.status === 422) return 'Immagine non leggibile o danneggiata.';
  switch (error.status) {
    case 0:
      return 'Impossibile raggiungere il servizio. Controlla la connessione e riprova.';
    case 400:
      return 'Controlla i dati inseriti e riprova.';
    case 401:
      return login ? 'Email o password non corrette.' : 'Sessione scaduta. Accedi di nuovo.';
    case 403:
      return 'Operazione non consentita.';
    case 429:
      return 'Troppi tentativi. Attendi prima di riprovare.';
    default:
      return error.status >= 500
        ? 'Servizio temporaneamente non disponibile. Riprova più tardi.'
        : 'Richiesta non riuscita. Riprova.';
  }
}
