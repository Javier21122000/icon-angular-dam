export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
}
/**
 * Risposta di login e di GET /api/auth/session. Il JWT non arriva mai al
 * codice: è in un cookie HttpOnly gestito solo dal browser.
 */
export interface SessionResponse {
  /** Da tenere solo in memoria e inviare in X-CSRF-Token sulle modifiche. */
  csrfToken: string;
  /** Secondi residui della sessione. */
  expiresIn: number;
  user: AuthUser;
}
