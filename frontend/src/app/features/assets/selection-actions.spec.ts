import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { SelectionActions } from './selection-actions';
import { GalleryContext } from './gallery-context';
import { AnalysisService } from './analysis.service';
import { UploadService } from './upload.service';
import { AuthService } from '../../core/auth/auth.service';
import { API_BASE_URL } from '../../core/api/api.config';
import { vi } from 'vitest';

describe('Azioni selezionate (HTTP simulato)', () => {
  let http: HttpTestingController;
  const forget = vi.fn(),
    removeAsset = vi.fn();
  beforeEach(() => {
    forget.mockClear();
    removeAsset.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: '/api' },
        { provide: AuthService, useValue: { user: signal({ id: 'qa' }) } },
        { provide: AnalysisService, useValue: { forget } },
        { provide: UploadService, useValue: { removeAsset } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());
  function setup() {
    const fixture = TestBed.createComponent(SelectionActions);
    fixture.componentRef.setInput('filters', { q: 'shoot', status: 'APPROVED' });
    fixture.detectChanges();
    return { fixture, actions: fixture.componentInstance, context: TestBed.inject(GalleryContext) };
  }
  function page(n: number, ids: string[], total = 101) {
    const request = http.expectOne(`/api/assets?q=shoot&status=APPROVED&page=${n}&limit=100`);
    request.flush({ items: ids.map((id) => ({ id })), total, page: n, limit: 100 });
  }
  it('legge tutte le pagine filtrate e unisce solo ID restituiti, senza selezioni implicite successive', () => {
    const { actions, context } = setup();
    context.selected.set(new Set(['outside']));
    actions.selectAll();
    page(1, ['a', 'b']);
    expect([...context.selected()]).toEqual(['outside']);
    page(2, ['c']);
    expect([...context.selected()]).toEqual(['outside', 'a', 'b', 'c']);
    expect(actions.selecting()).toBe(false);
    context.ids.set(['new']);
    expect(context.selected().has('new')).toBe(false);
  });
  it('non applica una selezione parziale se una pagina fallisce', () => {
    const { actions, context } = setup();
    context.selected.set(new Set(['old']));
    actions.selectAll();
    page(1, ['a']);
    http
      .expectOne((r) => r.params.get('page') === '2')
      .flush({}, { status: 500, statusText: 'Failure' });
    expect([...context.selected()]).toEqual(['old']);
    expect(actions.message()).toContain('Selezione non aggiornata');
  });
  it('non tronca tutti i risultati al limite CSV di 1000', () => {
    const { actions, context } = setup();
    actions.selectAll();
    for (let n = 1; n <= 11; n++)
      page(
        n,
        Array.from({ length: n === 11 ? 1 : 100 }, (_, i) => `${n}-${i}`),
        1001,
      );
    expect(context.selected().size).toBe(1001);
  });
  it('annullare il dialogo non invia DELETE; la conferma mostra il conteggio esatto', () => {
    const { fixture, actions, context } = setup();
    const dialog = actions.dialog().nativeElement;
    dialog.showModal = vi.fn();
    dialog.close = vi.fn();
    context.selected.set(new Set(['a', 'b']));
    actions.openDelete();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('h2').textContent).toContain('2 fotografie');
    actions.close();
    http.expectNone((r) => r.method === 'DELETE');
    expect(dialog.close).toHaveBeenCalled();
  });
  it('limita DELETE a 2, conserva 409/errori e nuove selezioni, aggiorna il contesto una sola volta', () => {
    const { actions, context } = setup();
    actions.dialog().nativeElement.showModal = vi.fn();
    context.selected.set(new Set(['a', 'b', 'c', 'd']));
    actions.openDelete();
    context.selected.update((ids) => new Set([...ids, 'unconfirmed']));
    const invalidate = vi.spyOn(context, 'invalidate');
    actions.deleteSelected();
    actions.deleteSelected();
    const a = http.expectOne('/api/assets/a'),
      b = http.expectOne('/api/assets/b');
    http.expectNone('/api/assets/c');
    a.flush(null, { status: 204, statusText: 'No Content' });
    const c = http.expectOne('/api/assets/c');
    http.expectNone('/api/assets/d');
    b.flush({ code: 'AI_ANALYSIS_IN_PROGRESS' }, { status: 409, statusText: 'Conflict' });
    const d = http.expectOne('/api/assets/d');
    c.flush({}, { status: 500, statusText: 'Failure' });
    d.flush(null, { status: 204, statusText: 'No Content' });
    expect([...context.selected()]).toEqual(['b', 'c', 'unconfirmed']);
    expect(actions.succeeded()).toBe(2);
    expect(actions.failures().length).toBe(2);
    expect(actions.failures()[0]?.message).toContain('Analisi AI in corso');
    expect(forget.mock.calls).toEqual([['a'], ['d']]);
    expect(removeAsset.mock.calls).toEqual([['a'], ['d']]);
    expect(invalidate).toHaveBeenCalledTimes(1);
    http.expectNone('/api/assets/unconfirmed');
  });
  it('Esporta selezionate delega al dialogo CSV esistente; Deseleziona tutto svuota gli ID', () => {
    const { fixture, actions, context } = setup();
    context.selected.set(new Set(['a']));
    fixture.detectChanges();
    const exportSpy = vi.fn();
    actions.exportSelected.subscribe(exportSpy);
    const buttons = Array.from(
      fixture.nativeElement.querySelectorAll('button'),
    ) as HTMLButtonElement[];
    buttons.find((b) => b.textContent?.includes('Esporta selezionate'))!.click();
    expect(exportSpy).toHaveBeenCalledOnce();
    buttons.find((b) => b.textContent?.includes('Deseleziona tutto'))!.click();
    expect(context.selected().size).toBe(0);
    http.expectNone((r) => r.method === 'DELETE');
  });
});
