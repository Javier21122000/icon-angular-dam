import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { AuthService } from '../../core/auth/auth.service';
import { API_BASE_URL } from '../../core/api/api.config';
import { AssetDetailResponse } from './asset.service';
import { filesFromDrop } from './import-files';
import { AssetActions } from './asset-actions';
import { AppShell } from './app-shell';
import { AssetDetail } from './asset-detail';
import { GalleryContext } from './gallery-context';
import { AnalysisService } from './analysis.service';
import { UploadService } from './upload.service';
import { UploadPanel } from './upload-panel';
const asset = (id: string): AssetDetailResponse => ({
  id,
  displayName: id + '.jpg',
  originalName: id + '.jpg',
  mimeType: 'image/jpeg',
  sizeBytes: 10,
  width: 100,
  height: 100,
  capturedAt: null,
  cameraMake: null,
  cameraModel: null,
  createdAt: '2026-11-29T10:00:00Z',
  updatedAt: '2026-11-29T10:00:00Z',
  aiStatus: 'PENDING',
  aiErrorCode: null,
  aiAnalyzedAt: null,
  color: null,
  productType: null,
  background: null,
  description: null,
  status: 'PENDING_REVIEW',
  tags: [],
  thumbnailUrl: 'http://localhost/thumb',
  previewUrl: 'http://localhost/preview',
});
const ai = {
  tasks: signal({}),
  pausedUntil: signal(null),
  unavailable: signal(false),
  view: (a: unknown) => a,
  forget: vi.fn(),
  enqueue: vi.fn(),
};
const queue = {
  items: signal<unknown[]>([]),
  completed: signal(0),
  maxBytes: 26214400,
  removeAsset: vi.fn(),
  pausedUntil: signal(null),
  analysis: ai,
};
const providers = () => [
  provideHttpClient(),
  provideHttpClientTesting(),
  { provide: API_BASE_URL, useValue: '/api' },
  { provide: AuthService, useValue: { user: signal({ id: 'qa' }), getToken: () => 'test' } },
  { provide: AnalysisService, useValue: ai },
  { provide: UploadService, useValue: queue },
];
@Component({ standalone: true, template: 'Libreria' })
class Library {}
function fileEntry(name: string): FileSystemEntry {
  return {
    name,
    isFile: true,
    isDirectory: false,
    file: (ok: (file: File) => void) => ok(new File(['data'], name)),
  } as unknown as FileSystemEntry;
}
function dirEntry(name: string, batches: FileSystemEntry[][]): FileSystemEntry {
  return {
    name,
    isFile: false,
    isDirectory: true,
    createReader: () => {
      let n = 0;
      return { readEntries: (ok: (entries: FileSystemEntry[]) => void) => ok(batches[n++] ?? []) };
    },
  } as unknown as FileSystemEntry;
}
function transfer(entries: FileSystemEntry[]): DataTransfer {
  return {
    items: entries.map((entry) => ({
      kind: 'file',
      webkitGetAsEntry: () => entry,
      getAsFile: () => null,
    })),
    files: [],
  } as unknown as DataTransfer;
}
describe('Importazione cartelle (API filesystem simulata)', () => {
  it('legge tutti i batch oltre 100 elementi, sottocartelle e cartelle vuote, senza caricare directory', async () => {
    const root = dirEntry('shooting', [
      Array.from({ length: 100 }, (_, i) => fileEntry(i + '.jpg')),
      [dirEntry('dettagli', [[fileEntry('zoom.png')], []]), dirEntry('vuota', [[]])],
      [],
    ]);
    const result = await filesFromDrop(transfer([root]));
    expect(result.files.length).toBe(101);
    expect(result.paths.get(result.files.at(-1)!)).toBe('shooting/dettagli/zoom.png');
    expect(result.errors).toEqual([]);
  });
  it('isola un errore locale di lettura e continua con gli altri file', async () => {
    const broken = {
      name: 'negata',
      isDirectory: true,
      isFile: false,
      createReader: () => ({
        readEntries: (_ok: unknown, error: (e: DOMException) => void) =>
          error(new DOMException('Denied')),
      }),
    } as unknown as FileSystemEntry;
    const result = await filesFromDrop(transfer([broken, fileEntry('ok.jpg')]));
    expect(result.files.map((f) => f.name)).toEqual(['ok.jpg']);
    expect(result.errors[0]).toContain('permessi');
    expect(result.errors[0]).not.toContain('connessione');
  });
  it('fallback preserva file e percorso della selezione cartella', async () => {
    const file = new File(['x'], 'photo.jpg');
    Object.defineProperty(file, 'webkitRelativePath', { value: 'root/sub/photo.jpg' });
    const result = await filesFromDrop({ items: [], files: [file] } as unknown as DataTransfer);
    expect(result.paths.get(file)).toBe('root/sub/photo.jpg');
  });
});
describe('Gestione foto REST 1.5 (HTTP simulato)', () => {
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...providers(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());
  function actions() {
    const f = TestBed.createComponent(AssetActions);
    f.componentRef.setInput('asset', asset('photo'));
    f.detectChanges();
    const dialog = f.nativeElement.querySelector('dialog') as HTMLDialogElement;
    dialog.showModal = vi.fn(() => (dialog.open = true));
    dialog.close = vi.fn(() => (dialog.open = false));
    return f;
  }
  it('aprire e annullare la conferma non elimina niente', () => {
    const f = actions();
    f.componentInstance.open('delete');
    f.detectChanges();
    expect(f.nativeElement.textContent).toContain('Non potrai annullare');
    f.componentInstance.close();
    http.expectNone('/api/assets/photo');
  });
  it('PATCH name invia solo name e conserva il nome originale nella risposta', () => {
    const f = actions(),
      renamed = vi.fn();
    f.componentInstance.renamed.subscribe(renamed);
    f.componentInstance.name = 'Nuova maglia';
    f.componentInstance.submit();
    const req = http.expectOne('/api/assets/photo/name');
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ name: 'Nuova maglia' });
    req.flush({ ...asset('photo'), displayName: 'Nuova maglia.jpg' });
    expect(renamed.mock.calls[0]![0].originalName).toBe('photo.jpg');
  });
  it('nomi non validi restano nel dialogo senza richieste', () => {
    const f = actions();
    for (const name of ['', '../foto', 'sub/foto.jpg', 'a'.repeat(256)]) {
      f.componentInstance.name = name;
      f.componentInstance.submit();
      expect(f.componentInstance.error()).not.toBe('');
    }
    http.expectNone('/api/assets/photo/name');
  });
  it('409 non emette eliminazione; 204 elimina una sola volta', () => {
    const f = actions(),
      deleted = vi.fn();
    f.componentInstance.deleted.subscribe(deleted);
    f.componentInstance.mode.set('delete');
    f.componentInstance.submit();
    const req = http.expectOne('/api/assets/photo');
    expect(req.request.method).toBe('DELETE');
    req.flush({ code: 'AI_ANALYSIS_IN_PROGRESS' }, { status: 409, statusText: 'Conflict' });
    expect(deleted).not.toHaveBeenCalled();
    expect(f.componentInstance.error()).toContain('non è stata eliminata');
    f.componentInstance.submit();
    http.expectOne('/api/assets/photo').flush(null, { status: 204, statusText: 'No Content' });
    expect(deleted).toHaveBeenCalledOnce();
  });
  it('il controllo profilo si chiude cliccando fuori, senza lasciare bloccate le scorciatoie', () => {
    const fixture = TestBed.createComponent(AppShell);
    fixture.detectChanges();
    const menu = fixture.nativeElement.querySelector('.profile') as HTMLDetailsElement;
    menu.open = true;
    fixture.componentInstance.closeProfileOutside({ target: document.body } as unknown as Event);
    expect(menu.open).toBe(false);
  });
  it('un lotto con errori non viene dichiarato riuscito e permette filtro problematici', () => {
    queue.items.set([
      { id: 1, file: new File(['x'], 'good.jpg'), state: 'done', progress: 100, message: '' },
      {
        id: 2,
        file: new File(['bad'], 'bad.txt'),
        state: 'error',
        progress: null,
        message: 'Formato non supportato',
      },
    ]);
    const f = TestBed.createComponent(UploadPanel);
    f.detectChanges();
    expect(f.nativeElement.textContent).toContain('Lotto concluso con file rifiutati');
    expect(f.nativeElement.querySelectorAll('.file-transfer progress').length).toBe(2);
    f.componentInstance.problemsOnly.set(true);
    f.detectChanges();
    expect(f.nativeElement.querySelectorAll('.queue-row').length).toBe(1);
    expect(f.nativeElement.textContent).toContain('bad.txt');
    expect(f.nativeElement.textContent).toContain('Mostra tutti (2)');
    queue.items.set([]);
  });
});
describe('Revisione tra pagine (HTTP simulato)', () => {
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        ...providers(),
        provideRouter([
          { path: 'assets', component: Library },
          { path: 'assets/:id', component: AssetDetail },
        ]),
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    http.verify({ ignoreCancelled: true });
    vi.restoreAllMocks();
  });
  async function open() {
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    const harness = await RouterTestingHarness.create();
    const detail = await harness.navigateByUrl('/assets/a?page=1&limit=1&q=shoot', AssetDetail);
    http.expectOne('/api/assets/a').flush(asset('a'));
    http
      .expectOne('/api/assets?page=1&limit=1&q=shoot')
      .flush({ items: [asset('a')], total: 2, page: 1, limit: 1 });
    await harness.fixture.whenStable();
    return { harness, detail };
  }
  it('ArrowRight raggiunge la pagina seguente conservando q e quantità; ArrowLeft ritorna', async () => {
    const { harness, detail } = await open();
    expect(detail.positionLabel()).toBe('1 di 2');
    detail.navigate(1);
    http
      .expectOne('/api/assets?page=2&limit=1&q=shoot')
      .flush({ items: [asset('b')], total: 2, page: 2, limit: 1 });
    await harness.fixture.whenStable();
    http.expectOne('/api/assets/b').flush(asset('b'));
    await harness.fixture.whenStable();
    expect(detail.positionLabel()).toBe('2 di 2');
    expect(window.scrollTo).not.toHaveBeenCalled();
    detail.navigate(-1);
    http
      .expectOne('/api/assets?page=1&limit=1&q=shoot')
      .flush({ items: [asset('a')], total: 2, page: 1, limit: 1 });
    await harness.fixture.whenStable();
    http.expectOne('/api/assets/a').flush(asset('a'));
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toContain('q=shoot');
    expect(detail.positionLabel()).toBe('1 di 2');
  });
  it('toast di revisione auto-dismiss senza messaggi nel flusso del canvas', async () => {
    const { detail } = await open();
    vi.useFakeTimers();
    try {
      detail.notify('Stato aggiornato.');
      expect(detail.feedback()).toBe('Stato aggiornato.');
      await vi.advanceTimersByTimeAsync(4000);
      expect(detail.feedback()).toBe('');
    } finally {
      vi.useRealTimers();
    }
  });
  it('ignora scorciatoie in input, contenteditable e dialoghi aperti', async () => {
    const { detail } = await open();
    const nav = vi.spyOn(detail, 'navigate');
    for (const tag of ['input', 'textarea']) {
      const el = document.createElement(tag);
      document.body.append(el);
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      el.remove();
    }
    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', '');
    document.body.append(editable);
    editable.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    editable.remove();
    const dialog = document.createElement('dialog');
    dialog.open = true;
    document.body.append(dialog);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    dialog.remove();
    expect(nav).not.toHaveBeenCalled();
  });
  it('risposte di gestione di altre foto non sovrascrivono il dettaglio corrente', async () => {
    const { detail } = await open();
    detail.renamed({ ...asset('other'), displayName: 'Rinominata.jpg' });
    http
      .expectOne('/api/assets?page=1&limit=1&q=shoot')
      .flush({ items: [asset('a')], total: 2, page: 1, limit: 1 });
    expect(detail.asset()?.id).toBe('a');
    const context = TestBed.inject(GalleryContext);
    context.toggle('other');
    detail.deleted('other');
    http
      .expectOne('/api/assets?page=1&limit=1&q=shoot')
      .flush({ items: [asset('a')], total: 2, page: 1, limit: 1 });
    expect(context.selected().has('other')).toBe(false);
    expect(detail.asset()?.id).toBe('a');
  });
  it('rimuove gli ID selezionati eliminati e torna alla libreria se non esiste una successiva', async () => {
    const { harness, detail } = await open();
    const context = TestBed.inject(GalleryContext);
    context.toggle('a');
    detail.deleted();
    http
      .expectOne('/api/assets?page=1&limit=1&q=shoot')
      .flush({ items: [asset('b')], total: 1, page: 1, limit: 1 });
    await harness.fixture.whenStable();
    http.expectOne('/api/assets/b').flush(asset('b'));
    await harness.fixture.whenStable();
    expect(context.selected().has('a')).toBe(false);
    detail.deleted();
    http
      .expectOne('/api/assets?page=1&limit=1&q=shoot')
      .flush({ items: [], total: 0, page: 1, limit: 1 });
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/assets?page=1&limit=1&q=shoot');
  });
});
