import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, catchError, EMPTY, startWith, switchMap, tap } from 'rxjs';
import { apiErrorMessage } from '../../core/api/api-error';
import { AuthService } from '../../core/auth/auth.service';

@Component({
  selector: 'app-assets-page',
  standalone: true,
  template: `<main>
    <header>
      <strong>ICON</strong><button type="button" (click)="auth.logout()">Esci</button>
    </header>
    <h1>Spazio di lavoro</h1>
    @if (loading()) {
      <p role="status">Verifica della sessione…</p>
    } @else if (error()) {
      <p role="alert">{{ error() }}</p>
      <button type="button" (click)="retry.next()">Riprova</button>
    } @else {
      <p role="status">Accesso verificato per {{ name() }}.</p>
    }
    <p>La galleria fotografica sarà disponibile in una fase successiva.</p>
  </main>`,
  styles: `
    main {
      max-width: 60rem;
      margin: 3rem auto;
      padding: 1rem;
    }
    header {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    button {
      padding: 0.6rem 1rem;
      font: inherit;
    }
    :focus-visible {
      outline: 3px solid #245ec7;
      outline-offset: 3px;
    }
  `,
})
export class AssetsPage {
  readonly auth = inject(AuthService);
  readonly retry = new Subject<void>();
  readonly loading = signal(true);
  readonly error = signal('');
  readonly name = signal('');
  constructor() {
    this.retry
      .pipe(
        startWith(undefined),
        switchMap(() => {
          this.loading.set(true);
          this.error.set('');
          return this.auth.me().pipe(
            tap((user) => {
              this.name.set(user.displayName);
              this.loading.set(false);
            }),
            catchError((error: unknown) => {
              this.error.set(apiErrorMessage(error));
              this.loading.set(false);
              return EMPTY;
            }),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe();
  }
}
