import { TestBed } from '@angular/core/testing';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { signal } from '@angular/core';
import { vi } from 'vitest';
import { AssetCard } from './asset-card';
import { Asset } from './asset.service';
import { AssetsPage } from './assets-page';
import { UploadService } from './upload.service';
import { AnalysisService } from './analysis.service';
import { AuthService } from '../../core/auth/auth.service';
import { GalleryContext } from './gallery-context';
import { ExportDialog, ExportMode } from './export-dialog';
import { API_BASE_URL } from '../../core/api/api.config';

const authUser = signal<unknown>({ id: 'qa' });
function providers() {
  return [
    provideHttpClient(),
    provideHttpClientTesting(),
    { provide: API_BASE_URL, useValue: '/api' },
    { provide: AuthService, useValue: { user: authUser, getToken: () => 'test' } },
    {
      provide: UploadService,
      useValue: { completed: signal(0), items: signal([]), maxBytes: 26214400 },
    },
    {
      provide: AnalysisService,
      useValue: { tasks: signal({}), pausedUntil: signal(null), view: (a: unknown) => a },
    },
  ];
}
describe('Ricerca automatica (HTTP simulato)', () => {
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [...providers(), provideRouter([{ path: 'assets', component: AssetsPage }])],
    });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    http.verify({ ignoreCancelled: true });
    vi.useRealTimers();
  });
  it('azioni contestuali assenti a zero selezioni; checkbox pagina sempre presente', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/assets', AssetsPage);
    http.expectOne((r) => r.url === '/api/assets').flush({ items: [], total: 0 });
    const context = TestBed.inject(GalleryContext);
    await harness.fixture.whenStable();
    expect(harness.routeNativeElement?.querySelector('app-selection-actions')).toBeNull();
    expect(harness.routeNativeElement?.querySelector('.page-selection')).not.toBeNull();
    context.toggle('a');
    await harness.fixture.whenStable();
    expect(harness.routeNativeElement?.querySelector('app-selection-actions')).not.toBeNull();
    context.clear();
    await harness.fixture.whenStable();
    expect(harness.routeNativeElement?.querySelector('app-selection-actions')).toBeNull();
  });
  it('solo la paginazione esplicita porta focus e viewport alla nuova griglia', async () => {
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/assets?page=1&limit=24', AssetsPage);
    const result = {
      items: [
        {
          id: 'a',
          displayName: 'a.jpg',
          originalName: 'a.jpg',
          tags: [],
          status: 'APPROVED',
          aiStatus: 'PENDING',
          thumbnailUrl: 'https://localhost/a',
        },
      ],
      total: 48,
    };
    http.expectOne((r) => r.url === '/api/assets').flush(result);
    await harness.fixture.whenStable();
    const frames: FrameRequestCallback[] = [];
    const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      frames.push(cb);
      return frames.length;
    });
    const scroll = vi.fn();
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      value: scroll,
      configurable: true,
    });
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    try {
      page.changePage(2);
      await harness.fixture.whenStable();
      const request = http.expectOne((r) => r.params.get('page') === '2');
      expect(scroll).not.toHaveBeenCalled();
      request.flush(result);
      harness.fixture.detectChanges();
      frames.splice(0).forEach((cb) => cb(0));
      expect(scroll).toHaveBeenCalledOnce();
      expect(focus).toHaveBeenCalledWith({ preventScroll: true });
      scroll.mockClear();
      page.q = 'typed';
      page.searchChanged();
      expect(scroll).not.toHaveBeenCalled();
    } finally {
      raf.mockRestore();
      focus.mockRestore();
    }
  });
  it('debounce 300 ms, annulla subito la richiesta superata e resetta la pagina', async () => {
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/assets?page=3&limit=24', AssetsPage);
    const initial = http.expectOne('/api/assets?page=3&limit=24');
    vi.useFakeTimers();
    page.q = 'qa';
    page.searchChanged();
    expect(initial.cancelled).toBe(true);
    await vi.advanceTimersByTimeAsync(200);
    page.q = 'qa-shirt';
    page.searchChanged();
    await vi.advanceTimersByTimeAsync(299);
    http.expectNone((r) => r.url === '/api/assets');
    await vi.advanceTimersByTimeAsync(1);
    const search = http.expectOne('/api/assets?page=1&limit=24&q=qa-shirt');
    expect(page.page).toBe(1);
    search.flush({ items: [], total: 0, page: 1, limit: 24 });
    expect(page.loading()).toBe(false);
  });
  it('stato e quantità sono immediati; Azzera rimuove q, tag e stato', async () => {
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/assets?page=2&q=qa&tag=beige', AssetsPage);
    http.expectOne((r) => r.url === '/api/assets').flush({ items: [], total: 0 });
    page.statusChanged('APPROVED');
    await harness.fixture.whenStable();
    const status = http.expectOne((r) => r.params.get('status') === 'APPROVED');
    expect(status.request.params.get('page')).toBe('1');
    status.flush({ items: [], total: 0 });
    page.limitChanged('36');
    await harness.fixture.whenStable();
    http.expectOne((r) => r.params.get('limit') === '36').flush({ items: [], total: 0 });
    page.reset();
    await harness.fixture.whenStable();
    const reset = http.expectOne('/api/assets?page=1&limit=36');
    expect(reset.request.params.has('q')).toBe(false);
    reset.flush({ items: [], total: 0 });
  });
});
describe('Selezioni esplicite', () => {
  beforeEach(() => {
    authUser.set({ id: 'qa' });
    TestBed.configureTestingModule({ providers: [...providers(), provideRouter([])] });
  });
  it('mantiene selezioni di pagine precedenti, non include nuovi risultati e cancella al logout', () => {
    const context = TestBed.inject(GalleryContext);
    TestBed.tick();
    context.togglePage(['a', 'b']);
    context.ids.set(['c', 'd']);
    expect([...context.selected()]).toEqual(['a', 'b']);
    context.toggle('c');
    context.togglePage(['c', 'd']);
    expect([...context.selected()]).toEqual(['a', 'b', 'c', 'd']);
    context.togglePage(['c', 'd']);
    expect([...context.selected()]).toEqual(['a', 'b']);
    authUser.set(null);
    TestBed.tick();
    expect(context.selected().size).toBe(0);
  });
  it('ripristina il checkbox nativo quando il limite impedisce una nuova selezione', () => {
    const context = TestBed.inject(GalleryContext);
    TestBed.tick();
    context.togglePage(Array.from({ length: 1000 }, (_, i) => String(i)));
    const fixture = TestBed.createComponent(AssetCard);
    fixture.componentRef.setInput('asset', {
      id: 'overflow',
      tags: [],
      originalName: 'test.jpg',
      displayName: 'test.jpg',
      thumbnailUrl: 'http://localhost/test.jpg',
      width: 1,
      height: 1,
      status: 'PENDING_REVIEW',
      aiStatus: 'PENDING',
      mimeType: 'image/jpeg',
      sizeBytes: 1,
      capturedAt: null,
      cameraMake: null,
      cameraModel: null,
      createdAt: '2026-11-29T00:00:00Z',
      updatedAt: '2026-11-29T00:00:00Z',
      aiErrorCode: null,
      aiAnalyzedAt: null,
      color: null,
      productType: null,
      background: null,
      description: null,
    } satisfies Asset);
    fixture.componentRef.setInput('queryParams', {});
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = true;
    fixture.componentInstance.toggle({ target: checkbox } as unknown as Event);
    expect(checkbox.checked).toBe(false);
    expect(context.selected().has('overflow')).toBe(false);
  });
  it('rispetta il massimo di 1000 ID senza selezioni implicite', () => {
    const context = TestBed.inject(GalleryContext);
    context.togglePage(Array.from({ length: 1001 }, (_, i) => String(i)));
    expect(context.selected().size).toBe(1000);
    expect(context.selectionMessage()).toContain('1.000');
    context.toggle('1000');
    expect(context.selected().has('1000')).toBe(false);
    context.clear();
    expect(context.selected().size).toBe(0);
  });
});
describe('Export REST 1.4 (HTTP simulato)', () => {
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: providers() });
    http = TestBed.inject(HttpTestingController);
    vi.useFakeTimers();
    vi.stubGlobal(
      'URL',
      Object.assign(class extends URL {}, {
        createObjectURL: vi.fn(() => 'blob:test'),
        revokeObjectURL: vi.fn(),
      }),
    );
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  });
  afterEach(() => {
    http.verify();
    vi.runAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  it.each<[ExportMode, Record<string, string>]>([
    ['all', {}],
    ['filtered', { q: 'qa', tag: 'cotone', status: 'APPROVED' }],
    ['latest', { latest: '50' }],
    ['APPROVED', { status: 'APPROVED' }],
    ['PENDING_REVIEW', { status: 'PENDING_REVIEW' }],
    ['REJECTED', { status: 'REJECTED' }],
  ])('%s usa GET con soli campi documentati', (mode, params) => {
    const fixture = TestBed.createComponent(ExportDialog);
    fixture.componentRef.setInput('filters', { q: 'qa', tag: 'cotone', status: 'APPROVED' });
    const dialog = fixture.componentInstance;
    dialog.mode = mode;
    dialog.submit();
    const request = http.expectOne((r) => r.url === '/api/assets/export.csv');
    expect(request.request.method).toBe('GET');
    expect(request.request.params.keys().sort()).toEqual(Object.keys(params).sort());
    for (const [key, value] of Object.entries(params))
      expect(request.request.params.get(key)).toBe(value);
    request.flush(new Blob(['csv']), { headers: { 'X-Export-Count': '2' } });
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalledOnce();
    expect(dialog.message()).toContain('2 fotografie');
  });
  it('selezione usa POST senza filtri o paginazione e comunica gli ID omessi', () => {
    const fixture = TestBed.createComponent(ExportDialog);
    fixture.componentRef.setInput('ids', ['a', 'b']);
    const dialog = fixture.componentInstance;
    dialog.mode = 'selected';
    dialog.submit();
    const request = http.expectOne('/api/assets/export.csv');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ ids: ['a', 'b'] });
    request.flush(new Blob(['csv']), { headers: { 'X-Export-Count': '1' } });
    expect(dialog.message()).toContain('omesse');
  });
  it('non invia selezione vuota, N decimale o fuori limite', () => {
    const fixture = TestBed.createComponent(ExportDialog);
    fixture.detectChanges();
    const dialog = fixture.componentInstance;
    dialog.mode = 'selected';
    dialog.submit();
    expect(dialog.error()).toContain('1.000');
    dialog.mode = 'latest';
    for (const n of [0, 10001, 1.5]) {
      dialog.latest = n;
      dialog.submit();
      expect(dialog.error()).toContain('intero');
    }
    http.expectNone('/api/assets/export.csv');
  });
});
