import {
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';

/** The only value ever stored: whether the onboarding was completed (or skipped). */
export const ONBOARDING_KEY = 'icon.onboarding.completed';

export interface TourStep {
  title: string;
  text: string;
  keys?: string[];
  /** Real UI elements, in order of preference; the first visible one is highlighted. */
  targets: string[];
}

export const TOUR_STEPS: TourStep[] = [
  {
    title: 'Carica fotografie e cartelle',
    text: 'Trascina qui file JPEG o PNG, oppure usa Sfoglia file e Scegli cartella: le sottocartelle sono incluse. La coda mostra l’avanzamento di ogni file mentre continui a lavorare.',
    targets: ['[data-tour="upload"]'],
  },
  {
    title: 'Analisi AI e metadati',
    text: 'Dopo il caricamento ogni fotografia viene analizzata: lo stato dell’analisi è indicato sulla scheda. Tag e descrizione affiancano i metadati dello scatto, come dimensioni, data e fotocamera.',
    targets: ['.gallery app-ai-status', '[data-tour="upload"]'],
  },
  {
    title: 'Ricerca e filtri',
    text: 'Cerca per nome, descrizione o tag e restringi i risultati per stato di revisione o tag. Azzera riporta l’archivio completo.',
    targets: ['[data-tour="filters"]'],
  },
  {
    title: 'Review Workspace',
    text: 'Apri una fotografia per approvarla, scartarla o lasciarla da rivedere. Passa alla precedente o alla successiva con le frecce, anche nel viewer a tutto schermo; Esc chiude il viewer.',
    keys: ['←', '→', 'Esc'],
    targets: ['.gallery .photo-link', '[data-tour="library"]'],
  },
  {
    title: 'Selezione ed esportazione CSV',
    text: 'Seleziona le fotografie dalle caselle o con Seleziona pagina, anche su pagine diverse. Esporta crea un CSV dell’archivio, dei risultati filtrati o della selezione.',
    targets: ['[data-tour="export"]'],
  },
];

const LIBRARY = '/assets';
const GAP = 12;
const GUTTER = 16;

function readCompleted() {
  try {
    return localStorage.getItem(ONBOARDING_KEY) === 'true';
  } catch {
    return false;
  }
}

@Component({
  selector: 'app-onboarding-tour',
  standalone: true,
  template: `@if (step(); as current) {
    @if (ring(); as box) {
      <div
        class="tour-ring"
        aria-hidden="true"
        [style.top.px]="box.top"
        [style.left.px]="box.left"
        [style.width.px]="box.width"
        [style.height.px]="box.height"
      ></div>
    }
    <section
      #popover
      class="tour-popover"
      role="dialog"
      aria-modal="false"
      aria-labelledby="tour-title"
      aria-describedby="tour-text"
      tabindex="-1"
      [class.above]="placement().side === 'above'"
      [class.beside]="placement().side === 'beside'"
      [style.top.px]="placement().top"
      [style.left.px]="placement().left"
      [class.floating]="!ring()"
      [style.--arrow]="placement().arrow + 'px'"
      (keydown.escape)="$event.stopPropagation(); skip()"
    >
      <p class="tour-count">Passaggio {{ index() + 1 }} di {{ steps.length }}</p>
      <h2 id="tour-title" aria-live="polite">{{ current.title }}</h2>
      <p id="tour-text">{{ current.text }}</p>
      @if (current.keys) {
        <p class="tour-keys" aria-hidden="true">
          @for (key of current.keys; track key) {
            <kbd>{{ key }}</kbd>
          }
        </p>
      }
      <footer>
        <button type="button" class="quiet tour-skip" (click)="skip()">Salta</button>
        <span class="tour-move">
          <button type="button" class="quiet" [disabled]="index() === 0" (click)="go(-1)">
            Indietro</button
          ><button #primary type="button" (click)="last() ? finish() : go(1)">
            {{ last() ? 'Termina' : 'Avanti' }}
          </button>
        </span>
      </footer>
    </section>
  }`,
  styles: `
    .tour-ring {
      position: fixed;
      z-index: 60;
      pointer-events: none;
      border-radius: 12px;
      outline: 2px solid var(--ink);
      outline-offset: 4px;
      box-shadow: 0 0 0 8px #1d1d1f14;
    }
    .tour-popover {
      position: fixed;
      z-index: 61;
      width: min(340px, calc(100vw - 32px));
      padding: 18px 18px 14px;
      background: var(--paper);
      color: var(--ink);
      border: 1px solid var(--line);
      border-radius: 14px;
      box-shadow: 0 12px 36px #0002;
      animation: tour-enter 0.18s ease-out;
    }
    .tour-popover::before {
      content: '';
      position: absolute;
      top: -7px;
      left: calc(var(--arrow, 24px) - 6px);
      width: 12px;
      height: 12px;
      background: var(--paper);
      border-left: 1px solid var(--line);
      border-top: 1px solid var(--line);
      transform: rotate(45deg);
    }
    .tour-popover.floating::before {
      display: none;
    }
    .tour-popover.beside::before {
      top: var(--arrow, 24px);
      left: -7px;
      transform: rotate(-45deg);
    }
    .tour-popover.above::before {
      top: auto;
      bottom: -7px;
      transform: rotate(225deg);
    }
    .tour-count {
      margin-bottom: 6px;
      font-size: 11px;
      color: var(--muted);
      font-variant-numeric: tabular-nums;
    }
    h2 {
      margin-bottom: 8px;
      font-size: 16px;
      font-weight: 600;
    }
    #tour-text {
      margin-bottom: 12px;
      font-size: 13px;
      line-height: 1.55;
      color: var(--muted);
    }
    .tour-keys {
      display: flex;
      gap: 6px;
      margin-bottom: 12px;
    }
    kbd {
      min-width: 28px;
      padding: 3px 7px;
      border: 1px solid var(--line);
      border-bottom-width: 2px;
      border-radius: 6px;
      font: inherit;
      font-size: 12px;
      text-align: center;
    }
    footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .tour-move {
      display: flex;
      gap: 8px;
    }
    .tour-skip {
      border-color: transparent;
      padding-inline: 10px;
      color: var(--muted);
    }
    button {
      font-size: 13px;
    }
    @keyframes tour-enter {
      from {
        opacity: 0;
        transform: translateY(4px);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .tour-popover {
        animation: none;
      }
    }
  `,
})
export class OnboardingTour {
  readonly steps = TOUR_STEPS;
  readonly index = signal(-1);
  readonly step = computed(() => this.steps[this.index()] ?? null);
  readonly last = computed(() => this.index() === this.steps.length - 1);
  readonly ring = signal<{ top: number; left: number; width: number; height: number } | null>(null);
  readonly placement = signal<{
    top: number;
    left: number;
    arrow: number;
    side: 'below' | 'above' | 'beside';
  }>({ top: GUTTER, left: GUTTER, arrow: 24, side: 'below' });
  private popover = viewChild<ElementRef<HTMLElement>>('popover');
  private primary = viewChild<ElementRef<HTMLButtonElement>>('primary');
  private router = inject(Router);
  private opener?: HTMLElement;
  private target?: HTMLElement;
  private frame = 0;
  private waiting = 0;
  private layout?: ResizeObserver;
  /** Shown automatically at most once per session, and only until completed. */
  private autoShown = false;

  constructor() {
    const destroy = inject(DestroyRef);
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        // The tour describes the library: leaving it hides the tour without storing anything.
        if (!this.onLibrary()) this.hide();
        else this.autoStart();
      });
    if (this.onLibrary()) this.autoStart();
    destroy.onDestroy(() => this.hide());
  }

  get completed() {
    return readCompleted();
  }

  /** Opens the tour from the Profile menu, returning to the library first when needed. */
  start() {
    if (this.onLibrary()) {
      this.open();
      return;
    }
    const queryParams = this.router.parseUrl(this.router.url).queryParams;
    void this.router.navigate([LIBRARY], { queryParams }).then((done) => {
      if (done) this.open();
    });
  }

  go(direction: number) {
    const next = this.index() + direction;
    if (next < 0 || next >= this.steps.length) return;
    this.index.set(next);
    this.show();
  }

  skip() {
    this.end();
  }

  finish() {
    this.end();
  }

  @HostListener('window:resize')
  @HostListener('window:scroll')
  relayout() {
    if (this.index() < 0) return;
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => this.position());
  }

  private onLibrary() {
    return this.router.url.split(/[?#]/)[0] === LIBRARY;
  }

  private autoStart() {
    if (this.autoShown || this.completed || this.index() >= 0) return;
    this.autoShown = true;
    this.open();
  }

  /** Waits (briefly) for the lazily rendered library before attaching to its elements. */
  private open() {
    if (this.index() >= 0) {
      this.show();
      return;
    }
    const active = document.activeElement;
    this.opener =
      active instanceof HTMLElement && active !== document.body && !active.closest('.profile')
        ? active
        : undefined;
    let attempts = 0;
    const ready = () => {
      if (document.querySelector(this.steps[0]!.targets[0]!) || attempts++ > 120) {
        this.index.set(0);
        // Gallery results, upload queue and notices shift the layout while the tour is open.
        if (typeof ResizeObserver !== 'undefined') {
          this.layout = new ResizeObserver(() => this.relayout());
          this.layout.observe(document.body);
        }
        this.show();
      } else this.waiting = requestAnimationFrame(ready);
    };
    cancelAnimationFrame(this.waiting);
    ready();
  }

  private show() {
    const step = this.step();
    if (!step) return;
    this.target = this.find(step.targets);
    if (this.target) {
      const rect = this.target.getBoundingClientRect();
      if (rect.top < GUTTER || rect.bottom > innerHeight - GUTTER)
        this.target.scrollIntoView({
          block: 'center',
          behavior: this.reducedMotion() ? 'auto' : 'smooth',
        });
    }
    this.position();
    // Render first, then measure the popover and keep keyboard focus on the primary action.
    requestAnimationFrame(() => {
      this.position();
      this.primary()?.nativeElement.focus({ preventScroll: true });
    });
  }

  private reducedMotion() {
    return (
      typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  private find(selectors: string[]) {
    for (const selector of selectors) {
      const element = document.querySelector<HTMLElement>(selector);
      if (element && element.getClientRects().length) return element;
    }
    return undefined;
  }

  private position() {
    const target = this.target?.isConnected ? this.target : this.find(this.step()?.targets ?? []);
    this.target = target;
    const width = Math.min(340, innerWidth - GUTTER * 2),
      height = this.popover()?.nativeElement.offsetHeight ?? 220;
    if (!target) {
      this.ring.set(null);
      this.placement.set({
        top: Math.max(GUTTER, (innerHeight - height) / 2),
        left: (innerWidth - width) / 2,
        arrow: 24,
        side: 'below',
      });
      return;
    }
    const rect = target.getBoundingClientRect();
    this.ring.set({ top: rect.top, left: rect.left, width: rect.width, height: rect.height });
    const below = rect.bottom + GAP + 8,
      above = rect.top - GAP - 8 - height,
      beside = rect.right + GAP + 8;
    const centre = rect.left + rect.width / 2,
      left = Math.max(GUTTER, Math.min(centre - width / 2, innerWidth - GUTTER - width)),
      arrow = Math.max(18, Math.min(width - 18, centre - left));
    if (below + height <= innerHeight - GUTTER)
      this.placement.set({ top: below, left, arrow, side: 'below' });
    else if (above >= GUTTER) this.placement.set({ top: above, left, arrow, side: 'above' });
    else if (beside + width <= innerWidth - GUTTER) {
      // Tall targets (a photo card): sit beside them, aligned with their visible part.
      const visibleTop = Math.max(rect.top, GUTTER),
        top = Math.max(GUTTER, Math.min(visibleTop, innerHeight - GUTTER - height));
      this.placement.set({
        top,
        left: beside,
        arrow: Math.max(18, Math.min(height - 18, visibleTop + 24 - top)),
        side: 'beside',
      });
    } else
      this.placement.set({
        top: Math.max(GUTTER, Math.min(below, innerHeight - GUTTER - height)),
        left,
        arrow,
        side: 'below',
      });
  }

  private end() {
    try {
      localStorage.setItem(ONBOARDING_KEY, 'true');
    } catch {
      // Storage unavailable (private mode, blocked site data): the tour simply closes.
    }
    const opener = this.opener;
    this.hide();
    (opener?.isConnected ? opener : document.getElementById('workspace'))?.focus({
      preventScroll: true,
    });
  }

  private hide() {
    this.layout?.disconnect();
    this.layout = undefined;
    cancelAnimationFrame(this.frame);
    cancelAnimationFrame(this.waiting);
    this.index.set(-1);
    this.ring.set(null);
    this.target = undefined;
    this.opener = undefined;
  }
}
