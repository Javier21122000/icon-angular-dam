import { Component, DestroyRef, ElementRef, inject, input, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, Subscription } from 'rxjs';
import { AssetService } from './asset.service';
import { apiErrorMessage } from '../../core/api/api-error';
import { csvFilename, downloadCsv } from './download-csv';
import { Icon } from '../../shared/icon';
export type ExportMode =
  'all' | 'filtered' | 'selected' | 'latest' | 'APPROVED' | 'PENDING_REVIEW' | 'REJECTED';
@Component({
  selector: 'app-export-dialog',
  standalone: true,
  imports: [FormsModule, Icon],
  templateUrl: './export-dialog.html',
  styleUrl: './export-dialog.scss',
})
export class ExportDialog {
  readonly filters = input<Record<string, string>>({});
  readonly ids = input<string[]>([]);
  readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  readonly busy = signal(false);
  readonly message = signal('');
  readonly error = signal('');
  mode: ExportMode = 'all';
  latest = 50;
  readonly modes: { value: ExportMode; title: string; detail: string }[] = [
    { value: 'all', title: 'Intero archivio', detail: 'Tutte le tue fotografie, senza filtri.' },
    {
      value: 'filtered',
      title: 'Risultati filtrati',
      detail: 'La ricerca e i filtri attivi, su tutte le pagine.',
    },
    {
      value: 'selected',
      title: 'Fotografie selezionate',
      detail: 'Solo le selezioni esplicite, anche su pagine diverse.',
    },
    {
      value: 'latest',
      title: 'Ultime N fotografie',
      detail: 'Le più recenti in ordine di caricamento.',
    },
    { value: 'APPROVED', title: 'Approvate', detail: 'Solo le fotografie approvate.' },
    {
      value: 'PENDING_REVIEW',
      title: 'Da rivedere',
      detail: 'Solo le fotografie in attesa di revisione.',
    },
    { value: 'REJECTED', title: 'Scartate', detail: 'Solo le fotografie scartate.' },
  ];
  private api = inject(AssetService);
  private destroy = inject(DestroyRef);
  private request?: Subscription;
  private opener?: HTMLElement;
  open() {
    this.opener = document.activeElement as HTMLElement;
    this.message.set('');
    this.error.set('');
    this.mode = this.ids().length ? 'selected' : 'filtered';
    this.dialog().nativeElement.showModal();
  }
  close() {
    this.request?.unsubscribe();
    this.dialog().nativeElement.close();
    this.opener?.focus();
  }
  trapFocus(event: KeyboardEvent) {
    if (event.key !== 'Tab' || event.ctrlKey || event.altKey || event.metaKey) return;
    const controls = Array.from(
      this.dialog().nativeElement.querySelectorAll<HTMLElement>(
        'button,input,a[href],[tabindex="0"]',
      ),
    ).filter((el) => !el.matches(':disabled') && el.getClientRects().length > 0);
    const first = controls[0],
      last = controls.at(-1);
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
    this.message.set('');
    if (this.mode === 'selected' && (!this.ids().length || this.ids().length > 1000)) {
      this.error.set('Seleziona da 1 a 1.000 fotografie nella galleria.');
      return;
    }
    if (
      this.mode === 'latest' &&
      (!Number.isInteger(this.latest) || this.latest < 1 || this.latest > 10000)
    ) {
      this.error.set('Inserisci un numero intero da 1 a 10.000.');
      this.dialog().nativeElement.querySelector<HTMLInputElement>('#latest')?.focus();
      return;
    }
    const selectedCount = this.ids().length;
    const filters: Record<string, string> =
      this.mode === 'filtered'
        ? { ...this.filters() }
        : this.mode === 'latest'
          ? { latest: String(this.latest) }
          : ['APPROVED', 'PENDING_REVIEW', 'REJECTED'].includes(this.mode)
            ? { status: this.mode }
            : {};
    const request =
      this.mode === 'selected' ? this.api.exportSelected(this.ids()) : this.api.exportCsv(filters);
    this.busy.set(true);
    this.request = request
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.busy.set(false)),
      )
      .subscribe({
        next: (res) => {
          if (!res.body) {
            this.error.set('Il server non ha restituito il CSV. Riprova.');
            return;
          }
          downloadCsv(res.body, csvFilename(res.headers.get('Content-Disposition')));
          const count = res.headers.get('X-Export-Count');
          const omitted =
            this.mode === 'selected' && count !== null && Number(count) < selectedCount;
          this.message.set(
            `CSV scaricato${count !== null ? ': ' + count + ' fotografie' : ''}.${omitted ? ' Alcune fotografie selezionate non sono più disponibili e sono state omesse.' : ''}`,
          );
        },
        error: (err) => this.error.set(apiErrorMessage(err)),
      });
  }
}
