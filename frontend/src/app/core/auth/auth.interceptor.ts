import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { API_BASE_URL } from '../api/api.config';
import { AuthService } from './auth.service';

export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const base = new URL(inject(API_BASE_URL), document.baseURI);
  const url = new URL(request.url, document.baseURI);
  const path = base.pathname.replace(/\/$/, '');
  const api = url.origin === base.origin && url.pathname.startsWith(`${path}/`);
  const publicRequest = url.pathname === `${path}/auth/login` || url.pathname === `${path}/health`;
  if (!api || publicRequest) return next(request);

  const auth = inject(AuthService);
  const token = auth.getToken();
  const authenticated = token
    ? request.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
    : request;
  return next(authenticated).pipe(
    catchError((error: unknown) => {
      if (error instanceof HttpErrorResponse && error.status === 401 && token) auth.expire(token);
      return throwError(() => error);
    }),
  );
};
