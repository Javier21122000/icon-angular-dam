import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { vi } from 'vitest';
import { PhotoViewer } from './photo-viewer';
import { originalFilename } from './original-file';
import { authInterceptor } from '../../core/auth/auth.interceptor';
import { AuthService } from '../../core/auth/auth.service';
import { API_BASE_URL } from '../../core/api/api.config';
describe('Originali viewer (HTTP simulato)', () => {
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: '/api' },
        { provide: AuthService, useValue: { getToken: () => 'test-jwt', expire: vi.fn() } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    Object.defineProperty(URL, 'createObjectURL', {
      value: vi.fn(() => 'blob:test'),
      configurable: true,
    });
    Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true });
  });
  afterEach(() => {
    http.verify({ ignoreCancelled: true });
    vi.restoreAllMocks();
  });
  function setup() {
    const fixture = TestBed.createComponent(PhotoViewer);
    fixture.componentRef.setInput('photoId', 'photo');
    fixture.componentRef.setInput('url', 'https://localhost/preview');
    fixture.detectChanges();
    return { fixture, viewer: fixture.componentInstance };
  }
  it('non scarica di default; usa GET blob JWT solo su richiesta, e revoca tornando alla preview', () => {
    const { viewer } = setup();
    http.expectNone('/api/assets/photo/original');
    viewer.choose('original');
    expect(viewer.loading()).toBe(true);
    const req = http.expectOne('/api/assets/photo/original');
    expect(req.request.responseType).toBe('blob');
    // GET autenticato dal cookie HttpOnly: nessun token nel codice
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush(new Blob(['original'], { type: 'image/jpeg' }), {
      headers: {
        'Content-Disposition': 'attachment; filename="cafe.jpg"; filename*=UTF-8\'\'caf%C3%A9.jpg',
      },
    });
    expect(viewer.loading()).toBe(false);
    expect(viewer.source()).toBe('blob:test');
    viewer.choose('preview');
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test');
    expect(viewer.source()).toBe('https://localhost/preview');
  });
  it('cancella richieste su cambio foto e chiusura, senza mostrare errori di rete fittizi', () => {
    const { viewer, fixture } = setup();
    viewer.choose('original');
    const first = http.expectOne('/api/assets/photo/original');
    fixture.componentRef.setInput('photoId', 'next');
    fixture.detectChanges();
    expect(first.cancelled).toBe(true);
    expect(viewer.mode()).toBe('preview');
    expect(viewer.error()).toBe('');
    viewer.choose('original');
    const second = http.expectOne('/api/assets/next/original');
    viewer.dialog().nativeElement.close = vi.fn();
    viewer.close();
    expect(second.cancelled).toBe(true);
    expect(viewer.loading()).toBe(false);
  });
  it('revoca il blob al cambio foto e alla distruzione; gestisce 404 con retry', () => {
    const { viewer, fixture } = setup();
    viewer.choose('original');
    http.expectOne('/api/assets/photo/original').flush(new Blob(['x'], { type: 'image/png' }));
    fixture.componentRef.setInput('photoId', 'next');
    fixture.detectChanges();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test');
    viewer.choose('original');
    http
      .expectOne('/api/assets/next/original')
      .flush(new Blob(['{}'], { type: 'application/json' }), {
        status: 404,
        statusText: 'Not Found',
      });
    expect(viewer.error()).not.toBe('');
    expect(viewer.loading()).toBe(false);
    viewer.choose('original');
    http.expectOne('/api/assets/next/original').flush(new Blob(['x'], { type: 'image/png' }));
    fixture.destroy();
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2);
  });
  it('Scarica originale rispetta filename UTF-8 e non cambia la preview', () => {
    vi.useFakeTimers();
    try {
      const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
        this: HTMLAnchorElement,
      ) {
        expect(this.download).toBe('café.jpg');
      });
      const { viewer } = setup();
      viewer.loadOriginal(true);
      http.expectOne('/api/assets/photo/original').flush(new Blob(['x'], { type: 'image/jpeg' }), {
        headers: {
          'Content-Disposition':
            'attachment; filename="cafe.jpg"; filename*=UTF-8\'\'caf%C3%A9.jpg',
        },
      });
      expect(click).toHaveBeenCalledOnce();
      expect(viewer.mode()).toBe('preview');
      vi.advanceTimersByTime(1000);
      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test');
    } finally {
      vi.useRealTimers();
    }
  });
  it('Adatta e 1:1 mostrano percentuali rispetto ai pixel nativi', () => {
    const { viewer } = setup();
    const stage = viewer.stage().nativeElement,
      img = stage.querySelector('img')!;
    Object.defineProperties(stage, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
    Object.defineProperties(img, { naturalWidth: { value: 4000 }, naturalHeight: { value: 3000 } });
    viewer.measure();
    viewer.choose('preview');
    expect(viewer.percent()).toBe(20);
    viewer.native();
    expect(viewer.percent()).toBe(100);
    expect(viewer.zoom()).toBe(5);
    viewer.reset();
    expect(viewer.percent()).toBe(20);
  });
  it('nomi UTF-8 prioritari, ASCII di fallback e nessun percorso nel download', () => {
    expect(
      originalFilename(
        'attachment; filename="fallback.jpg"; filename*=UTF-8\'\'bad%ZZ',
        'image/jpeg',
      ),
    ).toBe('fallback.jpg');
    expect(originalFilename('attachment; filename="../bad.png"', 'image/png')).toBe(
      'originale.png',
    );
  });
});
