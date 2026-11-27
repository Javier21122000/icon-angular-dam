/** Contenuto del JWT: solo l'ID utente; i dati si rileggono dal DB. */
export interface JwtPayload {
  sub: string;
}
