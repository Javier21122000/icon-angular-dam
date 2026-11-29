import type { Response } from 'supertest';

/** Nome del cookie di sessione fuori produzione (vedi src/auth/session.ts). */
export const SESSION_COOKIE = 'icon_session';

/** Cookie Set-Cookie della sessione, intero (attributi inclusi). */
export function sessionSetCookie(res: Response): string {
  const raw = res.headers['set-cookie'] as unknown as string[] | undefined;
  const cookie = raw?.find((c) => c.startsWith(`${SESSION_COOKIE}=`));
  if (!cookie) throw new Error('Login senza cookie di sessione');
  return cookie;
}

/** JWT della sessione letto dal cookie: i test lo usano come Bearer. */
export function sessionToken(res: Response): string {
  return decodeURIComponent(
    sessionSetCookie(res)
      .split(';')[0]!
      .slice(SESSION_COOKIE.length + 1),
  );
}
