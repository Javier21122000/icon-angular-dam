import { TestBed } from '@angular/core/testing';
import { App } from './app';

describe('App', () => {
  it('ospita il router', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('router-outlet')).toBeTruthy();
  });
});
