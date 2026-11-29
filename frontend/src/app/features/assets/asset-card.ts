import { Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ReviewStatus } from '../../shared/review-status';
import { AiStatus } from '../../shared/ai-status';
import { AssetImage } from '../../shared/asset-image';
import { Asset, statusLabels } from './asset.service';
import { AnalysisService } from './analysis.service';
import { GalleryContext } from './gallery-context';
@Component({
  selector: 'app-asset-card',
  standalone: true,
  imports: [RouterLink, AssetImage, AiStatus, ReviewStatus],
  templateUrl: './asset-card.html',
  styleUrl: './asset-card.scss',
  host: {
    '[class.selected]': 'context.selected().has(asset().id)',
    '[class.compact]': 'compact()',
  },
})
export class AssetCard {
  readonly asset = input.required<Asset>();
  readonly compact = input(false);
  readonly queryParams = input.required<Record<string, string | number | null>>();
  readonly labels = statusLabels;
  readonly analysis = inject(AnalysisService);
  readonly context = inject(GalleryContext);
  toggle(event: Event) {
    this.context.toggle(this.asset().id);
    // A rejected selection (1000-ID limit) must also restore the native control.
    (event.target as HTMLInputElement).checked = this.context.selected().has(this.asset().id);
  }
}
