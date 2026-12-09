import { TestBed } from '@angular/core/testing';
import { StatusChip, statusLabel, statusTone } from './status';

describe('status mapping', () => {
  it.each([
    ['PENDING', 'warning'], ['CONFIRMED', 'success'], ['CANCELLED', 'danger'], ['FAILED', 'danger'],
    ['EXPIRED', 'neutral'], ['PARTIALLY_CANCELLED', 'info'], ['WAITLISTED', 'brand'],
  ])('%s maps to the %s tone', (status, tone) => {
    expect(statusTone(status)).toBe(tone);
  });

  it('falls back to neutral for unknown or empty statuses', () => {
    expect(statusTone('SOMETHING_NEW')).toBe('neutral');
    expect(statusTone(null)).toBe('neutral');
  });

  it('humanises labels', () => {
    expect(statusLabel('PARTIALLY_CANCELLED')).toBe('Partially cancelled');
    expect(statusLabel('WAITLISTED')).toBe('Waitlisted');
  });

  it('renders the label as text with the tone class (never colour alone)', () => {
    const f = TestBed.createComponent(StatusChip);
    f.componentRef.setInput('status', 'CONFIRMED');
    f.detectChanges();
    const chip = f.nativeElement.querySelector('[data-testid=status-chip]') as HTMLElement;
    expect(chip.textContent?.trim()).toBe('Confirmed');
    expect(chip.classList.contains('tone-success')).toBe(true);
  });
});
