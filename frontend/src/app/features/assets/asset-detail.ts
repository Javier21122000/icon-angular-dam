import { formatCapturedAt } from './captured-at';
import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe, DecimalPipe } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Subject, switchMap, startWith, catchError, EMPTY } from 'rxjs';
import { AssetDetailResponse, AssetService, AssetStatus, statusLabels } from './asset.service';
import { AssetImage } from '../../shared/asset-image';
import { apiErrorMessage } from '../../core/api/api-error';
@Component({
  standalone: true,
  imports: [RouterLink, AssetImage, DatePipe, DecimalPipe],
  template: `<a class="back" routerLink="/assets" [queryParams]="route.snapshot.queryParams"
      >← Torna alla libreria</a
    >
    @if (error()) {
      <section class="state" role="alert">
        <h1>Fotografia non disponibile</h1>
        <p>{{ error() }}</p>
        <button (click)="reload.next()">Riprova</button>
      </section>
    } @else if (!asset()) {
      <p role="status">Caricamento fotografia…</p>
    } @else {
      <header>
        <h1>{{ asset()!.originalName }}</h1>
        <span class="badge">{{ labels[asset()!.status] }}</span>
      </header>
      <div class="detail">
        <div class="canvas">
          <app-asset-image
            [url]="asset()!.previewUrl || asset()!.thumbnailUrl"
            [alt]="asset()!.originalName"
            (renew)="reload.next()"
          />
        </div>
        <aside>
          <h2>Dettagli dello scatto</h2>
          <dl>
            <dt>Dimensioni</dt>
            <dd>{{ asset()!.width }} × {{ asset()!.height }} px</dd>
            <dt>Peso originale</dt>
            <dd>{{ asset()!.sizeBytes / 1048576 | number: '1.1-2' }} MB</dd>
            <dt>Formato</dt>
            <dd>{{ asset()!.mimeType }}</dd>
            <dt>Data di scatto</dt>
            <dd>{{ formatCapturedAt(asset()!.capturedAt) }}</dd>
            <dt>Fotocamera</dt>
            <dd>{{ asset()!.cameraMake || '' }} {{ asset()!.cameraModel || 'Non disponibile' }}</dd>
            <dt>Caricamento</dt>
            <dd>{{ asset()!.createdAt | date: 'dd/MM/yyyy HH:mm' }}</dd>
          </dl>
          <h2>Tag</h2>
          <p>{{ asset()!.tags?.join(', ') || 'Nessun tag disponibile' }}</p>
          <div class="review">
            <h2>Revisione</h2>
            <p>La scelta può essere modificata in qualsiasi momento.</p>
            @for (status of statuses; track status) {
              <button [disabled]="saving() || asset()!.status === status" (click)="review(status)">
                {{ labels[status] }}
              </button>
            }
            <p role="status">{{ feedback() }}</p>
          </div>
        </aside>
      </div>
    }`,
  styles: `
    .back {
      font-size: 13px;
      display: inline-flex;
      min-height: 44px;
      align-items: center;
    }
    header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 24px;
      margin: 20px 0 32px;
    }
    h1 {
      font-size: 28px;
      overflow-wrap: anywhere;
    }
    .badge {
      font-size: 12px;
      white-space: nowrap;
    }
    .detail {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 300px;
      gap: 32px;
    }
    .canvas {
      background: #e5e5e1;
      border-radius: 8px;
      height: 70vh;
      min-height: 380px;
    }
    .canvas app-asset-image {
      height: 100%;
    }
    h2 {
      font-size: 16px;
    }
    dl {
      font-size: 13px;
      margin: 24px 0 32px;
    }
    dt {
      color: var(--muted);
      margin-top: 20px;
    }
    dd {
      margin: 6px 0;
      overflow-wrap: anywhere;
    }
    .review {
      border-top: 1px solid var(--line);
      margin-top: 32px;
      padding-top: 16px;
    }
    .review p,
    aside > p {
      font-size: 13px;
      color: var(--muted);
      line-height: 1.6;
    }
    .review button {
      margin: 4px 6px 4px 0;
    }
    .state {
      padding: 60px 0;
    }
    @media (max-width: 1100px) {
      .detail {
        grid-template-columns: 1fr;
      }
      .canvas {
        height: 55vh;
      }
      header {
        align-items: start;
      }
      h1 {
        font-size: 22px;
      }
    }
  `,
})
export class AssetDetail {
  readonly formatCapturedAt = formatCapturedAt;
  readonly route = inject(ActivatedRoute);
  private api = inject(AssetService);
  readonly asset = signal<AssetDetailResponse | null>(null);
  readonly error = signal('');
  readonly feedback = signal('');
  readonly saving = signal(false);
  readonly reload = new Subject<void>();
  readonly labels = statusLabels;
  readonly statuses: AssetStatus[] = ['APPROVED', 'REJECTED', 'PENDING_REVIEW'];
  constructor() {
    this.route.paramMap
      .pipe(
        switchMap((params) =>
          this.reload.pipe(
            startWith(undefined),
            switchMap(() => {
              this.error.set('');
              this.asset.set(null);
              return this.api.detail(params.get('id')!).pipe(
                catchError((error) => {
                  this.error.set(apiErrorMessage(error));
                  return EMPTY;
                }),
              );
            }),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((asset) => this.asset.set(asset));
  }
  private destroy = inject(DestroyRef);
  review(status: AssetStatus) {
    if (this.saving() || !this.asset()) return;
    this.saving.set(true);
    this.feedback.set('Salvataggio…');
    this.api
      .review(this.asset()!.id, status)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (asset) => {
          this.asset.set(asset);
          this.saving.set(false);
          this.feedback.set('Stato aggiornato.');
        },
        error: (error) => {
          this.saving.set(false);
          this.feedback.set(apiErrorMessage(error));
        },
      });
  }
}
import { DestroyRef } from '@angular/core';
