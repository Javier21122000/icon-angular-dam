import { TestBed } from '@angular/core/testing';
import { AiStatus } from './ai-status';

describe('Stati AI indipendenti dalla revisione', () => {
  it('mostra ogni stato del contratto senza implicare approvazione', () => {
    const fixture = TestBed.createComponent(AiStatus);
    for (const [status, label] of Object.entries(fixture.componentInstance.labels)) {
      fixture.componentRef.setInput('status', status);
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain(`AI · ${label}`);
      expect(fixture.nativeElement.textContent).not.toContain('Approvata');
    }
  });
});
