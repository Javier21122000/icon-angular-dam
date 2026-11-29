import { Injectable, effect, inject, signal } from '@angular/core';
import { of, tap, map, Observable } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { AssetList, AssetService } from './asset.service';
export function galleryParams(params: Record<string, unknown>): Record<string, string> {
  const page = Number(params['page']),
    limit = Number(params['limit']);
  const result: Record<string, string> = {
    page: String(Number.isSafeInteger(page) && page > 0 ? page : 1),
    limit: String(Number.isInteger(limit) && limit > 0 && limit <= 100 ? limit : 24),
  };
  for (const key of ['q', 'tag', 'status'])
    if (typeof params[key] === 'string' && params[key]) result[key] = String(params[key]);
  return result;
}
interface PageContext {
  key: string;
  page: number;
  limit: number;
  total: number;
}
@Injectable({ providedIn: 'root' })
export class GalleryContext {
  private api = inject(AssetService);
  readonly ids = signal<string[]>([]);
  readonly compact = signal(false);
  readonly selected = signal<ReadonlySet<string>>(new Set());
  readonly selectionMessage = signal('');
  readonly changed = signal(0);
  readonly pageState = signal<PageContext | null>(null);
  private scrolls = new Map<string, number>();
  private returning: string | null = null;
  private key(params: Record<string, unknown>) {
    return JSON.stringify(galleryParams(params));
  }
  constructor() {
    const auth = inject(AuthService);
    effect(() => {
      if (!auth.user()) {
        this.clear();
        this.ids.set([]);
        this.compact.set(false);
        this.pageState.set(null);
        this.scrolls.clear();
        this.returning = null;
      }
    });
  }
  setPage(result: AssetList, params: Record<string, unknown>) {
    const normalized = galleryParams(params);
    this.ids.set(result.items.map((item) => item.id));
    this.pageState.set({
      key: this.key(params),
      page: Number(normalized['page']),
      limit: Number(normalized['limit']),
      total: result.total,
    });
  }
  prepare(params: Record<string, unknown>, force = false): Observable<PageContext> {
    const normalized = galleryParams(params);
    if (!force && this.pageState()?.key === this.key(params)) return of(this.pageState()!);
    return this.api.list(normalized).pipe(
      tap((result) => this.setPage(result, normalized)),
      map(() => this.pageState()!),
    );
  }
  rememberScroll(params: Record<string, unknown>) {
    this.scrolls.set(this.key(params), window.scrollY);
  }
  markReturn(params: Record<string, unknown>) {
    this.returning = this.key(params);
  }
  restoreScroll(params: Record<string, unknown>) {
    const key = this.key(params);
    if (this.returning !== key) return;
    this.returning = null;
    const y = this.scrolls.get(key) ?? 0;
    requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, y)));
  }
  invalidate(removedId?: string) {
    if (removedId) {
      this.selected.update((ids) => {
        const next = new Set(ids);
        next.delete(removedId);
        return next;
      });
      this.ids.update((ids) => ids.filter((id) => id !== removedId));
    }
    this.pageState.set(null);
    this.changed.update((value) => value + 1);
  }
  toggle(id: string) {
    const next = new Set(this.selected());
    if (next.has(id)) next.delete(id);
    else if (next.size < 1000) next.add(id);
    else {
      this.selectionMessage.set('Puoi selezionare fino a 1.000 fotografie per esportazione.');
      return;
    }
    this.selected.set(next);
    this.selectionMessage.set('');
  }
  togglePage(ids: string[]) {
    const remove = ids.every((id) => this.selected().has(id));
    const next = new Set(this.selected());
    for (const id of ids) {
      if (remove) next.delete(id);
      else if (next.size < 1000) next.add(id);
    }
    this.selected.set(next);
    this.selectionMessage.set(
      !remove && ids.some((id) => !next.has(id))
        ? 'Raggiunto il limite di 1.000 fotografie selezionate.'
        : '',
    );
  }
  clear() {
    this.selected.set(new Set());
    this.selectionMessage.set('');
  }
}
