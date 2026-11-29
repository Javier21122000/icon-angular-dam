import { HttpClient } from '@angular/common/http';
import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom, tap, timeout } from 'rxjs';
import { API_BASE_URL } from '../api/api.config';
import { AuthUser, SessionResponse } from './auth.models';

/**
 * Sessione del browser. Il JWT è in un cookie HttpOnly (Secure e SameSite=Strict
 * in produzione) che il codice non può leggere. Qui resta, solo in memoria, il
 * token CSRF della sessione: identifica la sessione attiva e va inviato
 * nell'header X-CSRF-Token per ogni modifica. Nessun dato in localStorage,
 * sessionStorage o cookie leggibili.
 */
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
      .post<SessionResponse>(`${this.base}/auth/login`, {
        email: email.trim().toLowerCase(),
        password,
      })
      .pipe(
        timeout(15000),
        tap((response) => {
          if (revision !== this.revision) throw new Error('Richiesta di accesso annullata.');
          if (!this.apply(response)) throw new Error('Risposta di accesso non valida.');
        }),
      );
  }

  /**
   * All'avvio (anche dopo un refresh) chiede al server se il cookie di sessione
   * è ancora valido. Non fallisce mai: senza sessione l'app parte anonima.
   */
  async restore(): Promise<void> {
    const revision = this.revision;
    try {
      const response = await firstValueFrom(
        this.http.get<SessionResponse>(`${this.base}/auth/session`).pipe(timeout(10000)),
      );
      if (revision === this.revision && !this.token) this.apply(response);
    } catch {
      // 401 (nessuna sessione), rete o timeout: si prosegue senza sessione.
    }
  }

  /** Token CSRF in memoria: presente solo con una sessione attiva e non scaduta. */
  getToken(): string | null {
    if (this.token && Date.now() >= this.expiresAt) this.expire(this.token);
    return this.token;
  }

  me() {
    return this.http.get<AuthUser>(`${this.base}/auth/me`).pipe(timeout(15000));
  }

  /** Chiude subito la sessione locale e chiede al server di cancellare il cookie. */
  logout() {
    this.clear();
    this.sessionReason.set(null);
    this.http
      .post<void>(`${this.base}/auth/logout`, null)
      .pipe(timeout(10000))
      .subscribe({ error: () => {} });
    void this.router.navigate(['/login']);
  }

  /** Una risposta 401 vecchia non deve invalidare un nuovo login. */
  expire(token: string) {
    if (this.token !== token) return;
    this.clear();
    this.sessionReason.set('expired');
    void this.router.navigate(['/login']);
  }

  private apply(response: SessionResponse): boolean {
    const deadline = Date.now() + Number(response?.expiresIn) * 1000;
    if (
      typeof response?.csrfToken !== 'string' ||
      response.csrfToken.length < 16 ||
      !Number.isFinite(deadline) ||
      deadline <= Date.now() ||
      !response.user?.id
    )
      return false;
    clearTimeout(this.timer);
    this.token = response.csrfToken;
    this.expiresAt = deadline;
    this.currentUser.set(response.user);
    this.sessionReason.set(null);
    this.scheduleExpiry();
    return true;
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
