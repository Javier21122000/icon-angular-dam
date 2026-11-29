import { SelectionActions } from './selection-actions';
import { GalleryContext } from './gallery-context';
import { AnalysisService } from './analysis.service';
import { DatePipe } from '@angular/common';
import { AssetCard } from './asset-card';
import {
  Component,
  DestroyRef,
  ElementRef,
  viewChild,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { Asset, AssetService } from './asset.service';
import { UploadPanel } from './upload-panel';
import { UploadService } from './upload.service';
import { Icon } from '../../shared/icon';
import { ChoiceControl } from '../../shared/choice-control';
import { ExportDialog } from './export-dialog';
import { apiErrorMessage } from '../../core/api/api-error';
@Component({
  standalone: true,
  imports: [
    SelectionActions,
    FormsModule,
    UploadPanel,
    AssetCard,
    DatePipe,
    Icon,
    ChoiceControl,
    ExportDialog,
  ],
  templateUrl: './assets-page.html',
  styleUrl: './assets-page.scss',
})
export class AssetsPage {
  readonly context = inject(GalleryContext);
  private api = inject(AssetService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private request?: Subscription;
  private pageScroll: number | null = null;
  private scrollFrame?: number;
  private destroyed = false;
  private grid = viewChild<ElementRef<HTMLElement>>('grid');
  private cancelPageScroll() {
    this.pageScroll = null;
    if (this.scrollFrame !== undefined) cancelAnimationFrame(this.scrollFrame);
  }
  changePage(page: number) {
    this.cancelPageScroll();
    this.pageScroll = page;
    this.filter(page);
  }
  private scrollNewPage() {
    if (this.pageScroll !== this.page) return;
    this.pageScroll = null;
    this.scrollFrame = requestAnimationFrame(() => {
      if (this.destroyed) return;
      const grid = this.grid()?.nativeElement;
      grid?.focus({ preventScroll: true });
      grid?.scrollIntoView({ block: 'start', behavior: 'instant' });
    });
  }
  readonly analysis = inject(AnalysisService);
  readonly compact = this.context.compact;
  private filterTimer?: ReturnType<typeof setTimeout>;
  readonly pageOptions = [12, 24, 36, 48].map((n) => ({
    value: String(n),
    label: n + ' fotografie',
    cells: n,
  }));
  readonly statusOptions = [
    { value: '', label: 'Tutti gli stati' },
    { value: 'PENDING_REVIEW', label: 'Da rivedere' },
    { value: 'APPROVED', label: 'Approvate' },
    { value: 'REJECTED', label: 'Scartate' },
  ];
  readonly queue = inject(UploadService);
  readonly items = signal<Asset[]>([]);
  readonly total = signal(0);
  readonly loading = signal(true);
  readonly error = signal('');
  q = '';
  tag = '';
  status = '';
  page = 1;
  limit = 24;
  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      clearTimeout(this.filterTimer);
      this.filterTimer = undefined;
      this.q = (params.get('q') ?? '').slice(0, 100);
      this.tag = (params.get('tag') ?? '').slice(0, 50);
      this.status = ['PENDING_REVIEW', 'APPROVED', 'REJECTED'].includes(params.get('status') ?? '')
        ? params.get('status')!
        : '';
      const page = Number(params.get('page'));
      this.page = Number.isSafeInteger(page) && page >= 1 ? page : 1;
      const limit = Number(params.get('limit'));
      this.limit = Number.isInteger(limit) && limit >= 1 && limit <= 100 ? limit : 24;
      this.load();
    });
    let completed = this.queue.completed(),
      changed = this.context.changed();
    effect(() => {
      const nextCompleted = this.queue.completed(),
        nextChanged = this.context.changed();
      if (nextCompleted !== completed || nextChanged !== changed) {
        completed = nextCompleted;
        changed = nextChanged;
        untracked(() => this.load());
      }
    });
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      if (this.scrollFrame !== undefined) cancelAnimationFrame(this.scrollFrame);
      this.request?.unsubscribe();
      clearTimeout(this.filterTimer);
    });
  }
  totalPages() {
    return Math.max(1, Math.ceil(this.total() / this.limit));
  }
  appliedFilters(): Record<string, string> {
    const params = this.route.snapshot.queryParamMap;
    const filters: Record<string, string> = {};
    for (const key of ['q', 'tag', 'status']) {
      const value = params.get(key);
      if (value) filters[key] = value;
    }
    return filters;
  }
  selectedIds() {
    return Array.from(this.context.selected());
  }
  pageSelected() {
    return (
      this.items().length > 0 && this.items().every((item) => this.context.selected().has(item.id))
    );
  }
  pagePartlySelected() {
    return (
      !this.pageSelected() && this.items().some((item) => this.context.selected().has(item.id))
    );
  }
  togglePage(event: Event) {
    this.context.togglePage(this.items().map((item) => item.id));
    const input = event.target as HTMLInputElement;
    input.checked = this.pageSelected();
    input.indeterminate = this.pagePartlySelected();
  }
  searchChanged() {
    this.cancelPageScroll();
    clearTimeout(this.filterTimer);
    // Cancel immediately, including during debounce, so stale responses cannot replace results.
    this.request?.unsubscribe();
    this.loading.set(true);
    this.filterTimer = setTimeout(() => {
      this.filterTimer = undefined;
      this.filter(1, true);
    }, 300);
  }
  statusChanged(value: string) {
    this.cancelPageScroll();
    this.status = value;
    this.filter();
  }
  limitChanged(value: string) {
    this.cancelPageScroll();
    this.limit = Number(value);
    this.filter();
  }
  limitValue() {
    return String(this.limit);
  }
  load() {
    this.request?.unsubscribe();
    this.loading.set(true);
    this.error.set('');
    this.request = this.api
      .list({
        page: String(this.page),
        limit: String(this.limit),
        ...this.appliedFilters(),
      })
      .subscribe({
        next: (result) => {
          this.items.set(result.items);
          const last = Math.max(1, Math.ceil(result.total / this.limit));
          if (this.page > last) {
            this.filter(last, true);
            return;
          }
          this.context.setPage(result, {
            ...this.appliedFilters(),
            page: this.page,
            limit: this.limit,
          });
          this.total.set(result.total);
          this.loading.set(false);
          this.scrollNewPage();
          this.context.restoreScroll({
            ...this.appliedFilters(),
            page: this.page,
            limit: this.limit,
          });
        },
        error: (error) => {
          this.items.set([]);
          this.error.set(apiErrorMessage(error));
          this.loading.set(false);
        },
      });
  }
  filter(page = 1, replaceUrl = false) {
    clearTimeout(this.filterTimer);
    this.filterTimer = undefined;
    const next = this.router.createUrlTree([], {
      relativeTo: this.route,
      queryParams: {
        q: this.q || null,
        tag: this.tag || null,
        status: this.status || null,
        page,
        limit: this.limit,
      },
    });
    if (this.router.serializeUrl(next) === this.router.url) {
      this.load();
      return;
    }
    void this.router.navigate([], {
      replaceUrl,
      relativeTo: this.route,
      queryParams: {
        q: this.q || null,
        tag: this.tag || null,
        status: this.status || null,
        page,
        limit: this.limit,
      },
    });
  }
  reset() {
    this.cancelPageScroll();
    this.q = '';
    this.tag = '';
    this.status = '';
    this.filter();
  }
}
