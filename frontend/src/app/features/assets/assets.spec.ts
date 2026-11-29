import { TestBed } from '@angular/core/testing';
import { provideHttpClient, HttpEventType } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { AuthService } from '../../core/auth/auth.service';
import { provideRouter } from '@angular/router';
import { API_BASE_URL } from '../../core/api/api.config';
import { AssetService } from './asset.service';
import { AnalysisService } from './analysis.service';
import { UploadService } from './upload.service';
import { UploadPanel } from './upload-panel';

describe('Asset API e coda (HTTP esplicitamente simulato)', () => {
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: AnalysisService,
          useValue: {
            enqueue: vi.fn(),
            unavailable: signal(false),
            pausedUntil: signal(null),
            tasks: signal({}),
          },
        },
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: '/api' },
        {
          provide: AuthService,
          useValue: { user: signal({ id: 'user' }), getToken: () => 'token' },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    http.verify();
    vi.useRealTimers();
  });
  it('isola un errore, limita la concorrenza e distingue 100% dalla risposta', () => {
    const queue = TestBed.inject(UploadService);
    TestBed.tick();
    queue.add(
      ['a.png', 'b.png', 'c.png'].map((name) => new File(['image'], name, { type: 'image/png' })),
    );
    const requests = http.match('/api/assets');
    expect(requests.length).toBe(2);
    expect(requests[0]!.request.body.get('file').name).toBe('a.png');
    requests[0]!.event({ type: HttpEventType.UploadProgress, loaded: 5, total: 5 });
    expect(queue.items()[0]!.state).toBe('processing');
    expect(queue.completed()).toBe(0);
    requests[0]!.flush({}, { status: 422, statusText: 'Invalid image' });
    const third = http.expectOne('/api/assets');
    requests[1]!.flush({ id: 'b' }, { status: 201, statusText: 'Created' });
    third.flush({ id: 'c' }, { status: 201, statusText: 'Created' });
    expect(queue.items().map((i) => i.state)).toEqual(['error', 'done', 'done']);
    expect(queue.completed()).toBe(2);
  });
  it('riepilogo trasferimento ponderato sui byte, senza inventare il progresso ignoto', () => {
    const queue = TestBed.inject(UploadService);
    TestBed.tick();
    const panel = TestBed.createComponent(UploadPanel).componentInstance;
    queue.add([new File(['x'.repeat(10)], 'small.png'), new File(['x'.repeat(30)], 'large.png')]);
    const requests = http.match('/api/assets');
    expect(panel.overallProgress()).toBeNull();
    requests[1]!.event({ type: HttpEventType.UploadProgress, loaded: 0, total: 30 });
    requests[0]!.event({ type: HttpEventType.UploadProgress, loaded: 5, total: 10 });
    expect(panel.overallProgress()).toBe(13);
    requests[1]!.event({ type: HttpEventType.UploadProgress, loaded: 5 });
    expect(panel.overallProgress()).toBeNull();
    requests[0]!.event({ type: HttpEventType.UploadProgress, loaded: 10, total: 10 });
    requests[1]!.event({ type: HttpEventType.UploadProgress, loaded: 30, total: 30 });
    expect(panel.overallProgress()).toBe(100);
    expect(queue.completed()).toBe(0);
    requests[0]!.flush({ id: 'small' }, { status: 201, statusText: 'Created' });
    requests[1]!.flush({ id: 'large' }, { status: 201, statusText: 'Created' });
    expect(queue.completed()).toBe(2);
  });
  it('rifiuta RAW senza interrompere i file accettati', () => {
    const queue = TestBed.inject(UploadService);
    TestBed.tick();
    queue.add([new File(['x'], 'a.cr2'), new File(['x'], 'b.jpg')]);
    http
      .expectOne((req) => req.url === '/api/assets' && req.body.get('file').name === 'a.cr2')
      .flush({ code: 'UNSUPPORTED_FORMAT' }, { status: 415, statusText: 'Unsupported' });
    expect(queue.items()[0]!.message).toContain('JPEG');
    http.expectOne('/api/assets').flush({ id: 'b' }, { status: 201, statusText: 'Created' });
  });
  it('429 sospende tutta la coda per Retry-After e riprova lo stesso file senza fallimento', () => {
    vi.useFakeTimers();
    const queue = TestBed.inject(UploadService);
    TestBed.tick();
    const files = ['a.png', 'b.png', 'c.png'].map((name) => new File(['image'], name));
    queue.add(files);
    const first = http.match('/api/assets');
    first[0]!.flush(
      { code: 'RATE_LIMITED' },
      { status: 429, statusText: 'Too Many Requests', headers: { 'Retry-After': '3' } },
    );
    expect(queue.items()[0]!.state).toBe('paused');
    const panel = TestBed.createComponent(UploadPanel);
    panel.detectChanges();
    expect(panel.nativeElement.textContent).toContain('ripartiranno automaticamente alle');
    expect(panel.nativeElement.textContent).toContain('In attesa di ripresa automatica');
    expect(queue.items().some((item) => item.state === 'error')).toBe(false);
    first[1]!.flush({ id: 'b' }, { status: 201, statusText: 'Created' });
    queue.add([new File(['image'], 'd.png')]);
    http.expectNone('/api/assets');
    vi.advanceTimersByTime(2999);
    http.expectNone('/api/assets');
    vi.advanceTimersByTime(1);
    const resumed = http.match('/api/assets');
    expect(resumed.length).toBe(2);
    expect(resumed[0]!.request.body.get('file')).toBe(files[0]);
    expect(resumed[1]!.request.body.get('file')).toBe(files[2]);
    resumed[0]!.flush({ id: 'a' }, { status: 201, statusText: 'Created' });
    const last = http.expectOne('/api/assets');
    resumed[1]!.flush({ id: 'c' }, { status: 201, statusText: 'Created' });
    last.flush({ id: 'd' }, { status: 201, statusText: 'Created' });
    expect(queue.pausedUntil()).toBeNull();
    expect(queue.completed()).toBe(4);
    expect(queue.items().every((item) => item.state === 'done')).toBe(true);
  });
  it('429 concorrenti estendono la pausa; logout cancella il timer di ripresa', () => {
    vi.useFakeTimers();
    const queue = TestBed.inject(UploadService);
    TestBed.tick();
    queue.add([new File(['x'], 'a.png'), new File(['x'], 'b.png')]);
    const requests = http.match('/api/assets');
    requests[0]!.flush(
      { code: 'RATE_LIMITED' },
      { status: 429, statusText: 'Limited', headers: { 'Retry-After': '2' } },
    );
    vi.advanceTimersByTime(1000);
    requests[1]!.flush(
      { code: 'RATE_LIMITED' },
      { status: 429, statusText: 'Limited', headers: { 'Retry-After': '5' } },
    );
    vi.advanceTimersByTime(4000);
    http.expectNone('/api/assets');
    (TestBed.inject(AuthService).user as unknown as ReturnType<typeof signal>).set(null);
    TestBed.tick();
    expect(queue.pausedUntil()).toBeNull();
    expect(queue.items()).toEqual([]);
    vi.advanceTimersByTime(10000);
    http.expectNone('/api/assets');
  });
  it('Retry-After mancante usa una pausa prudente di 60 secondi', () => {
    vi.useFakeTimers();
    const queue = TestBed.inject(UploadService);
    TestBed.tick();
    queue.add([new File(['x'], 'a.png')]);
    http
      .expectOne('/api/assets')
      .flush({ code: 'RATE_LIMITED' }, { status: 429, statusText: 'Limited' });
    vi.advanceTimersByTime(59999);
    http.expectNone('/api/assets');
    vi.advanceTimersByTime(1);
    http.expectOne('/api/assets').flush({ id: 'a' }, { status: 201, statusText: 'Created' });
  });
  it('invia filtri e revisione nel formato documentato', () => {
    const api = TestBed.inject(AssetService);
    api.list({ page: '2', limit: '24', status: 'APPROVED', tag: 'beige' }).subscribe();
    const list = http.expectOne((req) => req.url === '/api/assets');
    expect(list.request.params.get('tag')).toBe('beige');
    list.flush({ items: [], total: 0, page: 2, limit: 24 });
    api.review('id', 'REJECTED').subscribe();
    const review = http.expectOne('/api/assets/id/status');
    expect(review.request.method).toBe('PATCH');
    expect(review.request.body).toEqual({ status: 'REJECTED' });
    review.flush({});
  });
});

import { formatCapturedAt } from './captured-at';
describe('EXIF senza conversioni', () => {
  it('mantiene ore inesistenti nel cambio DST e i secondi', () => {
    expect(formatCapturedAt('2025-03-30T02:30:00')).toBe('30/03/2025 02:30:00');
    expect(formatCapturedAt(null)).toBe('Non disponibile');
  });
});

import { AssetImage } from '../../shared/asset-image';
describe('Media firmati', () => {
  it('mantiene URL identico senza HttpClient e permette recupero esplicito', () => {
    const fixture = TestBed.createComponent(AssetImage);
    const url = 'http://localhost:3000/api/assets/id/thumbnail?exp=123&sig=test';
    fixture.componentRef.setInput('url', url);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('img').getAttribute('src')).toBe(url);
    fixture.nativeElement.querySelector('img').dispatchEvent(new Event('error'));
    fixture.detectChanges();
    const renew = vi.fn();
    fixture.componentInstance.renew.subscribe(renew);
    fixture.nativeElement.querySelector('button').click();
    fixture.detectChanges();
    expect(renew).toHaveBeenCalledOnce();
    expect(fixture.nativeElement.querySelector('img').getAttribute('src')).toBe(url);
  });
});
import { vi } from 'vitest';
