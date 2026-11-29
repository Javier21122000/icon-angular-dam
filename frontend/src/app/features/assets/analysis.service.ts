import { DestroyRef, Injectable, effect, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Subscription } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { Asset, AssetDetailResponse, AssetService } from './asset.service';
import { apiErrorMessage } from '../../core/api/api-error';

export interface AnalysisTask {
  phase: 'queued' | 'paused' | 'processing' | 'done' | 'error';
  message: string;
  asset?: AssetDetailResponse;
}
/** Coda unica per analisi automatiche e manuali. Non modifica mai la revisione. */
@Injectable({ providedIn: 'root' })
export class AnalysisService {
  private api = inject(AssetService);
  private auth = inject(AuthService);
  private recovery = new Subscription();
  private pending: string[] = [];
  private active = new Map<string, Subscription>();
  readonly tasks = signal<Record<string, AnalysisTask>>({});
  readonly unavailable = signal(false);
  readonly pausedUntil = signal<number | null>(null);
  private resumeTimer?: ReturnType<typeof setTimeout>;
  constructor() {
    effect(() => {
      if (!this.auth.user()) this.reset();
    });
    inject(DestroyRef).onDestroy(() => this.reset());
  }
  enqueue(id: string) {
    if (
      this.unavailable() ||
      !this.auth.getToken() ||
      ['queued', 'paused', 'processing'].includes(this.tasks()[id]?.phase)
    )
      return;
    this.set(id, { phase: 'queued', message: 'Analisi in coda' });
    this.pending.push(id);
    this.pump();
  }
  view(asset: Asset): Asset {
    const task = this.tasks()[asset.id];
    const result =
      task?.asset && Date.parse(task.asset.updatedAt) >= Date.parse(asset.updatedAt)
        ? task.asset
        : undefined;
    return {
      ...asset,
      ...(result
        ? {
            aiStatus: result.aiStatus,
            aiErrorCode: result.aiErrorCode,
            aiAnalyzedAt: result.aiAnalyzedAt,
            color: result.color,
            productType: result.productType,
            background: result.background,
            tags: result.tags,
            description: result.description,
          }
        : {}),
      ...(task?.phase === 'processing' ? { aiStatus: 'PROCESSING' as const } : {}),
    };
  }
  forget(id: string) {
    this.pending = this.pending.filter((value) => value !== id);
    this.active.get(id)?.unsubscribe();
    this.active.delete(id);
    this.tasks.update((tasks) => {
      const next = { ...tasks };
      delete next[id];
      return next;
    });
    this.pump();
  }
  private set(id: string, task: AnalysisTask) {
    this.tasks.update((tasks) => ({ ...tasks, [id]: task }));
  }
  private pump() {
    while (
      this.pending.length &&
      this.active.size < 2 &&
      !this.unavailable() &&
      this.pausedUntil() === null &&
      this.auth.getToken()
    ) {
      const id = this.pending.shift()!;
      const sub = new Subscription();
      this.active.set(id, sub);
      this.set(id, { phase: 'processing', message: 'Analisi in corso…' });
      sub.add(
        this.api.analyze(id).subscribe({
          next: (asset) => this.set(id, { phase: 'done', message: 'Analisi completata', asset }),
          error: (error) => {
            const code = error instanceof HttpErrorResponse ? error.error?.code : null;
            if (['AI_SUSPENDED', 'AI_RATE_LIMITED', 'RATE_LIMITED'].includes(code)) {
              this.active.delete(id);
              this.set(id, {
                phase: 'paused',
                message: 'Fotografia salvata. Analisi in attesa della ripresa automatica.',
              });
              if (!this.pending.includes(id)) this.pending.unshift(id);
              const value = error.headers.get('Retry-After');
              const seconds = value && /^\d+$/.test(value.trim()) ? Number(value) : 60;
              this.pausedUntil.set(
                Math.max(
                  this.pausedUntil() ?? 0,
                  Date.now() + (Number.isSafeInteger(seconds) ? Math.max(1, seconds) : 60) * 1000,
                ),
              );
              clearTimeout(this.resumeTimer);
              this.resume();
              return;
            }
            const message =
              code === 'AI_UNAVAILABLE'
                ? 'Analisi AI non disponibile sul server. Le fotografie sono salvate.'
                : code === 'AI_NO_COMPATIBLE_PROVIDER'
                  ? 'Nessun provider AI compatibile con le impostazioni di privacy o formato. Contatta chi gestisce il servizio prima di riprovare.'
                  : code === 'AI_ANALYSIS_IN_PROGRESS'
                    ? 'Analisi già in corso. Aggiorna il dettaglio per verificarne l’esito.'
                    : code === 'AI_ALREADY_COMPLETED'
                      ? 'Analisi già completata. Aggiorna il dettaglio per leggere i risultati.'
                      : code === 'RATE_LIMITED' || code === 'AI_RATE_LIMITED'
                        ? 'Limite analisi raggiunto. Attendi prima di riprovare.'
                        : code?.startsWith('AI_')
                          ? 'Analisi non riuscita. La fotografia è salvata: puoi riprovare.'
                          : 'Esito analisi non confermato. Aggiorna il dettaglio prima di riprovare. ' +
                            apiErrorMessage(error);
            this.set(id, { phase: 'error', message });
            if (code === 'AI_UNAVAILABLE') {
              clearTimeout(this.resumeTimer);
              this.pausedUntil.set(null);
              this.unavailable.set(true);
              for (const waiting of this.pending) this.set(waiting, { phase: 'error', message });
              this.pending = [];
            }
            // Legge lo stato persistito: un timeout client non prova un fallimento del server.
            const failedTask = this.tasks()[id];
            if (this.auth.getToken())
              this.recovery.add(
                this.api.detail(id).subscribe({
                  next: (asset) => {
                    if (this.tasks()[id] === failedTask)
                      this.set(id, { phase: 'error', message, asset });
                  },
                  error: () => {},
                }),
              );
            this.active.delete(id);
            this.pump();
          },
          complete: () => {
            this.active.delete(id);
            this.pump();
          },
        }),
      );
    }
  }
  private resume() {
    const remaining = (this.pausedUntil() ?? Date.now()) - Date.now();
    if (remaining > 0) {
      this.resumeTimer = setTimeout(() => this.resume(), Math.min(remaining, 2147483647));
      return;
    }
    this.pausedUntil.set(null);
    this.pump();
  }
  private reset() {
    clearTimeout(this.resumeTimer);
    this.pausedUntil.set(null);
    for (const sub of this.active.values()) sub.unsubscribe();
    this.recovery.unsubscribe();
    this.recovery = new Subscription();
    this.active.clear();
    this.pending = [];
    this.tasks.set({});
    this.unavailable.set(false);
  }
}
