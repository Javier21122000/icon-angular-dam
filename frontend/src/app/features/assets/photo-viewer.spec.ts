import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { PhotoViewer } from './photo-viewer';
import { vi } from 'vitest';
describe('Photo viewer', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideHttpClient()] }));
  it('limita zoom, resetta pan e zoom al cambio foto e ripristina focus alla chiusura', async () => {
    const fixture = TestBed.createComponent(PhotoViewer);
    fixture.detectChanges();
    const viewer = fixture.componentInstance;
    const opener = document.createElement('button');
    document.body.append(opener);
    opener.focus();
    viewer.dialog().nativeElement.showModal = vi.fn();
    viewer.dialog().nativeElement.close = vi.fn();
    viewer.open();
    viewer.scale(10);
    expect(viewer.zoom()).toBe(4);
    viewer.x.set(20);
    fixture.componentRef.setInput('photoId', 'next');
    fixture.detectChanges();
    expect(viewer.zoom()).toBe(1);
    expect(viewer.x()).toBe(0);
    viewer.scale(-10);
    expect(viewer.zoom()).toBe(1);
    viewer.close();
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });
  it('naviga con tastiera solo nelle direzioni disponibili, senza modificatori', () => {
    const fixture = TestBed.createComponent(PhotoViewer);
    fixture.componentRef.setInput('next', true);
    fixture.detectChanges();
    const viewer = fixture.componentInstance,
      nav = vi.fn();
    viewer.navigate.subscribe(nav);
    viewer.keys(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
    viewer.keys(new KeyboardEvent('keydown', { key: 'ArrowRight', ctrlKey: true }));
    expect(nav).not.toHaveBeenCalled();
    viewer.keys(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    expect(nav).toHaveBeenCalledWith(1);
  });
  it('pan vincolato ai bordi della preview ingrandita e fermato al rilascio', () => {
    const fixture = TestBed.createComponent(PhotoViewer);
    fixture.componentRef.setInput('url', 'https://localhost/preview');
    fixture.detectChanges();
    const viewer = fixture.componentInstance,
      stage = viewer.stage().nativeElement;
    const img = stage.querySelector('img')!;
    Object.defineProperties(stage, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
    Object.defineProperties(img, { naturalWidth: { value: 800 }, naturalHeight: { value: 600 } });
    stage.setPointerCapture = vi.fn();
    viewer.scale(1);
    viewer.start({
      button: 0,
      pointerId: 1,
      clientX: 0,
      clientY: 0,
      preventDefault: vi.fn(),
    } as unknown as PointerEvent);
    viewer.pan({ pointerId: 1, clientX: 900, clientY: -900 } as PointerEvent);
    expect(viewer.x()).toBe(400);
    expect(viewer.y()).toBe(-300);
    viewer.stop();
    viewer.pan({ pointerId: 1, clientX: 0, clientY: 0 } as PointerEvent);
    expect(viewer.x()).toBe(400);
  });
  it('zoom dopo pan conserva il punto al centro e limita le coordinate ai bordi', () => {
    const fixture = TestBed.createComponent(PhotoViewer);
    fixture.componentRef.setInput('url', 'https://localhost/preview');
    fixture.detectChanges();
    const viewer = fixture.componentInstance,
      stage = viewer.stage().nativeElement,
      img = stage.querySelector('img')!;
    Object.defineProperties(stage, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
    Object.defineProperties(img, { naturalWidth: { value: 1600 }, naturalHeight: { value: 1200 } });
    viewer.measure();
    viewer.scale(1);
    viewer.x.set(100);
    viewer.y.set(-60);
    viewer.scale(0.25);
    expect(viewer.x()).toBe(112.5);
    expect(viewer.y()).toBe(-67.5);
    viewer.scale(-0.25);
    expect(viewer.x()).toBe(100);
    expect(viewer.y()).toBe(-60);
    expect(viewer.zoomMode()).toBe('native');
    viewer.scale(0.25);
    expect(viewer.zoomMode()).toBe('custom');
    viewer.reset();
    expect(viewer.zoomMode()).toBe('fit');
    viewer.native();
    expect(viewer.zoomMode()).toBe('native');
    viewer.scale(-10);
    expect(viewer.x()).toBe(0);
    expect(viewer.y()).toBe(0);
  });
  it('frecce sui controlli zoom e sorgente navigano una sola volta e impediscono il default', () => {
    const fixture = TestBed.createComponent(PhotoViewer);
    fixture.componentRef.setInput('next', true);
    fixture.detectChanges();
    const viewer = fixture.componentInstance,
      nav = vi.fn();
    viewer.navigate.subscribe(nav);
    viewer.fit.set(0.5);
    fixture.detectChanges();
    const controls = fixture.nativeElement.querySelectorAll('button');
    for (const mode of ['preview', 'original'] as const) {
      viewer.mode.set(mode);
      for (const button of controls) {
        const event = new KeyboardEvent('keydown', {
          key: 'ArrowRight',
          bubbles: true,
          cancelable: true,
        });
        const stop = vi.spyOn(event, 'stopPropagation');
        button.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(true);
        expect(stop).toHaveBeenCalledOnce();
      }
    }
    expect(nav).toHaveBeenCalledTimes(controls.length * 2);
    viewer.keys(new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true }));
    const input = document.createElement('input');
    viewer.dialog().nativeElement.append(input);
    const event = new KeyboardEvent('keydown', {
      key: 'ArrowRight',
      bubbles: true,
      cancelable: true,
    });
    input.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(nav).toHaveBeenCalledTimes(controls.length * 2 + 1);
  });
  it('a viewer aperto le frecce funzionano anche con focus su body, una sola volta', () => {
    const fixture = TestBed.createComponent(PhotoViewer);
    fixture.componentRef.setInput('next', true);
    fixture.componentRef.setInput('previous', true);
    fixture.detectChanges();
    const viewer = fixture.componentInstance,
      dialog = viewer.dialog().nativeElement,
      nav = vi.fn(),
      page = vi.fn();
    viewer.navigate.subscribe(nav);
    window.addEventListener('keydown', page);
    const press = (key: string) => {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      document.body.dispatchEvent(event);
      return event;
    };
    expect(press('ArrowRight').defaultPrevented).toBe(false);
    expect(nav).not.toHaveBeenCalled();
    // Closed viewer: the event continues to the page (AssetDetail) untouched.
    expect(page).toHaveBeenCalledOnce();
    page.mockClear();
    dialog.setAttribute('open', '');
    for (let i = 0; i < 10; i++)
      expect(press(i % 2 ? 'ArrowLeft' : 'ArrowRight').defaultPrevented).toBe(true);
    expect(nav).toHaveBeenCalledTimes(10);
    expect(nav.mock.calls.map(([direction]) => direction)).toEqual([
      1, -1, 1, -1, 1, -1, 1, -1, 1, -1,
    ]);
    expect(page).not.toHaveBeenCalled();
    window.removeEventListener('keydown', page);
    dialog.removeAttribute('open');
  });
  it('se il controllo focalizzato si disabilita il focus resta nel viewer e torna al controllo', () => {
    const fixture = TestBed.createComponent(PhotoViewer);
    document.body.append(fixture.nativeElement);
    fixture.componentRef.setInput('next', true);
    fixture.detectChanges();
    const viewer = fixture.componentInstance,
      dialog = viewer.dialog().nativeElement,
      nav = vi.fn();
    viewer.navigate.subscribe(nav);
    dialog.setAttribute('open', '');
    const next = dialog.querySelector<HTMLButtonElement>(
      '[aria-label="Fotografia successiva nel viewer"]',
    )!;
    next.focus();
    fixture.componentRef.setInput('next', false);
    fixture.detectChanges();
    expect(next.disabled).toBe(true);
    expect(document.activeElement).toBe(dialog);
    document.activeElement!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }),
    );
    expect(nav).not.toHaveBeenCalled();
    fixture.componentRef.setInput('next', true);
    fixture.detectChanges();
    expect(document.activeElement).toBe(next);
    next.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }),
    );
    expect(nav).toHaveBeenCalledOnce();
    dialog.removeAttribute('open');
    fixture.nativeElement.remove();
  });
});
