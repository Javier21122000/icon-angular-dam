import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { ONBOARDING_KEY, OnboardingTour, TOUR_STEPS } from './onboarding-tour';

@Component({ standalone: true, template: '' })
class Blank {}

const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));

describe('Onboarding ICON', () => {
  let targets: HTMLElement[];
  beforeEach(() => {
    localStorage.clear();
    // Real-looking anchors: jsdom has no layout, so each target reports one client rect.
    targets = ['upload', 'filters', 'export', 'library'].map((name) => {
      const element = document.createElement('div');
      element.dataset['tour'] = name;
      element.getClientRects = () => [new DOMRect(10, 10, 100, 40)] as unknown as DOMRectList;
      element.scrollIntoView = vi.fn();
      document.body.append(element);
      return element;
    });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'assets', component: Blank },
          { path: 'assets/:id', component: Blank },
        ]),
      ],
    });
  });
  afterEach(() => {
    targets.forEach((element) => element.remove());
    localStorage.clear();
  });
  async function mount(url = '/assets') {
    await TestBed.inject(Router).navigateByUrl(url);
    const fixture = TestBed.createComponent(OnboardingTour);
    document.body.append(fixture.nativeElement);
    fixture.detectChanges();
    await frame();
    fixture.detectChanges();
    await frame();
    return fixture;
  }
  const popover = () => document.querySelector<HTMLElement>('.tour-popover');
  const button = (label: string) =>
    [...document.querySelectorAll<HTMLButtonElement>('.tour-popover button')].find(
      (element) => element.textContent?.trim() === label,
    )!;

  it('al primo accesso guida in cinque passaggi sugli elementi reali e salva solo il completamento', async () => {
    const fixture = await mount();
    expect(popover()?.getAttribute('role')).toBe('dialog');
    expect(popover()?.textContent).toContain('Passaggio 1 di 5');
    expect(popover()?.textContent).toContain(TOUR_STEPS[0]!.title);
    expect(document.querySelector('.tour-ring')).not.toBeNull();
    expect(button('Indietro').disabled).toBe(true);
    expect(document.activeElement).toBe(button('Avanti'));
    for (let step = 2; step <= 5; step++) {
      button('Avanti').click();
      fixture.detectChanges();
      expect(popover()?.textContent).toContain(`Passaggio ${step} di 5`);
      expect(popover()?.textContent).toContain(TOUR_STEPS[step - 1]!.title);
    }
    button('Indietro').click();
    fixture.detectChanges();
    expect(popover()?.textContent).toContain('Passaggio 4 di 5');
    expect(popover()?.textContent).toContain('←');
    button('Avanti').click();
    fixture.detectChanges();
    expect(button('Avanti')).toBeUndefined();
    expect(localStorage.length).toBe(0);
    button('Termina').click();
    fixture.detectChanges();
    expect(popover()).toBeNull();
    expect(document.querySelector('.tour-ring')).toBeNull();
    expect(localStorage.length).toBe(1);
    expect(localStorage.getItem(ONBOARDING_KEY)).toBe('true');
    fixture.destroy();
  });

  it('Salta ed Esc chiudono e memorizzano la preferenza', async () => {
    let fixture = await mount();
    button('Salta').click();
    fixture.detectChanges();
    expect(popover()).toBeNull();
    expect(localStorage.getItem(ONBOARDING_KEY)).toBe('true');
    fixture.destroy();
    localStorage.clear();
    fixture = await mount();
    popover()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(popover()).toBeNull();
    expect(localStorage.getItem(ONBOARDING_KEY)).toBe('true');
    fixture.destroy();
  });

  it('completato non si riapre da solo ma resta riapribile dal menu Profilo', async () => {
    localStorage.setItem(ONBOARDING_KEY, 'true');
    const fixture = await mount();
    expect(popover()).toBeNull();
    fixture.componentInstance.start();
    await frame();
    fixture.detectChanges();
    expect(popover()?.textContent).toContain('Passaggio 1 di 5');
    fixture.destroy();
  });

  it('dal Review Workspace torna alla libreria; lasciare la libreria nasconde senza salvare', async () => {
    localStorage.setItem(ONBOARDING_KEY, 'true');
    const fixture = await mount('/assets/abc?q=mare'),
      router = TestBed.inject(Router);
    expect(popover()).toBeNull();
    fixture.componentInstance.start();
    await vi.waitFor(() => expect(router.url).toBe('/assets?q=mare'));
    await frame();
    fixture.detectChanges();
    expect(popover()).not.toBeNull();
    localStorage.clear();
    await router.navigateByUrl('/assets/abc');
    fixture.detectChanges();
    expect(popover()).toBeNull();
    expect(localStorage.length).toBe(0);
    fixture.destroy();
  });
});
