import { InjectionToken } from '@angular/core';
import { apiBaseUrl, maxUploadBytes } from './api.generated';

export const API_BASE_URL = new InjectionToken<string>('API_BASE_URL', {
  providedIn: 'root',
  factory: () => apiBaseUrl,
});

export const MAX_UPLOAD_BYTES = new InjectionToken<number>('MAX_UPLOAD_BYTES', {
  providedIn: 'root',
  factory: () => maxUploadBytes,
});
