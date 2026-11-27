import { HttpErrorResponse } from '@angular/common/http';

/** Messaggi controllati: non mostrare stack trace o testo arbitrario del server. */
export function apiErrorMessage(error: unknown, login = false): string {
  if (!(error instanceof HttpErrorResponse)) return 'Richiesta non riuscita. Riprova.';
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
