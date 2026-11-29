import {
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, catchError, expand, finalize, from, map, mergeMap, of, reduce, tap } from 'rxjs';
import { AssetService } from './asset.service';
import { GalleryContext } from './gallery-context';
import { AnalysisService } from './analysis.service';
import { UploadService } from './upload.service';
import { Icon } from '../../shared/icon';
import { apiErrorMessage } from '../../core/api/api-error';
@Component({
  selector: 'app-selection-actions',
  standalone: true,
  imports: [Icon],
  templateUrl: './selection-actions.html',
  styleUrls: ['./asset-actions.scss', './selection-actions.scss'],
})
export class SelectionActions {
  readonly filters = input<Record<string, string>>({});
  readonly exportSelected = output<void>();
  readonly context = inject(GalleryContext);
  private api = inject(AssetService);
  private analysis = inject(AnalysisService);
  private queue = inject(UploadService);
  private destroy = inject(DestroyRef);
  readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  readonly selecting = signal(false);
  readonly deleting = signal(false);
  readonly confirmed = signal(false);
  readonly snapshot = signal<string[]>([]);
  readonly succeeded = signal(0);
  readonly failures = signal<{ id: string; message: string }[]>([]);
  readonly message = signal('');
  private opener?: HTMLElement;
  selectAll() {
    if (this.selecting() || this.deleting()) return;
    const filters = { ...this.filters() };
    this.selecting.set(true);
    this.message.set('');
    this.api
      .list({ ...filters, page: '1', limit: '100' })
      .pipe(
        expand((page) =>
          page.page * page.limit < page.total && page.items.length
            ? this.api.list({ ...filters, page: String(page.page + 1), limit: '100' })
            : EMPTY,
        ),
        reduce((ids, page) => {
          for (const item of page.items) ids.add(item.id);
          return ids;
        }, new Set<string>()),
        takeUntilDestroyed(this.destroy),
        finalize(() => this.selecting.set(false)),
      )
      .subscribe({
        next: (ids) => {
          this.context.selected.update((existing) => new Set([...existing, ...ids]));
          this.message.set(
            `${ids.size} risultati inclusi nella selezione. I risultati sono quelli letti durante questa operazione.`,
          );
        },
        error: (error) => this.message.set('Selezione non aggiornata. ' + apiErrorMessage(error)),
      });
  }
  openDelete() {
    if (this.deleting() || this.selecting() || !this.context.selected().size) return;
    this.opener = document.activeElement as HTMLElement;
    this.snapshot.set([...this.context.selected()]);
    this.succeeded.set(0);
    this.failures.set([]);
    this.confirmed.set(false);
    this.dialog().nativeElement.showModal();
  }
  close() {
    if (this.deleting()) return;
    this.dialog().nativeElement.close();
    this.opener?.focus();
  }
  deleteSelected() {
    if (this.deleting() || this.confirmed()) return;
    const ids = [...this.snapshot()];
    if (!ids.length) return;
    this.confirmed.set(true);
    this.deleting.set(true);
    from(ids)
      .pipe(
        mergeMap(
          (id) =>
            this.api.delete(id).pipe(
              map(() => ({ id, message: '' })),
              catchError((error) =>
                of({
                  id,
                  message:
                    error.status === 409
                      ? 'Analisi AI in corso: fotografia non eliminata. Attendi e riprova.'
                      : apiErrorMessage(error),
                }),
              ),
            ),
          2,
        ),
        tap((result) => {
          if (result.message) this.failures.update((items) => [...items, result]);
          else {
            this.succeeded.update((n) => n + 1);
            this.context.selected.update((selected) => {
              const next = new Set(selected);
              next.delete(result.id);
              return next;
            });
            this.analysis.forget(result.id);
            this.queue.removeAsset(result.id);
          }
        }),
        takeUntilDestroyed(this.destroy),
        finalize(() => {
          this.deleting.set(false);
          if (this.succeeded()) this.context.invalidate();
          this.message.set(
            `${this.succeeded()} eliminate, ${this.failures().length} non eliminate. Le fotografie non eliminate restano selezionate.`,
          );
        }),
      )
      .subscribe();
  }
}
