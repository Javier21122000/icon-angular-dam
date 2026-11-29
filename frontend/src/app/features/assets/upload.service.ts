import { HttpErrorResponse, HttpEventType } from '@angular/common/http';
import { DestroyRef, effect, inject, Injectable, signal } from '@angular/core';
import { Subscription } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { apiErrorMessage } from '../../core/api/api-error';
import { AnalysisService } from './analysis.service';
import { MAX_UPLOAD_BYTES } from '../../core/api/api.config';
import { AssetService } from './asset.service';
export interface UploadItem {
  id: number;
  file: File;
  path?: string;
  assetId?: string;
  state: 'queued' | 'paused' | 'uploading' | 'processing' | 'done' | 'error';
  progress: number | null;
  message: string;
}
@Injectable({ providedIn: 'root' })
export class UploadService {
  private api = inject(AssetService);
  readonly analysis = inject(AnalysisService);
  readonly maxBytes = inject(MAX_UPLOAD_BYTES);
  private auth = inject(AuthService);
  private serial = 0;
  private active = new Map<number, Subscription>();
  readonly items = signal<UploadItem[]>([]);
  readonly completed = signal(0);
  readonly pausedUntil = signal<number | null>(null);
  private resumeTimer?: ReturnType<typeof setTimeout>;
  constructor() {
    effect(() => {
      if (!this.auth.user()) this.reset();
    });
    inject(DestroyRef).onDestroy(() => this.reset());
  }
  add(files: File[], paths: ReadonlyMap<File, string> = new Map()) {
    if (!this.auth.getToken()) return;
    this.items.update((items) => [
      ...items,
      ...files.map((file) => ({
        id: ++this.serial,
        file,
        path: paths.get(file) || file.webkitRelativePath || file.name,
        state: (file.size > this.maxBytes ? 'error' : 'queued') as UploadItem['state'],
        progress: null,
        message:
          file.size > this.maxBytes
            ? `File troppo grande: limite ${(this.maxBytes / 1048576).toLocaleString('it-IT')} MB.`
            : '',
      })),
    ]);
    this.pump();
  }
  removeAsset(id: string) {
    this.items.update((items) => items.filter((item) => item.assetId !== id));
  }
  dismiss() {
    this.items.update((items) => items.filter((i) => !['done', 'error'].includes(i.state)));
  }
  private patch(id: number, change: Partial<UploadItem>) {
    this.items.update((items) => items.map((i) => (i.id === id ? { ...i, ...change } : i)));
  }
  private pump() {
    if (!this.auth.getToken() || this.pausedUntil() !== null) return;
    for (const item of this.items().filter((i) => i.state === 'queued')) {
      if (this.active.size >= 2 || this.pausedUntil() !== null) break;
      const subscription = new Subscription();
      this.active.set(item.id, subscription);
      this.patch(item.id, { state: 'uploading' });
      subscription.add(
        this.api.upload(item.file).subscribe({
          next: (event) => {
            if (event.type === HttpEventType.UploadProgress)
              this.patch(item.id, {
                progress: event.total ? Math.round((event.loaded / event.total) * 100) : null,
                state: event.total && event.loaded >= event.total ? 'processing' : 'uploading',
              });
            if (event.type === HttpEventType.Response && event.status === 201) {
              this.patch(item.id, { state: 'done', progress: 100, assetId: event.body?.id });
              if (event.body?.id) this.analysis.enqueue(event.body.id);
              this.completed.update((n) => n + 1);
            }
          },
          error: (error) => {
            this.active.delete(item.id);
            if (
              error instanceof HttpErrorResponse &&
              error.status === 429 &&
              error.error?.code === 'RATE_LIMITED'
            ) {
              this.patch(item.id, { state: 'paused', progress: null, message: '' });
              this.pause(error.headers.get('Retry-After'));
            } else {
              this.patch(item.id, { state: 'error', message: apiErrorMessage(error) });
            }
            this.pump();
          },
          complete: () => {
            this.active.delete(item.id);
            this.pump();
          },
        }),
      );
    }
  }
  private pause(retryAfter: string | null) {
    // Il contratto usa secondi. Se manca/è invalido, attendere 60 s evita un ciclo rapido.
    const seconds =
      retryAfter !== null && /^\d+$/.test(retryAfter.trim()) ? Number(retryAfter) : NaN;
    const delay = Number.isSafeInteger(seconds) ? Math.max(1, seconds) * 1000 : 60000;
    const deadline = Date.now() + delay;
    this.pausedUntil.set(Math.max(this.pausedUntil() ?? 0, deadline));
    clearTimeout(this.resumeTimer);
    this.scheduleResume();
  }
  private scheduleResume() {
    const remaining = (this.pausedUntil() ?? Date.now()) - Date.now();
    if (remaining > 0) {
      this.resumeTimer = setTimeout(() => this.scheduleResume(), Math.min(remaining, 2147483647));
      return;
    }
    this.pausedUntil.set(null);
    // I file respinti tornano in coda nella posizione originale, prima dei nuovi file.
    this.items.update((items) =>
      items.map((item) => (item.state === 'paused' ? { ...item, state: 'queued' } : item)),
    );
    this.pump();
  }
  private reset() {
    clearTimeout(this.resumeTimer);
    this.pausedUntil.set(null);
    for (const sub of this.active.values()) sub.unsubscribe();
    this.active.clear();
    this.items.set([]);
  }
}
