import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { timeout } from 'rxjs';
import { API_BASE_URL } from './api.config';

export interface HealthResponse {
  status: 'ok';
  database: 'up';
  timestamp: string;
}

@Injectable({ providedIn: 'root' })
export class HealthService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);

  check() {
    return this.http.get<HealthResponse>(`${this.baseUrl}/health`).pipe(timeout(5000));
  }
}
