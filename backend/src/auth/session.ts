import { ForbiddenException } from '@nestjs/common';
import type { CookieOptions, Request } from 'express';
import { randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Sessione del browser: il JWT viaggia solo in un cookie HttpOnly, mai nel body
 * né nello storage del browser. Il client riceve invece un token CSRF, legato
 * al JWT (claim `csrf`), da tenere in memoria e inviare nell'header
 * `X-CSRF-Token` per ogni richiesta che modifica dati.
 *
 * I client non-browser (script, test) possono continuare a usare
 * `Authorization: Bearer`: quell'header non è inviato automaticamente da un
 * altro sito, quindi non richiede il controllo CSRF.
 */
export const CSRF_HEADER = 'x-csrf-token';

/** Metodi che non modificano dati: esenti dal controllo CSRF. */
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export interface SessionCookieConfig {
  /** true in produzione: cookie solo su HTTPS e prefisso `__Host-`. */
  secure: boolean;
  /** Durata della sessione in secondi (uguale a JWT_EXPIRES_IN). */
  maxAgeSeconds: number;
}

/**
 * `__Host-` obbliga il browser a rifiutare il cookie se non è Secure, con
 * Path=/ e senza Domain: non può essere impostato da sottodomini.
 */
export function sessionCookieName(secure: boolean): string {
  return secure ? '__Host-icon_session' : 'icon_session';
}

/**
 * SameSite=Strict: frontend e API sono sullo stesso dominio, quindi il cookie
 * non serve mai a richieste avviate da altri siti.
 */
export function sessionCookieOptions(
  config: SessionCookieConfig,
): CookieOptions {
  return {
    httpOnly: true,
    secure: config.secure,
    sameSite: 'strict',
    path: '/',
    maxAge: config.maxAgeSeconds * 1000,
  };
}

/** Opzioni per cancellare il cookie: stessi attributi, senza scadenza. */
export function clearSessionCookieOptions(secure: boolean): CookieOptions {
  return { httpOnly: true, secure, sameSite: 'strict', path: '/' };
}

/** Legge un cookie dall'header, senza dipendenze esterne. */
export function readCookie(req: Request, name: string): string | null {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index < 0 || part.slice(0, index).trim() !== name) continue;
    const value = part.slice(index + 1).trim();
    try {
      return decodeURIComponent(value) || null;
    } catch {
      return null;
    }
  }
  return null;
}

export function newCsrfToken(): string {
  return randomBytes(32).toString('base64url');
}

/** Il token è considerato presente solo nell'header dedicato, mai in query o body. */
export function assertCsrf(req: Request, expected: unknown): void {
  if (SAFE_METHODS.has(req.method.toUpperCase())) return;
  const received = req.headers[CSRF_HEADER];
  const valid =
    typeof expected === 'string' &&
    expected.length > 0 &&
    typeof received === 'string' &&
    Buffer.byteLength(received) === Buffer.byteLength(expected) &&
    timingSafeEqual(Buffer.from(received), Buffer.from(expected));
  if (!valid) throw csrfError();
}

/**
 * Difesa aggiuntiva per login e logout, che non hanno ancora (o non hanno più)
 * un token CSRF: se il browser dichiara un'origine, deve essere una di quelle
 * consentite. Le richieste senza Origin (client non-browser) passano.
 */
export function assertTrustedOrigin(req: Request, allowed: string[]): void {
  const origin = req.headers.origin;
  if (origin === undefined) return;
  if (!allowed.includes(origin)) throw csrfError();
}

function csrfError() {
  return new ForbiddenException({
    code: 'CSRF_INVALID',
    message: 'Richiesta non autorizzata: ricarica la pagina e riprova.',
  });
}
