import { InjectionToken } from '@angular/core';
import { apiBaseUrl } from './api.generated';

export const API_BASE_URL = new InjectionToken<string>('API_BASE_URL', {
  providedIn: 'root',
  factory: () => apiBaseUrl,
});
