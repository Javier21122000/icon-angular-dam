import { PhotoViewer } from './photo-viewer';
import { AnalysisService } from './analysis.service';
import { GalleryContext } from './gallery-context';
import { AssetActions } from './asset-actions';
import { ReviewStatus } from '../../shared/review-status';
import { galleryParams } from './gallery-context';
import { UploadService } from './upload.service';
import { HostListener, computed } from '@angular/core';
import { Icon } from '../../shared/icon';
import { AiStatus } from '../../shared/ai-status';
import { formatCapturedAt } from './captured-at';
import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe, DecimalPipe } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subject, switchMap, startWith, catchError, EMPTY, finalize, Subscription } from 'rxjs';
import { AssetDetailResponse, AssetService, AssetStatus, statusLabels } from './asset.service';
import { AssetImage } from '../../shared/asset-image';
import { apiErrorMessage } from '../../core/api/api-error';
@Component({
  selector: 'app-review-workspace',
  standalone: true,
  imports: [
    PhotoViewer,
    RouterLink,
    AssetImage,
    DatePipe,
    DecimalPipe,
    AiStatus,
    Icon,
    AssetActions,
    ReviewStatus,
  ],
  templateUrl: './asset-detail.html',
  styleUrl: './asset-detail.scss',
})
export class AssetDetail {
  readonly analysis = inject(AnalysisService);
  readonly context = inject(GalleryContext);
  private router = inject(Router);
  private queue = inject(UploadService);
  readonly navigating = signal(false);
  readonly contextReady = signal(false);
  readonly operationsBusy = signal(false);
  private positionRequest?: Subscription;
  private fallbackIndex = -1;
  readonly photoLoading = signal(false);
  private toastTimer?: ReturnType<typeof setTimeout>;
  notify(message: string) {
    clearTimeout(this.toastTimer);
    this.feedback.set(message);
    this.toastTimer = setTimeout(() => this.feedback.set(''), 4000);
  }
  readonly actions = { APPROVED: 'Approva', REJECTED: 'Scarta', PENDING_REVIEW: 'Da rivedere' };
  locked() {
    return this.photoLoading() || this.saving() || this.navigating() || this.operationsBusy();
  }
  positionLabel() {
    const state = this.context.pageState();
    if (!this.contextReady() || !state) return 'Posizione…';
    const index = this.context.ids().indexOf(this.asset()?.id ?? '');
    return index < 0
      ? `Fuori dai risultati · ${state.total}`
      : `${(state.page - 1) * state.limit + index + 1} di ${state.total}`;
  }
  canNavigate(direction: number) {
    const state = this.context.pageState();
    if (!this.contextReady() || !state || !this.asset()) return false;
    const index = this.context.ids().indexOf(this.asset()!.id);
    if (index < 0)
      return (
        this.fallbackIndex >= 0 &&
        (direction === 1
          ? this.fallbackIndex < this.context.ids().length
          : this.fallbackIndex > 0 || state.page > 1)
      );
    const position = (state.page - 1) * state.limit + index;
    return direction === -1 ? position > 0 : position + 1 < state.total;
  }
  private syncContext(force = false) {
    this.positionRequest?.unsubscribe();
    this.contextReady.set(false);
    this.positionRequest = this.context
      .prepare(this.route.snapshot.queryParams, force)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: () => this.contextReady.set(true),
        error: (error) => this.feedback.set('Posizione non disponibile. ' + apiErrorMessage(error)),
      });
  }
  markReturn() {
    this.context.markReturn(this.route.snapshot.queryParams);
  }
  private library(params = this.route.snapshot.queryParams) {
    this.context.markReturn(params);
    void this.router.navigate(['/assets'], { queryParams: params });
  }
  navigate(direction: number) {
    if (this.locked() || !this.canNavigate(direction) || !this.asset()) return;
    const params = galleryParams(this.route.snapshot.queryParams),
      ids = this.context.ids(),
      index = ids.indexOf(this.asset()!.id);
    const target = index < 0 ? this.fallbackIndex + (direction === -1 ? -1 : 0) : index + direction;
    const open = (id: string, nextParams: Record<string, string>) =>
      this.router
        .navigate(['/assets', id], { queryParams: nextParams })
        .finally(() => this.navigating.set(false));
    this.navigating.set(true);
    if (ids[target]) {
      void open(ids[target]!, params);
      return;
    }
    const nextParams = { ...params, page: String(Number(params['page']) + direction) };
    this.context
      .prepare(nextParams, true)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: () => {
          const nextIds = this.context.ids(),
            id = direction === 1 ? nextIds[0] : nextIds.at(-1);
          if (id) void open(id, nextParams);
          else {
            this.navigating.set(false);
            this.feedback.set('Non ci sono altre fotografie in questa direzione.');
            this.syncContext(true);
          }
        },
        error: (error) => {
          this.navigating.set(false);
          this.feedback.set(apiErrorMessage(error));
        },
      });
  }
  @HostListener('window:keydown', ['$event']) shortcuts(event: KeyboardEvent) {
    if (
      event.defaultPrevented ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      !['ArrowLeft', 'ArrowRight'].includes(event.key)
    )
      return;
    const target = event.target instanceof Element ? event.target : null;
    if (
      document.querySelector('dialog[open],details[open],[role="dialog"]') ||
      target?.closest(
        'input,textarea,select,summary,[contenteditable]:not([contenteditable="false"]),[role="textbox"],[role="slider"]',
      )
    )
      return;
    const direction = event.key === 'ArrowLeft' ? -1 : 1;
    event.preventDefault();
    event.stopPropagation();
    if (this.canNavigate(direction) && !this.locked()) {
      this.navigate(direction);
    }
  }
  renamed(asset: AssetDetailResponse) {
    if (this.asset()?.id !== asset.id) {
      this.context.invalidate();
      if (this.asset()) this.syncContext(true);
      return;
    }
    this.fallbackIndex = this.context.ids().indexOf(asset.id);
    this.asset.set(asset);
    this.context.invalidate();
    this.notify('Nome aggiornato.');
    this.syncContext(true);
  }
  deleted(deletedId = this.asset()?.id) {
    if (!deletedId) return;
    if (this.asset()?.id !== deletedId) {
      this.analysis.forget(deletedId);
      this.queue.removeAsset(deletedId);
      this.context.invalidate(deletedId);
      if (this.asset()) this.syncContext(true);
      return;
    }
    const id = deletedId,
      index = this.context.ids().indexOf(id),
      params = galleryParams(this.route.snapshot.queryParams);
    this.navigating.set(true);
    this.analysis.forget(id);
    this.queue.removeAsset(id);
    this.context.invalidate(id);
    this.context
      .prepare(params, true)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: () => {
          const next = index >= 0 ? this.context.ids()[index] : undefined;
          if (next)
            void this.router
              .navigate(['/assets', next], { queryParams: params })
              .finally(() => this.navigating.set(false));
          else this.library(params);
        },
        error: () => this.library(params),
      });
  }
  readonly view = computed(() => {
    const asset = this.asset();
    return asset ? this.analysis.view(asset) : null;
  });
  busy() {
    const phase = this.analysis.tasks()[this.asset()?.id ?? '']?.phase;
    return phase === 'queued' || phase === 'paused' || phase === 'processing';
  }
  analyze() {
    if (this.asset()) this.analysis.enqueue(this.asset()!.id);
  }
  aiError(code: string) {
    if (code === 'AI_NO_COMPATIBLE_PROVIDER')
      return 'Nessun provider compatibile con le impostazioni del server. Riprova dopo un aggiornamento della configurazione.';
    return code === 'AI_UNAVAILABLE'
      ? 'AI non configurata: contatta chi gestisce il servizio.'
      : 'L’ultima analisi non è riuscita. I dati già salvati restano disponibili.';
  }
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
              this.feedback.set('');
              this.photoLoading.set(true);
              return this.api.detail(params.get('id')!).pipe(
                catchError((error) => {
                  this.photoLoading.set(false);
                  this.error.set(apiErrorMessage(error));
                  return EMPTY;
                }),
              );
            }),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((asset) => {
        this.photoLoading.set(false);
        this.asset.set(asset);
        this.fallbackIndex = -1;
        this.syncContext();
      });
    this.destroy.onDestroy(() => {
      this.positionRequest?.unsubscribe();
      clearTimeout(this.toastTimer);
    });
  }
  private destroy = inject(DestroyRef);
  review(status: AssetStatus) {
    if (this.saving() || !this.asset()) return;
    this.saving.set(true);
    this.feedback.set('Salvataggio…');
    const id = this.asset()!.id;
    this.api
      .review(id, status)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (asset) => {
          if (this.asset()?.id !== id) {
            this.context.invalidate();
            if (this.asset()) this.syncContext(true);
            this.saving.set(false);
            return;
          }
          this.fallbackIndex = this.context.ids().indexOf(asset.id);
          this.asset.set(asset);
          this.context.invalidate();
          this.syncContext(true);
          this.saving.set(false);
          this.notify('Stato aggiornato.');
        },
        error: (error) => {
          this.saving.set(false);
          if (this.asset()?.id === id) this.feedback.set(apiErrorMessage(error));
        },
      });
  }
}
import { DestroyRef } from '@angular/core';
