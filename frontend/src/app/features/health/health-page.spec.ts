import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../../core/api/api.config';
import { HealthPage } from './health-page';

describe('HealthPage (HTTP simulato, non prova di integrazione live)', () => {
  beforeEach(() =>
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: '/test-api' },
      ],
    }),
  );
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('richiede health dalla base configurata e mostra il risultato', () => {
    const fixture = TestBed.createComponent(HealthPage);
    fixture.detectChanges();
    expect(fixture.componentInstance.state()).toBe('loading');
    const request = TestBed.inject(HttpTestingController).expectOne('/test-api/health');
    expect(request.request.method).toBe('GET');
    request.flush({ status: 'ok', database: 'up', timestamp: '2026-11-27T18:00:00Z' });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Backend raggiungibile');
  });

  it('mostra errore e consente un nuovo tentativo', () => {
    const fixture = TestBed.createComponent(HealthPage);
    fixture.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    http.expectOne('/test-api/health').flush({}, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Verifica non riuscita');
    fixture.nativeElement.querySelector('button').click();
    expect(fixture.componentInstance.state()).toBe('loading');
    http.expectOne('/test-api/health').flush({ status: 'ok', database: 'up', timestamp: '' });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Backend raggiungibile');
  });
});
