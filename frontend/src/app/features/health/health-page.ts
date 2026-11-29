import { RouterLink } from '@angular/router';
import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, catchError, map, of, startWith, switchMap } from 'rxjs';
import { HealthService } from '../../core/api/health.service';

type HealthState = 'loading' | 'success' | 'error';

@Component({
  selector: 'app-health-page',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './health-page.html',
  styleUrl: './health-page.scss',
})
export class HealthPage {
  private readonly health = inject(HealthService);
  private readonly retry = new Subject<void>();
  readonly state = signal<HealthState>('loading');

  constructor() {
    this.retry
      .pipe(
        startWith(undefined),
        switchMap(() =>
          this.health.check().pipe(
            map(() => 'success' as const),
            catchError(() => of('error' as const)),
            startWith('loading' as const),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((state) => this.state.set(state));
  }

  check() {
    this.retry.next();
  }
}
