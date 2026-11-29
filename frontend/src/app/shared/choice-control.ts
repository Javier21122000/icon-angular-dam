import { Component, ElementRef, HostListener, input, output, viewChild } from '@angular/core';
import { Icon } from './icon';
export interface ChoiceOption {
  value: string;
  label: string;
  cells?: number;
}
/** Native disclosure + radio group: Tab, arrows and Space retain browser semantics. */
@Component({
  selector: 'app-choice',
  standalone: true,
  imports: [Icon],
  template: `<details #disclosure (keydown.escape)="close($event)">
    <summary>
      <span class="sr-only">{{ label() }}: </span>{{ currentLabel() }}<app-icon name="chevron" />
    </summary>
    <fieldset>
      <legend class="sr-only">{{ label() }}</legend>
      @for (option of options(); track option.value) {
        <label (click)="closeAfterClick()"
          ><input
            type="radio"
            [name]="label()"
            [value]="option.value"
            [checked]="value() === option.value"
            (change)="valueChange.emit(option.value)"
          />
          @if (option.cells) {
            <span class="mini-grid" aria-hidden="true">
              @for (cell of cells(option.cells); track $index) {
                <i></i>
              }
            </span>
          }
          <span>{{ option.label }}</span>
        </label>
      }
    </fieldset>
  </details>`,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
    details {
      position: relative;
    }
    summary {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      min-height: 44px;
      padding: 10px 14px;
      cursor: pointer;
      list-style: none;
      border: 1px solid var(--line);
      border-radius: 10px;
      background: var(--paper);
      font-size: 13px;
    }
    summary::-webkit-details-marker {
      display: none;
    }
    summary:hover {
      background: var(--ground);
    }
    details[open] summary {
      border-color: var(--ink);
    }
    fieldset {
      position: absolute;
      inset: calc(100% + 8px) 0 auto auto;
      min-width: 220px;
      margin: 0;
      padding: 6px;
      border: 1px solid var(--line);
      border-radius: 14px;
      background: var(--paper);
      box-shadow: 0 12px 36px #0002;
      z-index: 10;
    }
    label {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 8px 10px;
      min-height: 48px;
      cursor: pointer;
      border-radius: 8px;
      white-space: nowrap;
    }
    label:hover,
    label:has(:checked) {
      background: var(--ground);
    }
    input {
      width: 16px;
      min-height: 16px;
      height: 16px;
      padding: 0;
      margin: 0;
      accent-color: var(--ink);
      flex-shrink: 0;
    }
    .mini-grid {
      width: 32px;
      display: grid;
      grid-template-columns: repeat(6, 1fr);
      gap: 1px;
    }
    .mini-grid i {
      height: 3px;
      background: currentColor;
      border-radius: 1px;
      opacity: 0.6;
    }
    @media (max-width: 600px) {
      fieldset {
        left: 0;
        right: auto;
        min-width: min(240px, calc(100vw - 52px));
      }
    }
  `,
})
export class ChoiceControl {
  readonly label = input.required<string>();
  readonly value = input.required<string>();
  readonly options = input.required<ChoiceOption[]>();
  readonly valueChange = output<string>();
  private disclosure = viewChild.required<ElementRef<HTMLDetailsElement>>('disclosure');
  currentLabel() {
    return this.options().find((o) => o.value === this.value())?.label ?? this.value();
  }
  cells(count: number) {
    return Array(count).fill(0);
  }
  close(event?: Event) {
    if (!this.disclosure().nativeElement.open) return;
    event?.preventDefault();
    this.disclosure().nativeElement.open = false;
    this.disclosure().nativeElement.querySelector('summary')?.focus();
  }
  closeAfterClick() {
    this.close();
  }
  @HostListener('document:click', ['$event']) outside(event: Event) {
    if (!this.disclosure().nativeElement.contains(event.target as Node))
      this.disclosure().nativeElement.open = false;
  }
}
