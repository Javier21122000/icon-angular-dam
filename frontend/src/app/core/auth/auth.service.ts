import { HttpClient } from '@angular/common/http';
import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { tap, timeout } from 'rxjs';
import { API_BASE_URL } from '../api/api.config';
import { AuthUser, LoginResponse } from './auth.models';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly base = inject(API_BASE_URL);
  private readonly currentUser = signal<AuthUser | null>(null);
  readonly user = this.currentUser.asReadonly();
  private readonly sessionReason = signal<'expired' | null>(null);
  readonly reason = this.sessionReason.asReadonly();
  private token: string | null = null;
  private expiresAt = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private revision = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  login(email: string, password: string) {
    const revision = this.revision;
    return this.http
      .post<LoginResponse>(`${this.base}/auth/login`, {
        email: email.trim().toLowerCase(),
        password,
      })
      .pipe(
        timeout(15000),
        tap((response) => {
          if (revision !== this.revision) throw new Error('Richiesta di accesso annullata.');
          // exp viene letto solo per la scadenza locale: la firma è verificata da NestJS.
          let exp: number;
          try {
            const payload = response.accessToken.split('.')[1]!;
            exp = Number(JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))).exp);
          } catch {
            throw new Error('Risposta di accesso non valida.');
          }
          const deadline = Math.min(exp * 1000, Date.now() + response.expiresIn * 1000);
          if (
            response.tokenType !== 'Bearer' ||
            !Number.isFinite(deadline) ||
            deadline <= Date.now() ||
            !response.user?.id
          )
            throw new Error('Risposta di accesso non valida.');
          clearTimeout(this.timer);
          this.token = response.accessToken;
          this.expiresAt = deadline;
          this.currentUser.set(response.user);
          this.sessionReason.set(null);
          this.scheduleExpiry();
        }),
      );
  }

  getToken(): string | null {
    if (this.token && Date.now() >= this.expiresAt) this.expire(this.token);
    return this.token;
  }

  me() {
    return this.http.get<AuthUser>(`${this.base}/auth/me`).pipe(timeout(15000));
  }

  logout() {
    this.clear();
    this.sessionReason.set(null);
    void this.router.navigate(['/login']);
  }

  /** Una risposta 401 vecchia non deve invalidare un nuovo login. */
  expire(token: string) {
    if (this.token !== token) return;
    this.clear();
    this.sessionReason.set('expired');
    void this.router.navigate(['/login']);
  }

  private clear() {
    clearTimeout(this.timer);
    this.revision++;
    this.token = null;
    this.expiresAt = 0;
    this.currentUser.set(null);
  }

  private scheduleExpiry() {
    this.timer = setTimeout(
      () => {
        const token = this.getToken();
        if (token) this.scheduleExpiry();
      },
      Math.min(this.expiresAt - Date.now(), 2147483647),
    );
  }
}
