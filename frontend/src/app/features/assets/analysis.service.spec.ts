import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { vi } from 'vitest';
import { AnalysisService } from './analysis.service';
import { AssetService, AssetDetailResponse } from './asset.service';
import { UploadService } from './upload.service';
import { API_BASE_URL, MAX_UPLOAD_BYTES } from '../../core/api/api.config';
import { AuthService } from '../../core/auth/auth.service';
import { authInterceptor } from '../../core/auth/auth.interceptor';
import { csvFilename } from './download-csv';

function asset(
  id: string,
  aiStatus: AssetDetailResponse['aiStatus'] = 'COMPLETED',
): AssetDetailResponse {
  return {
    id,
    originalName: id + '.png',
    displayName: id + '.png',
    mimeType: 'image/png',
    sizeBytes: 1,
    width: 100,
    height: 100,
    capturedAt: null,
    cameraMake: null,
    cameraModel: null,
    createdAt: '2026-11-28T10:00:00Z',
    updatedAt: '2026-11-28T10:00:00Z',
    status: 'PENDING_REVIEW',
    aiStatus,
    aiErrorCode: aiStatus === 'FAILED' ? 'AI_TIMEOUT' : null,
    aiAnalyzedAt: aiStatus === 'COMPLETED' ? '2026-11-28T10:00:00Z' : null,
    color: 'beige',
    productType: 'maglia',
    background: 'neutro',
    description: 'Maglia beige.',
    tags: ['beige', 'maglia'],
    thumbnailUrl: 'http://localhost:3000/image',
    previewUrl: 'http://localhost:3000/preview',
  };
}
describe('AI, upload e CSV (HTTP simulato dichiarato)', () => {
  let http: HttpTestingController;
  let ai: AnalysisService;
  const user = signal<{ id: string } | null>({ id: 'user' });
  beforeEach(() => {
    user.set({ id: 'user' });
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: '/api' },
        { provide: MAX_UPLOAD_BYTES, useValue: 5 },
        {
          provide: AuthService,
          useValue: { user, getToken: () => (user() ? 'token' : null), expire: vi.fn() },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    ai = TestBed.inject(AnalysisService);
    TestBed.tick();
  });
  afterEach(() => {
    http.verify();
    vi.useRealTimers();
  });
  it('limita a due analisi, elimina duplicati e aggiorna tag senza cambiare revisione', () => {
    ai.enqueue('a');
    ai.enqueue('a');
    ai.enqueue('b');
    ai.enqueue('c');
    const first = http.match((req) => req.url.endsWith('/analyze'));
    expect(first).toHaveLength(2);
    expect(first[0]!.request.body).toEqual({});
    // POST con il cookie di sessione: token CSRF in memoria, nessun JWT nel codice
    expect(first[0]!.request.headers.get('X-CSRF-Token')).toBe('token');
    expect(first[0]!.request.headers.has('Authorization')).toBe(false);
    first[0]!.flush(asset('a'));
    const third = http.expectOne('/api/assets/c/analyze');
    first[1]!.flush(asset('b'));
    third.flush(asset('c'));
    const view = ai.view({ ...asset('a', 'PENDING'), status: 'APPROVED' });
    expect(view.tags).toEqual(['beige', 'maglia']);
    expect(view.description).toBe('Maglia beige.');
    expect(view.status).toBe('APPROVED');
  });
  it('201 avvia analisi automatica; file oltre il limite non genera richieste', () => {
    const queue = TestBed.inject(UploadService);
    TestBed.tick();
    queue.add([new File(['123456'], 'too-big.png'), new File(['12345'], 'valid.png')]);
    expect(queue.items()[0]!.state).toBe('error');
    http
      .expectOne('/api/assets')
      .flush(asset('uploaded', 'PENDING'), { status: 201, statusText: 'Created' });
    expect(queue.items()[1]!.state).toBe('done');
    http.expectOne('/api/assets/uploaded/analyze').flush(asset('uploaded'));
  });
  it('errore AI non diventa errore upload; rilegge lo stato e permette retry', () => {
    const queue = TestBed.inject(UploadService);
    TestBed.tick();
    queue.add([new File(['x'], 'a.png')]);
    http
      .expectOne('/api/assets')
      .flush(asset('a', 'PENDING'), { status: 201, statusText: 'Created' });
    http
      .expectOne('/api/assets/a/analyze')
      .flush({ code: 'AI_TIMEOUT' }, { status: 504, statusText: 'Timeout' });
    http.expectOne('/api/assets/a').flush(asset('a', 'FAILED'));
    expect(queue.items()[0]!.state).toBe('done');
    expect(ai.view(asset('a', 'PENDING')).aiStatus).toBe('FAILED');
    ai.enqueue('a');
    http.expectOne('/api/assets/a/analyze').flush(asset('a'));
    expect(ai.tasks()['a']!.phase).toBe('done');
  });
  it('AI_UNAVAILABLE sospende le nuove analisi per la sessione', () => {
    ai.enqueue('a');
    ai.enqueue('b');
    ai.enqueue('c');
    const requests = http.match((req) => req.url.endsWith('/analyze'));
    requests[0]!.flush({ code: 'AI_UNAVAILABLE' }, { status: 503, statusText: 'Unavailable' });
    http.expectOne('/api/assets/a').flush(asset('a', 'FAILED'));
    requests[1]!.flush(asset('b'));
    ai.enqueue('d');
    http.expectNone('/api/assets/c/analyze');
    http.expectNone('/api/assets/d/analyze');
    expect(ai.unavailable()).toBe(true);
  });
  it('409 rilegge i dati senza force e senza dichiarare un fallimento persistito', () => {
    ai.enqueue('a');
    http
      .expectOne('/api/assets/a/analyze')
      .flush({ code: 'AI_ANALYSIS_IN_PROGRESS' }, { status: 409, statusText: 'Conflict' });
    http.expectOne('/api/assets/a').flush(asset('a', 'PROCESSING'));
    expect(ai.view(asset('a', 'PENDING')).aiStatus).toBe('PROCESSING');
    expect(ai.tasks()['a']!.message).toContain('già in corso');
  });
  it('attende almeno 120 secondi e cancella lavoro pendente al logout', () => {
    vi.useFakeTimers();
    ai.enqueue('a');
    const request = http.expectOne('/api/assets/a/analyze');
    vi.advanceTimersByTime(119999);
    expect(request.cancelled).toBe(false);
    user.set(null);
    TestBed.tick();
    expect(request.cancelled).toBe(true);
    expect(ai.tasks()).toEqual({});
  });
  it('un dettaglio più recente prevale sui risultati locali di una richiesta precedente', () => {
    ai.enqueue('a');
    http.expectOne('/api/assets/a/analyze').flush(asset('a'));
    const newer = {
      ...asset('a'),
      updatedAt: '2026-11-28T11:00:00Z',
      description: 'Descrizione aggiornata.',
      tags: ['aggiornato'],
    };
    expect(ai.view(newer).description).toBe('Descrizione aggiornata.');
    expect(ai.view(newer).tags).toEqual(['aggiornato']);
  });
  it('una rilettura tardiva dopo errore non sovrascrive un retry in corso', () => {
    ai.enqueue('a');
    http
      .expectOne('/api/assets/a/analyze')
      .flush({ code: 'AI_TIMEOUT' }, { status: 504, statusText: 'Timeout' });
    const old = http.expectOne('/api/assets/a');
    ai.enqueue('a');
    const retry = http.expectOne('/api/assets/a/analyze');
    old.flush(asset('a', 'FAILED'));
    expect(ai.tasks()['a']!.phase).toBe('processing');
    retry.flush(asset('a'));
    expect(ai.tasks()['a']!.phase).toBe('done');
  });
  it('AI_SUSPENDED attende Retry-After, conserva la foto e lascia proseguire gli upload', () => {
    vi.useFakeTimers();
    ai.enqueue('a');
    http
      .expectOne('/api/assets/a/analyze')
      .flush(
        { code: 'AI_SUSPENDED' },
        { status: 503, statusText: 'Suspended', headers: { 'Retry-After': '5' } },
      );
    expect(ai.tasks()['a']!.phase).toBe('paused');
    expect(ai.view(asset('a', 'PENDING')).aiStatus).toBe('PENDING');
    const uploads = TestBed.inject(UploadService);
    TestBed.tick();
    uploads.add([new File(['x'], 'b.png')]);
    http
      .expectOne('/api/assets')
      .flush(asset('b', 'PENDING'), { status: 201, statusText: 'Created' });
    expect(uploads.items()[0]!.state).toBe('done');
    vi.advanceTimersByTime(4999);
    http.expectNone((req) => req.url.endsWith('/analyze'));
    vi.advanceTimersByTime(1);
    const resumed = http.match((req) => req.url.endsWith('/analyze'));
    expect(resumed.length).toBe(2);
    resumed[0]!.flush(asset('a'));
    resumed[1]!.flush(asset('b'));
  });
  it('AI_RATE_LIMITED prolunga la pausa e logout annulla ogni ripresa', () => {
    vi.useFakeTimers();
    ai.enqueue('a');
    ai.enqueue('b');
    const requests = http.match((req) => req.url.endsWith('/analyze'));
    requests[0]!.flush(
      { code: 'AI_RATE_LIMITED' },
      { status: 503, statusText: 'Limited', headers: { 'Retry-After': '2' } },
    );
    vi.advanceTimersByTime(1000);
    requests[1]!.flush(
      { code: 'AI_SUSPENDED' },
      { status: 503, statusText: 'Suspended', headers: { 'Retry-After': '5' } },
    );
    vi.advanceTimersByTime(4000);
    http.expectNone((req) => req.url.endsWith('/analyze'));
    user.set(null);
    TestBed.tick();
    vi.advanceTimersByTime(10000);
    http.expectNone((req) => req.url.endsWith('/analyze'));
    expect(ai.pausedUntil()).toBeNull();
  });
  it('CSV autenticato include solo filtri; nessuna paginazione e filename sicuro', () => {
    TestBed.inject(AssetService)
      .exportCsv({ q: 'maglia', status: 'APPROVED', tag: 'beige' })
      .subscribe();
    const request = http.expectOne((req) => req.url === '/api/assets/export.csv');
    expect(request.request.responseType).toBe('blob');
    // GET: autenticato dal cookie HttpOnly, senza header aggiunti
    expect(request.request.headers.has('Authorization')).toBe(false);
    expect(request.request.headers.has('X-CSRF-Token')).toBe(false);
    expect(request.request.params.keys()).toEqual(['q', 'status', 'tag']);
    request.flush(new Blob(['csv']));
    expect(csvFilename('attachment; filename="icon-export-2026-11-28.csv"')).toBe(
      'icon-export-2026-11-28.csv',
    );
    expect(csvFilename('attachment; filename="../../unsafe.csv"')).toBe('icon-export.csv');
  });
});
