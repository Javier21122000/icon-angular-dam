import { Component, input } from '@angular/core';
import { AssetStatus, statusLabels } from '../features/assets/asset.service';
import { Icon } from './icon';
@Component({
  selector: 'app-review-status',
  standalone: true,
  imports: [Icon],
  template: `<span [class]="status()"
    ><app-icon [name]="icons[status()]" />{{ labels[status()] }}</span
  >`,
  styles: `
    :host {
      display: inline-flex;
      max-width: 100%;
    }
    span {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-height: 28px;
      padding: 5px 8px;
      border-radius: 8px;
      font-size: 11px;
      white-space: nowrap;
      font-weight: 500;
    }
    .APPROVED {
      color: #23603c;
      background: #edf6ef;
    }
    .REJECTED {
      color: #a02929;
      background: #fceded;
    }
    .PENDING_REVIEW {
      color: #79530c;
      background: #fff4da;
    }
    app-icon {
      width: 14px;
      height: 14px;
    }
  `,
})
export class ReviewStatus {
  readonly status = input.required<AssetStatus>();
  readonly labels = statusLabels;
  readonly icons = { APPROVED: 'check', REJECTED: 'close', PENDING_REVIEW: 'pending' };
}
