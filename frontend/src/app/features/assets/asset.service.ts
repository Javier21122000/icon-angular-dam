import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { API_BASE_URL } from '../../core/api/api.config';
export type AssetStatus = 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED';
export interface Asset {
  id: string;
  originalName: string;
  mimeType: 'image/jpeg' | 'image/png';
  sizeBytes: number;
  width: number;
  height: number;
  capturedAt: string | null;
  cameraMake: string | null;
  cameraModel: string | null;
  createdAt: string;
  updatedAt: string;
  aiStatus: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED';
  aiErrorCode: string | null;
  color: string | null;
  productType: string | null;
  background: string | null;
  description: string | null;
  status: AssetStatus;
  tags: string[];
  thumbnailUrl: string;
}
export interface AssetDetailResponse extends Asset {
  previewUrl: string;
}
export interface AssetList {
  items: Asset[];
  total: number;
  page: number;
  limit: number;
}
export const statusLabels: Record<AssetStatus, string> = {
  PENDING_REVIEW: 'Da rivedere',
  APPROVED: 'Approvata',
  REJECTED: 'Scartata',
};
@Injectable({ providedIn: 'root' })
export class AssetService {
  private http = inject(HttpClient);
  private base = inject(API_BASE_URL);
  list(filters: Record<string, string>) {
    return this.http.get<AssetList>(`${this.base}/assets`, {
      params: new HttpParams({ fromObject: filters }),
    });
  }
  detail(id: string) {
    return this.http.get<AssetDetailResponse>(`${this.base}/assets/${encodeURIComponent(id)}`);
  }
  review(id: string, status: AssetStatus) {
    return this.http.patch<AssetDetailResponse>(
      `${this.base}/assets/${encodeURIComponent(id)}/status`,
      {
        status,
      },
    );
  }
  upload(file: File) {
    const body = new FormData();
    body.append('file', file);
    return this.http.post<AssetDetailResponse>(`${this.base}/assets`, body, {
      observe: 'events',
      reportProgress: true,
    });
  }
}
