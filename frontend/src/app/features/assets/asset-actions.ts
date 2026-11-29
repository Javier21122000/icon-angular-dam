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
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, Observable } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { AssetDetailResponse, AssetService } from './asset.service';
import { Icon } from '../../shared/icon';
import { apiErrorMessage } from '../../core/api/api-error';
@Component({
  selector: 'app-asset-actions',
  standalone: true,
  imports: [FormsModule, Icon],
  templateUrl: './asset-actions.html',
  styleUrl: './asset-actions.scss',
})
export class AssetActions {
  readonly asset = input.required<AssetDetailResponse>();
  readonly renamed = output<AssetDetailResponse>();
  readonly deleted = output<string>();
  readonly operating = output<boolean>();
  private api = inject(AssetService);
  private destroy = inject(DestroyRef);
  readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  readonly busy = signal(false);
  readonly error = signal('');
  readonly mode = signal<'rename' | 'delete'>('rename');
  name = '';
  private opener?: HTMLElement;
  open(mode: 'rename' | 'delete') {
    this.opener = document.activeElement as HTMLElement;
    this.mode.set(mode);
    this.name = this.asset().displayName || this.asset().originalName;
    this.error.set('');
    this.dialog().nativeElement.showModal();
    if (mode === 'rename')
      requestAnimationFrame(() =>
        this.dialog().nativeElement.querySelector<HTMLInputElement>('input')?.select(),
      );
  }
  close() {
    if (this.busy()) return;
    this.dialog().nativeElement.close();
    this.opener?.focus();
  }
  trapFocus(event: KeyboardEvent) {
    if (event.key !== 'Tab') return;
    const nodes = Array.from(
      this.dialog().nativeElement.querySelectorAll<HTMLElement>('button,input'),
    ).filter((el) => !el.matches(':disabled') && el.getClientRects().length);
    const first = nodes[0],
      last = nodes.at(-1);
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }
  submit() {
    if (this.busy()) return;
    this.error.set('');
    const id = this.asset().id;
    if (
      this.mode() === 'rename' &&
      (!this.name.trim() ||
        this.name.trim().length > 255 ||
        /^[.\s]*\.|[\\/:*?"<>|\x00-\x1f\x7f]/.test(this.name.trim()))
    ) {
      this.error.set(
        'Inserisci un nome da 1 a 255 caratteri, senza percorsi o caratteri speciali.',
      );
      this.dialog().nativeElement.querySelector<HTMLInputElement>('input')?.focus();
      return;
    }
    this.busy.set(true);
    this.operating.emit(true);
    const request: Observable<AssetDetailResponse | void> =
      this.mode() === 'rename' ? this.api.rename(id, this.name) : this.api.delete(id);
    request
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => {
          this.busy.set(false);
          this.operating.emit(false);
        }),
      )
      .subscribe({
        next: (asset) => {
          if (this.mode() === 'rename' && (!asset || asset.id !== id)) {
            this.error.set('Esito della rinomina non confermato. Ricarica il dettaglio.');
            return;
          }
          this.dialog().nativeElement.close();
          this.opener?.focus();
          if (this.mode() === 'rename' && asset) this.renamed.emit(asset);
          else this.deleted.emit(id);
        },
        error: (err) => {
          this.error.set(
            err instanceof HttpErrorResponse && err.error?.code === 'AI_ANALYSIS_IN_PROGRESS'
              ? 'Analisi AI in corso: la fotografia non è stata eliminata. Attendi il termine e riprova.'
              : err instanceof HttpErrorResponse && err.status === 400
                ? 'Nome non valido: verifica lunghezza, caratteri ed estensione coerente con il formato originale.'
                : apiErrorMessage(err),
          );
        },
      });
  }
}
