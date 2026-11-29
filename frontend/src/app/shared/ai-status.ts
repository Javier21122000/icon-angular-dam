import { Component, input } from '@angular/core';
import { Asset } from '../features/assets/asset.service';

@Component({
  selector: 'app-ai-status',
  standalone: true,
  template: `<span [class.failed]="status() === 'FAILED'">AI · {{ waiting() ? 'Analisi in attesa' : labels[status()] }}</span>`,
  styles: `
    :host {
      display: block;
      font-size: 12px;
      color: var(--muted);
      margin: 12px 0;
    }
    .failed {
      color: var(--danger);
    }
  `,
})
export class AiStatus {
  readonly waiting = input(false);
  readonly status = input.required<Asset['aiStatus']>();
  readonly labels = {
    PENDING: 'In attesa di analisi',
    PROCESSING: 'Analisi in corso',
    COMPLETED: 'Analisi completata',
    FAILED: 'Analisi non riuscita',
  };
}
