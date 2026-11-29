/**
 * Contenuto del JWT: l'ID utente (i dati si rileggono dal DB) e il token CSRF
 * della sessione, che lega l'header X-CSRF-Token a questo specifico cookie.
 */
export interface JwtPayload {
  sub: string;
  csrf?: string;
  /** Scadenza (secondi Unix), aggiunta da @nestjs/jwt. */
  exp?: number;
}

/** Dati della sessione corrente, salvati sulla richiesta dalla strategia JWT. */
export interface AuthSession {
  source: 'cookie' | 'bearer';
  csrf: string | null;
  /** Scadenza (secondi Unix). */
  exp: number;
}
