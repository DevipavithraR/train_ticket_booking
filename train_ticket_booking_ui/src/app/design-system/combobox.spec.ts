import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Combobox, highlight } from './combobox';

type Fetcher = (q: string, signal: AbortSignal) => Promise<string[]>;

function setup(fetcher: Fetcher): ComponentFixture<Combobox<string>> {
  const f = TestBed.createComponent<Combobox<string>>(Combobox);
  f.componentRef.setInput('label', 'From');
  f.componentRef.setInput('fetcher', fetcher);
  f.componentRef.setInput('display', (s: string) => s);
  f.detectChanges();
  return f;
}
const input = (f: ComponentFixture<unknown>) => f.nativeElement.querySelector('input') as HTMLInputElement;
const type = (f: ComponentFixture<unknown>, text: string) => {
  input(f).value = text;
  input(f).dispatchEvent(new Event('input'));
};
const key = (f: ComponentFixture<unknown>, k: string) => {
  const ev = new KeyboardEvent('keydown', { key: k, cancelable: true, bubbles: true });
  input(f).dispatchEvent(ev);
  f.detectChanges();
  return ev;
};
const options = (f: ComponentFixture<unknown>) => Array.from(f.nativeElement.querySelectorAll('[role=option]')) as HTMLElement[];

describe('Combobox', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('debounces typing by 250 ms and fetches only the latest query', async () => {
    const fetcher = vi.fn<Fetcher>(async () => ['Chennai Central']);
    const f = setup(fetcher);
    type(f, 'c');
    await vi.advanceTimersByTimeAsync(200);
    type(f, 'ch');
    await vi.advanceTimersByTimeAsync(200);
    expect(fetcher).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(60);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][0]).toBe('ch');
  });

  it('aborts the stale request and ignores its late result', async () => {
    const resolvers: Record<string, (v: string[]) => void> = {};
    const signals: Record<string, AbortSignal> = {};
    const fetcher: Fetcher = (q, signal) => new Promise((resolve) => { resolvers[q] = resolve; signals[q] = signal; });
    const f = setup(fetcher);
    type(f, 'mum');
    await vi.advanceTimersByTimeAsync(250);
    type(f, 'mumb');
    await vi.advanceTimersByTimeAsync(250);
    expect(signals['mum'].aborted).toBe(true);
    resolvers['mumb'](['Mumbai Central']);
    await vi.advanceTimersByTimeAsync(0);
    resolvers['mum'](['Stale Result']); // arrives late
    await vi.advanceTimersByTimeAsync(0);
    f.detectChanges();
    expect(options(f).map((o) => o.textContent?.trim())).toEqual(['Mumbai Central']);
  });

  it('shows a no-matches state', async () => {
    const f = setup(async () => []);
    type(f, 'zzz');
    await vi.advanceTimersByTimeAsync(250);
    f.detectChanges();
    expect(f.nativeElement.querySelector('.combobox-empty')?.textContent).toContain('No matches');
    expect(input(f).getAttribute('aria-expanded')).toBe('true');
  });

  it('moves with ArrowDown/ArrowUp, wraps, and exposes aria-activedescendant', async () => {
    const f = setup(async () => ['Alpha', 'Beta', 'Gamma']);
    type(f, 'a');
    await vi.advanceTimersByTimeAsync(250);
    f.detectChanges();
    expect(input(f).getAttribute('role')).toBe('combobox');
    key(f, 'ArrowDown');
    expect(options(f)[0].getAttribute('aria-selected')).toBe('true');
    expect(input(f).getAttribute('aria-activedescendant')).toBe(options(f)[0].id);
    key(f, 'ArrowDown');
    key(f, 'ArrowDown');
    key(f, 'ArrowDown'); // wraps to the first
    expect(options(f)[0].getAttribute('aria-selected')).toBe('true');
    key(f, 'ArrowUp'); // wraps back to the last
    expect(options(f)[2].getAttribute('aria-selected')).toBe('true');
  });

  it('Enter picks the active option and closes the list', async () => {
    const f = setup(async () => ['Alpha', 'Beta']);
    type(f, 'a');
    await vi.advanceTimersByTimeAsync(250);
    f.detectChanges();
    key(f, 'ArrowDown');
    key(f, 'ArrowDown');
    const ev = key(f, 'Enter');
    expect(ev.defaultPrevented).toBe(true);
    expect(f.componentInstance.value()).toBe('Beta');
    expect(input(f).value).toBe('Beta');
    expect(f.nativeElement.querySelector('[role=listbox]')).toBeNull();
  });

  it('Escape closes the list without selecting', async () => {
    const f = setup(async () => ['Alpha']);
    type(f, 'a');
    await vi.advanceTimersByTimeAsync(250);
    f.detectChanges();
    key(f, 'ArrowDown');
    key(f, 'Escape');
    expect(f.nativeElement.querySelector('[role=listbox]')).toBeNull();
    expect(f.componentInstance.value()).toBeNull();
  });

  it('highlights the matched text', () => {
    expect(highlight('Chennai Central', 'cen')).toEqual([
      { text: 'Chennai ', match: false }, { text: 'Cen', match: true }, { text: 'tral', match: false },
    ]);
    expect(highlight('Delhi', '')).toEqual([{ text: 'Delhi', match: false }]);
  });
});
