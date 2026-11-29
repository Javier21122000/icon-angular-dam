import { Component, effect, input, output, signal } from '@angular/core';
/** URL firmati usati direttamente: nessun JWT, blob o riscrittura. */
@Component({
  selector: 'app-asset-image',
  standalone: true,
  template: `@if (source()) {
      <img
        [src]="source()"
        [alt]="alt()"
        width="400"
        height="400"
        [loading]="eager() ? 'eager' : 'lazy'"
        (error)="source.set('')"
      />
    } @else {
      <span
        >Anteprima non disponibile o URL scaduto.
        @if (interactive()) {
          <button
            type="button"
            (click)="$event.preventDefault(); $event.stopPropagation(); retry()"
          >
            Ricarica immagine
          </button>
        }
      </span>
    }`,
  styles: `
    :host {
      display: grid;
      place-items: center;
      width: 100%;
      height: 100%;
      min-height: 160px;
      color: var(--muted);
      font-size: 13px;
    }
    img {
      width: 100%;
      height: 100%;
      min-height: 0;
      object-fit: contain;
    }
    span {
      padding: 24px;
      text-align: center;
    }
  `,
})
export class AssetImage {
  url = input.required<string>();
  alt = input('');
  interactive = input(true);
  eager = input(false);
  source = signal('');
  readonly renew = output<void>();
  retry() {
    this.source.set(this.url());
    this.renew.emit();
  }
  constructor() {
    effect(() => {
      const url = this.url();
      try {
        const resolved = new URL(url);
        this.source.set(['http:', 'https:'].includes(resolved.protocol) ? url : '');
      } catch {
        this.source.set('');
      }
    });
  }
}
