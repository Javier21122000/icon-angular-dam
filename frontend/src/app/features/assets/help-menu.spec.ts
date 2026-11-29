import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Component } from '@angular/core';
import { MAX_UPLOAD_BYTES } from '../../core/api/api.config';
import { HelpMenu, SHORTCUTS } from './help-menu';

@Component({ standalone: true, template: '' })
class Blank {}

const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));

describe('Menu Aiuto', () => {
  beforeEach(() =>
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', component: Blank }]),
        { provide: MAX_UPLOAD_BYTES, useValue: 25 * 1048576 },
      ],
    }),
  );
  function mount() {
    const fixture = TestBed.createComponent(HelpMenu);
    document.body.append(fixture.nativeElement);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement,
      details = root.querySelector('details')!,
      summary = root.querySelector('summary')!;
    const open = () => {
      details.open = true;
      details.dispatchEvent(new Event('toggle'));
      fixture.detectChanges();
    };
    const button = (label: string) =>
      [...root.querySelectorAll<HTMLButtonElement>('button')].find(
        (element) => element.textContent?.trim() === label,
      )!;
    return { fixture, root, details, summary, open, button };
  }

  it('pulsante Aiuto con icona e tre voci compatte', () => {
    const { fixture, summary, open, root } = mount();
    expect(summary.getAttribute('aria-label')).toBe('Aiuto');
    expect(summary.querySelector('app-icon')).not.toBeNull();
    open();
    expect([...root.querySelectorAll('li button')].map((b) => b.textContent?.trim())).toEqual([
      'Guida rapida',
      'Scorciatoie da tastiera',
      'Informazioni',
    ]);
    fixture.nativeElement.remove();
  });

  it('Guida rapida chiude il menu, riporta il focus su Aiuto e richiede l’onboarding', () => {
    const { fixture, details, summary, open, button } = mount();
    const guide = vi.fn();
    fixture.componentInstance.guideRequested.subscribe(guide);
    open();
    button('Guida rapida').click();
    expect(guide).toHaveBeenCalledOnce();
    expect(details.open).toBe(false);
    expect(document.activeElement).toBe(summary);
    fixture.nativeElement.remove();
  });

  it('mostra scorciatoie e informazioni nel menu, con Indietro ed Esc', async () => {
    const { fixture, root, details, summary, open, button } = mount();
    open();
    button('Scorciatoie da tastiera').click();
    fixture.detectChanges();
    await frame();
    expect(document.activeElement?.textContent).toBe('Scorciatoie da tastiera');
    expect(root.querySelectorAll('.shortcuts > div').length).toBe(SHORTCUTS.length);
    expect(root.textContent).toContain('Viewer');
    button('Indietro').click();
    fixture.detectChanges();
    await frame();
    expect(document.activeElement).toBe(button('Scorciatoie da tastiera'));
    button('Informazioni').click();
    fixture.detectChanges();
    expect(root.textContent).toContain('JPEG e PNG');
    expect(root.textContent).toContain('Fino a 25 MB per file');
    expect(root.textContent).toContain('1.000');
    details.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(details.open).toBe(false);
    expect(document.activeElement).toBe(summary);
    open();
    expect(root.querySelector('li')).not.toBeNull();
    fixture.nativeElement.remove();
  });

  it('si chiude con click esterno e cambio pagina', async () => {
    const { fixture, details, open } = mount();
    open();
    document.body.click();
    expect(details.open).toBe(false);
    open();
    await TestBed.inject(Router).navigateByUrl('/assets/abc');
    expect(details.open).toBe(false);
    fixture.nativeElement.remove();
  });
});
