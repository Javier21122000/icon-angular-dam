import {
  Component,
  ElementRef,
  HostListener,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import { Icon } from '../../shared/icon';
import { MAX_UPLOAD_BYTES } from '../../core/api/api.config';

type HelpView = 'menu' | 'keys' | 'info';

/** Keyboard commands actually implemented in ICON (AssetDetail, PhotoViewer, menus, dialogs). */
export const SHORTCUTS: { keys: string[]; label: string; where: string }[] = [
  { keys: ['←', '→'], label: 'Fotografia precedente o successiva', where: 'Review Workspace' },
  { keys: ['←', '→'], label: 'Fotografia precedente o successiva', where: 'Viewer' },
  { keys: ['Esc'], label: 'Chiudi viewer, finestre, menu e guida', where: 'Ovunque' },
  { keys: ['Tab'], label: 'Passa al controllo successivo', where: 'Ovunque' },
];

@Component({
  selector: 'app-help-menu',
  standalone: true,
  imports: [Icon],
  template: `<details class="help" #menu (toggle)="toggled()" (keydown.escape)="close(true)">
    <summary #summary aria-label="Aiuto"><app-icon name="guide" /><span>Aiuto</span></summary>
    <div class="help-panel" [class.wide]="view() !== 'menu'">
      @switch (view()) {
        @case ('menu') {
          <ul aria-label="Aiuto">
            <li>
              <button type="button" class="quiet" (click)="guide()">
                <app-icon name="guide" />Guida rapida
              </button>
            </li>
            <li>
              <button type="button" class="quiet" #keysItem (click)="show('keys')">
                <app-icon name="keyboard" />Scorciatoie da tastiera
              </button>
            </li>
            <li>
              <button type="button" class="quiet" #infoItem (click)="show('info')">
                <app-icon name="info" />Informazioni
              </button>
            </li>
          </ul>
        }
        @case ('keys') {
          <h2 #heading tabindex="-1">Scorciatoie da tastiera</h2>
          <dl class="shortcuts">
            @for (shortcut of shortcuts; track $index) {
              <div>
                <dt>
                  @for (key of shortcut.keys; track key) {
                    <kbd>{{ key }}</kbd>
                  }
                </dt>
                <dd>
                  {{ shortcut.label }}<small>{{ shortcut.where }}</small>
                </dd>
              </div>
            }
          </dl>
          <p class="note">Le frecce non agiscono mentre scrivi in un campo di testo.</p>
          <button type="button" class="quiet back" (click)="back()">
            <app-icon name="back" />Indietro
          </button>
        }
        @case ('info') {
          <h2 #heading tabindex="-1">Informazioni</h2>
          <p>
            ICON è lo spazio di lavoro per caricare, analizzare con l’AI, revisionare ed esportare
            le fotografie di produzione.
          </p>
          <dl class="facts">
            <div>
              <dt>Formati</dt>
              <dd>JPEG e PNG, anche da cartelle e sottocartelle</dd>
            </div>
            <div>
              <dt>Dimensione</dt>
              <dd>Fino a {{ maxMb }} MB per file</dd>
            </div>
            <div>
              <dt>Esportazione</dt>
              <dd>CSV fino a 1.000 fotografie selezionate o alle ultime 10.000</dd>
            </div>
          </dl>
          <button type="button" class="quiet back" (click)="back()">
            <app-icon name="back" />Indietro
          </button>
        }
      }
    </div>
  </details>`,
  styles: `
    .help {
      position: relative;
    }
    summary {
      display: flex;
      align-items: center;
      gap: 8px;
      list-style: none;
      cursor: pointer;
      min-height: 44px;
      padding: 10px 14px;
      border: 1px solid var(--line);
      border-radius: 10px;
    }
    summary::-webkit-details-marker {
      display: none;
    }
    .help-panel {
      position: absolute;
      right: 0;
      top: calc(100% + 8px);
      z-index: 40;
      width: 240px;
      padding: 8px;
      background: var(--paper);
      border: 1px solid var(--line);
      border-radius: 14px;
      box-shadow: 0 12px 36px #0002;
    }
    .help-panel.wide {
      width: min(320px, calc(100vw - 32px));
      padding: 16px;
    }
    ul {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    ul button {
      width: 100%;
      justify-content: flex-start;
      border-color: transparent;
      font-size: 12px;
    }
    ul button:hover {
      background: var(--ground);
    }
    h2 {
      margin-bottom: 12px;
      font-size: 14px;
      font-weight: 600;
      outline: none;
    }
    p {
      margin-bottom: 12px;
      line-height: 1.55;
    }
    dl {
      margin: 0 0 12px;
    }
    dl > div {
      display: grid;
      gap: 12px;
      padding: 8px 0;
      border-top: 1px solid var(--line);
    }
    .shortcuts > div {
      grid-template-columns: 64px 1fr;
      align-items: start;
    }
    .facts > div {
      grid-template-columns: 84px 1fr;
    }
    dt {
      display: flex;
      gap: 4px;
      color: var(--muted);
    }
    dd {
      margin: 0;
      line-height: 1.45;
    }
    dd small {
      display: block;
      color: var(--muted);
      font-size: 11px;
    }
    kbd {
      min-width: 24px;
      padding: 1px 6px;
      border: 1px solid var(--line);
      border-bottom-width: 2px;
      border-radius: 6px;
      font: inherit;
      font-size: 11px;
      text-align: center;
      color: var(--ink);
    }
    .note {
      color: var(--muted);
      font-size: 11px;
    }
    .back {
      min-height: 36px;
      padding: 6px 12px;
      font-size: 12px;
    }
    @media (max-width: 760px) {
      /* The button is not at the page edge (Profilo sits beside it): align to the gutter. */
      .help-panel {
        position: fixed;
        top: 80px;
        right: 16px;
      }
    }
    @media (max-width: 420px) {
      summary span {
        display: none;
      }
      summary {
        padding: 10px 12px;
      }
    }
  `,
})
export class HelpMenu {
  readonly guideRequested = output<void>();
  readonly view = signal<HelpView>('menu');
  readonly shortcuts = SHORTCUTS;
  readonly maxMb = (inject(MAX_UPLOAD_BYTES) / 1048576).toLocaleString('it-IT');
  private menu = viewChild.required<ElementRef<HTMLDetailsElement>>('menu');
  private summary = viewChild.required<ElementRef<HTMLElement>>('summary');
  private heading = viewChild<ElementRef<HTMLElement>>('heading');
  private keysItem = viewChild<ElementRef<HTMLButtonElement>>('keysItem');
  private infoItem = viewChild<ElementRef<HTMLButtonElement>>('infoItem');
  private from: HelpView = 'menu';

  constructor() {
    inject(Router)
      .events.pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.close());
  }

  @HostListener('document:click', ['$event']) outside(event: Event) {
    const menu = this.menu().nativeElement;
    if (menu.open && event.target instanceof Node && !menu.contains(event.target)) this.close();
  }

  toggled() {
    // Every opening starts from the list of entries.
    if (!this.menu().nativeElement.open) this.view.set('menu');
  }

  show(view: Exclude<HelpView, 'menu'>) {
    this.from = view;
    this.view.set(view);
    requestAnimationFrame(() => this.heading()?.nativeElement.focus({ preventScroll: true }));
  }

  back() {
    const from = this.from;
    this.view.set('menu');
    requestAnimationFrame(() =>
      (from === 'keys' ? this.keysItem() : this.infoItem())?.nativeElement.focus({
        preventScroll: true,
      }),
    );
  }

  guide() {
    this.close(true);
    this.guideRequested.emit();
  }

  close(restoreFocus = false) {
    const menu = this.menu().nativeElement;
    if (!menu.open) return;
    menu.open = false;
    this.view.set('menu');
    if (restoreFocus) this.summary().nativeElement.focus({ preventScroll: true });
  }
}
