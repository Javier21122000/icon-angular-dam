import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { API_BASE_URL } from '../api/api.config';
import { AuthService } from './auth.service';

/** Metodi che non modificano dati: nessun header CSRF. */
const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Il cookie di sessione lo invia il browser (stessa origine). Qui si aggiunge
 * solo il token CSRF alle modifiche verso l'API, mai ad altri domini o prefissi.
 */
export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const base = new URL(inject(API_BASE_URL), document.baseURI);
  const url = new URL(request.url, document.baseURI);
  const path = base.pathname.replace(/\/$/, '');
  const api = url.origin === base.origin && url.pathname.startsWith(`${path}/`);
  const publicRequest = [`${path}/auth/login`, `${path}/auth/logout`, `${path}/health`].includes(
    url.pathname,
  );
  if (!api || publicRequest) return next(request);

  const auth = inject(AuthService);
  const token = auth.getToken();
  const authenticated =
    token && !SAFE.has(request.method.toUpperCase())
      ? request.clone({ setHeaders: { 'X-CSRF-Token': token } })
      : request;
  return next(authenticated).pipe(
    catchError((error: unknown) => {
      if (error instanceof HttpErrorResponse && error.status === 401 && token) auth.expire(token);
      return throwError(() => error);
    }),
  );
};
