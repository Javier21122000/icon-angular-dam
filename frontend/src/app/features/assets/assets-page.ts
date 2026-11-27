import { Component, DestroyRef, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { Asset, AssetService, statusLabels } from './asset.service';
import { UploadPanel } from './upload-panel';
import { UploadService } from './upload.service';
import { AssetImage } from '../../shared/asset-image';
import { apiErrorMessage } from '../../core/api/api-error';
@Component({
  standalone: true,
  imports: [FormsModule, RouterLink, UploadPanel, AssetImage],
  templateUrl: './assets-page.html',
  styleUrl: './assets-page.scss',
})
export class AssetsPage {
  private api = inject(AssetService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private request?: Subscription;
  readonly queue = inject(UploadService);
  readonly items = signal<Asset[]>([]);
  readonly total = signal(0);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly labels = statusLabels;
  q = '';
  tag = '';
  status = '';
  page = 1;
  limit = 24;
  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      this.q = params.get('q') ?? '';
      this.tag = params.get('tag') ?? '';
      this.status = params.get('status') ?? '';
      const page = Number(params.get('page'));
      this.page = Number.isSafeInteger(page) && page >= 1 ? page : 1;
      const limit = Number(params.get('limit'));
      this.limit = Number.isInteger(limit) && limit >= 1 && limit <= 100 ? limit : 24;
      this.load();
    });
    effect(() => {
      if (this.queue.completed()) this.load();
    });
    inject(DestroyRef).onDestroy(() => this.request?.unsubscribe());
  }
  load() {
    this.request?.unsubscribe();
    this.loading.set(true);
    this.error.set('');
    this.request = this.api
      .list({
        page: String(this.page),
        limit: String(this.limit),
        ...(this.q ? { q: this.q } : {}),
        ...(this.tag ? { tag: this.tag } : {}),
        ...(this.status ? { status: this.status } : {}),
      })
      .subscribe({
        next: (result) => {
          this.items.set(result.items);
          this.total.set(result.total);
          this.loading.set(false);
        },
        error: (error) => {
          this.items.set([]);
          this.error.set(apiErrorMessage(error));
          this.loading.set(false);
        },
      });
  }
  filter(page = 1) {
    void this.router.navigate([], {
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
    this.q = '';
    this.tag = '';
    this.status = '';
    this.filter();
  }
}
