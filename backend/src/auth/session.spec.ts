import { ForbiddenException } from '@nestjs/common';
import type { Request } from 'express';
import {
  assertTrustedOrigin,
  readCookie,
  sessionCookieName,
  sessionCookieOptions,
} from './session.js';

const req = (headers: Record<string, string>) =>
  ({ headers }) as unknown as Request;

describe('sessione via cookie', () => {
  it('in produzione: __Host-, Secure, HttpOnly, SameSite=Strict, Path=/', () => {
    expect(sessionCookieName(true)).toBe('__Host-icon_session');
    expect(sessionCookieName(false)).toBe('icon_session');
    expect(sessionCookieOptions({ secure: true, maxAgeSeconds: 3600 })).toEqual(
      {
        httpOnly: true,
        secure: true,
        sameSite: 'strict',
        path: '/',
        maxAge: 3_600_000,
      },
    );
  });

  it('legge solo il cookie richiesto, anche tra altri cookie', () => {
    const r = req({ cookie: 'a=1; icon_session=abc.def.ghi; b=2' });
    expect(readCookie(r, 'icon_session')).toBe('abc.def.ghi');
    expect(readCookie(r, 'icon')).toBeNull();
    expect(readCookie(req({}), 'icon_session')).toBeNull();
    expect(
      readCookie(req({ cookie: 'icon_session=%E0%A4%A' }), 'icon_session'),
    ).toBeNull();
  });

  it('login e logout accettano solo le origini consentite o nessun Origin', () => {
    const allowed = ['https://icon.onrender.com'];
    expect(() => assertTrustedOrigin(req({}), allowed)).not.toThrow();
    expect(() =>
      assertTrustedOrigin(
        req({ origin: 'https://icon.onrender.com' }),
        allowed,
      ),
    ).not.toThrow();
    expect(() =>
      assertTrustedOrigin(req({ origin: 'https://evil.example' }), allowed),
    ).toThrow(ForbiddenException);
  });
});
