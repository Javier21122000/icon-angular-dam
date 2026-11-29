import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { API_BASE_URL } from '../api/api.config';
import { apiErrorMessage } from '../api/api-error';
import { HttpErrorResponse } from '@angular/common/http';
import { AuthService } from './auth.service';
import { authInterceptor } from './auth.interceptor';
import { authGuard, loginDestination } from './auth.guard';
import { LoginPage } from '../../features/auth/login-page';
import { AssetsPage } from '../../features/assets/assets-page';

function response(seconds = 60, id = 'user') {
  return {
    csrfToken: `csrf-${id}-${Math.random().toString(36).slice(2)}-0123456789`,
    expiresIn: seconds,
    user: { id, email: 'operator@example.com', displayName: 'Operatore' },
  };
}

describe('Autenticazione (HTTP simulato)', () => {
  let http: HttpTestingController;
  let auth: AuthService;
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'login', component: LoginPage },
          { path: 'assets', component: AssetsPage, canActivate: [authGuard] },
        ]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: '/api' },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthService);
  });
  afterEach(() => {
    http.verify();
    vi.useRealTimers();
  });

  function login(seconds = 60, id = 'user') {
    auth.login(' Operator@Example.com ', 'password').subscribe();
    const req = http.expectOne('/api/auth/login');
    expect(req.request.body).toEqual({ email: 'operator@example.com', password: 'password' });
    expect(req.request.headers.has('Authorization')).toBe(false);
    expect(req.request.headers.has('X-CSRF-Token')).toBe(false);
    const body = response(seconds, id);
    req.flush(body);
    return body.csrfToken;
  }

  it('nessun token nel browser: niente Authorization, CSRF solo sulle modifiche verso l’API', () => {
    const csrf = login();
    expect(auth.getToken()).toBe(csrf);
    expect(JSON.stringify(localStorage)).toBe('{}');
    expect(JSON.stringify(sessionStorage)).toBe('{}');
    const client = TestBed.inject(HttpClient);
    client.get('/api/assets').subscribe();
    const read = http.expectOne('/api/assets');
    expect(read.request.headers.has('X-CSRF-Token')).toBe(false);
    expect(read.request.headers.has('Authorization')).toBe(false);
    read.flush({});
    for (const method of ['POST', 'PATCH', 'DELETE'] as const) {
      client.request(method, '/api/assets/a').subscribe();
      const req = http.expectOne((r) => r.method === method && r.url === '/api/assets/a');
      expect(req.request.headers.get('X-CSRF-Token')).toBe(csrf);
      req.flush({});
    }
    for (const url of ['https://external.invalid/api/private', '/api-other/private']) {
      client.post(url, {}).subscribe();
      const req = http.expectOne(url);
      expect(req.request.headers.has('X-CSRF-Token')).toBe(false);
      req.flush({});
    }
  });

  it('dopo un refresh riprende la sessione dal cookie; senza cookie resta anonima', async () => {
    const restored = auth.restore();
    const session = http.expectOne('/api/auth/session');
    expect(session.request.method).toBe('GET');
    const body = response(1800);
    session.flush(body);
    await restored;
    expect(auth.getToken()).toBe(body.csrfToken);
    expect(auth.user()?.id).toBe('user');

    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    auth.logout();
    http.expectOne('/api/auth/logout').flush(null, { status: 204, statusText: 'No Content' });
    const anonymous = auth.restore();
    http
      .expectOne('/api/auth/session')
      .flush({ code: 'UNAUTHORIZED' }, { status: 401, statusText: 'Unauthorized' });
    await anonymous;
    expect(auth.getToken()).toBeNull();
    expect(auth.reason()).toBeNull();
  });

  it('login e /me con il cookie di sessione, senza header aggiunti', () => {
    login();
    expect(auth.user()?.displayName).toBe('Operatore');
    auth.me().subscribe();
    const me = http.expectOne('/api/auth/me');
    expect(me.request.headers.keys()).toEqual([]);
    me.flush({ id: 'user', email: 'operator@example.com', displayName: 'Operatore' });
  });

  it('logout cancella la sessione e naviga al login', () => {
    login();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    auth.logout();
    expect(auth.getToken()).toBeNull();
    expect(auth.user()).toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/login']);
    expect(auth.reason()).toBeNull();
    // il server cancella il cookie HttpOnly; un errore di rete non riapre la sessione
    const req = http.expectOne('/api/auth/logout');
    expect(req.request.method).toBe('POST');
    expect(req.request.headers.has('X-CSRF-Token')).toBe(false);
    req.flush(null, { status: 0, statusText: 'Network error' });
    expect(auth.getToken()).toBeNull();
  });

  it('scadenza automatica senza richieste HTTP', () => {
    vi.useFakeTimers();
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    login(2);
    vi.advanceTimersByTime(2100);
    expect(auth.getToken()).toBeNull();
    expect(auth.reason()).toBe('expired');
  });

  it('401 della sessione attiva la elimina, 503 la conserva', () => {
    login();
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    auth.me().subscribe({ error: () => {} });
    http.expectOne('/api/auth/me').flush({}, { status: 503, statusText: 'Unavailable' });
    expect(auth.getToken()).not.toBeNull();
    auth.me().subscribe({ error: () => {} });
    http.expectOne('/api/auth/me').flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(auth.getToken()).toBeNull();
    expect(auth.reason()).toBe('expired');
  });

  it('una risposta 401 vecchia non cancella una nuova sessione', () => {
    login();
    auth.me().subscribe({ error: () => {} });
    const old = http.expectOne('/api/auth/me');
    const current = login(60, 'new-user');
    old.flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(auth.getToken()).toBe(current);
  });

  it('un login tardivo dopo logout non ripristina la sessione', () => {
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    auth.login('operator@example.com', 'password').subscribe({ error: () => {} });
    const req = http.expectOne('/api/auth/login');
    auth.logout();
    http.expectOne('/api/auth/logout').flush(null);
    req.flush(response());
    expect(auth.getToken()).toBeNull();
  });

  it('credenziali errate non creano una sessione', () => {
    auth.login('operator@example.com', 'wrong').subscribe({ error: () => {} });
    http
      .expectOne('/api/auth/login')
      .flush({ code: 'INVALID_CREDENTIALS' }, { status: 401, statusText: 'Unauthorized' });
    expect(auth.getToken()).toBeNull();
    expect(auth.reason()).toBeNull();
  });

  it('guard devia al login conservando la destinazione interna', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/assets', LoginPage);
    expect(TestBed.inject(Router).url).toBe('/login?returnUrl=%2Fassets');
    expect(harness.routeNativeElement?.textContent).toContain('Accedi');
  });

  it('form blocca dati invalidi e invii duplicati; mostra errore e permette riprova', () => {
    const fixture = TestBed.createComponent(LoginPage);
    fixture.detectChanges();
    const page = fixture.componentInstance;
    page.submit();
    http.expectNone('/api/auth/login');
    page.form.setValue({ email: 'operator@example.com', password: 'wrong' });
    page.submit();
    page.submit();
    const req = http.expectOne('/api/auth/login');
    expect(page.loading()).toBe(true);
    req.flush({}, { status: 401, statusText: 'Unauthorized' });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Email o password non corrette');
    expect(page.loading()).toBe(false);
    expect(page.form.controls.password.value).toBe('');
    page.form.controls.password.setValue('retry');
    page.submit();
    http.expectOne('/api/auth/login').flush({}, { status: 429, statusText: 'Too Many Requests' });
    expect(page.error()).toContain('Troppi tentativi');
  });

  it('timeout login recuperabile e senza sessione', () => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(LoginPage);
    const page = fixture.componentInstance;
    page.form.setValue({ email: 'operator@example.com', password: 'password' });
    page.submit();
    const req = http.expectOne('/api/auth/login');
    vi.advanceTimersByTime(15001);
    expect(req.cancelled).toBe(true);
    expect(page.loading()).toBe(false);
    expect(page.error()).toContain('Riprova');
    expect(auth.getToken()).toBeNull();
  });

  it('rifiuta sessione scaduta o risposta malformata', () => {
    for (const body of [
      response(-1),
      { ...response(), csrfToken: 'corto' },
      { ...response(), csrfToken: undefined },
      { ...response(), user: null },
    ]) {
      auth.login('operator@example.com', 'password').subscribe({ error: () => {} });
      http.expectOne('/api/auth/login').flush(body);
      expect(auth.getToken()).toBeNull();
    }
  });
});

describe('Messaggi e destinazioni', () => {
  it('non accetta redirect esterni', () => {
    for (const url of ['https://evil.invalid', '//evil.invalid', '/assets\\evil', '/login', null])
      expect(loginDestination(url)).toBe('/assets');
    expect(loginDestination('/assets?status=APPROVED')).toBe('/assets?status=APPROVED');
  });
  it('mappa errori di rete e servizio senza divulgare dettagli', () => {
    expect(apiErrorMessage(new HttpErrorResponse({ status: 0 }))).toContain('connessione');
    expect(
      apiErrorMessage(new HttpErrorResponse({ status: 503, error: { message: 'secret' } })),
    ).toContain('temporaneamente');
    expect(
      apiErrorMessage(new HttpErrorResponse({ status: 403, error: { code: 'CSRF_INVALID' } })),
    ).toBe('Sessione non verificata. Ricarica la pagina e riprova.');
  });
});
