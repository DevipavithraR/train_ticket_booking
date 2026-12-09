import { TestBed } from '@angular/core/testing';
import { Countdown, formatRemaining, remainingSeconds } from './countdown';

describe('Countdown helpers', () => {
  it('computes whole seconds left and never goes negative', () => {
    const now = Date.parse('2026-01-01T10:00:00Z');
    expect(remainingSeconds('2026-01-01T10:00:30Z', now)).toBe(30);
    expect(remainingSeconds('2026-01-01T10:00:00.400Z', now)).toBe(1);
    expect(remainingSeconds('2026-01-01T09:59:00Z', now)).toBe(0);
    expect(remainingSeconds(null, now)).toBe(0);
  });

  it('formats mm:ss', () => {
    expect(formatRemaining(0)).toBe('00:00');
    expect(formatRemaining(65)).toBe('01:05');
    expect(formatRemaining(600)).toBe('10:00');
  });
});

describe('Countdown component', () => {
  beforeEach(() => vi.useFakeTimers({ now: new Date('2026-01-01T10:00:00Z') }));
  afterEach(() => vi.useRealTimers());

  it('counts down and emits expired exactly once', async () => {
    const f = TestBed.createComponent(Countdown);
    const expired = vi.fn();
    f.componentInstance.expired_.subscribe(expired);
    f.componentRef.setInput('until', '2026-01-01T10:00:03Z');
    f.detectChanges();
    expect(f.nativeElement.querySelector('[data-testid=time]').textContent).toBe('00:03');
    await vi.advanceTimersByTimeAsync(2000);
    f.detectChanges();
    expect(f.nativeElement.querySelector('[data-testid=time]').textContent).toBe('00:01');
    expect(expired).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2000);
    f.detectChanges();
    expect(expired).toHaveBeenCalledTimes(1);
    expect(f.nativeElement.textContent).toContain('Hold expired');
    await vi.advanceTimersByTimeAsync(5000);
    expect(expired).toHaveBeenCalledTimes(1);
  });

  it('flags low time (one minute or less)', () => {
    const f = TestBed.createComponent(Countdown);
    f.componentRef.setInput('until', '2026-01-01T10:00:45Z');
    f.detectChanges();
    expect(f.nativeElement.querySelector('.countdown').classList.contains('is-low')).toBe(true);
  });
});
