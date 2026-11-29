import type { AiStatus, AssetStatus } from '../entities/asset-status.enum.js';
import type { Asset } from '../entities/asset.entity.js';
import type { MediaUrlService } from '../media/media-url.service.js';

/** Elemento della galleria. Nessuna chiave di storage interna viene esposta. */
export interface AssetSummaryDto {
  id: string;
  /** Nome visualizzato, modificabile con PATCH /api/assets/:id/name. */
  displayName: string;
  /** Nome del file al caricamento: metadato immutabile. */
  originalName: string;
  mimeType: 'image/jpeg' | 'image/png';
  sizeBytes: number;
  width: number;
  height: number;
  /** "YYYY-MM-DDTHH:mm:ss" senza fuso (ora della fotocamera) oppure null. */
  capturedAt: string | null;
  cameraMake: string | null;
  cameraModel: string | null;
  status: AssetStatus;
  aiStatus: AiStatus;
  aiErrorCode: string | null;
  /** Fine dell'ultima analisi riuscita (ISO 8601 UTC) oppure null. */
  aiAnalyzedAt: string | null;
  color: string | null;
  productType: string | null;
  background: string | null;
  tags: string[];
  description: string | null;
  createdAt: string;
  updatedAt: string;
  /** URL firmato e temporaneo, utilizzabile direttamente in <img>. */
  thumbnailUrl: string;
}

/** Dettaglio: in più l'URL della preview grande. */
export interface AssetDetailDto extends AssetSummaryDto {
  previewUrl: string;
}

export function toAssetSummary(
  asset: Asset,
  urls: MediaUrlService,
): AssetSummaryDto {
  return {
    id: asset.id,
    displayName: asset.displayName,
    originalName: asset.originalName,
    mimeType: asset.mimeType,
    sizeBytes: asset.sizeBytes,
    width: asset.width,
    height: asset.height,
    capturedAt: asset.capturedAt ? asset.capturedAt.replace(' ', 'T') : null,
    cameraMake: asset.cameraMake,
    cameraModel: asset.cameraModel,
    status: asset.status,
    aiStatus: asset.aiStatus,
    aiErrorCode: asset.aiErrorCode,
    aiAnalyzedAt: asset.aiAnalyzedAt ? asset.aiAnalyzedAt.toISOString() : null,
    color: asset.color,
    productType: asset.productType,
    background: asset.background,
    tags: asset.tags,
    description: asset.description,
    createdAt: asset.createdAt.toISOString(),
    updatedAt: asset.updatedAt.toISOString(),
    thumbnailUrl: urls.sign(asset.id, 'thumbnail'),
  };
}

export function toAssetDetail(
  asset: Asset,
  urls: MediaUrlService,
): AssetDetailDto {
  return {
    ...toAssetSummary(asset, urls),
    previewUrl: urls.sign(asset.id, 'preview'),
  };
}

export interface AssetListResponseDto {
  items: AssetSummaryDto[];
  total: number;
  page: number;
  limit: number;
}
