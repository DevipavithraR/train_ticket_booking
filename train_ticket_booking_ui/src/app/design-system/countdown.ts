import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { Icon } from './icon';

/** Whole seconds left until `until` (never negative). */
export function remainingSeconds(until: string | number | Date | null | undefined, now: number): number {
  if (until === null || until === undefined || until === '') return 0;
  const end = new Date(until).getTime();
  if (Number.isNaN(end)) return 0;
  return Math.max(0, Math.ceil((end - now) / 1000));
}

export function formatRemaining(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** Seat-hold timer. Emits `expired` once when the time runs out. */
@Component({
  selector: 'ui-countdown',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="countdown" role="timer" aria-live="off" [class.is-low]="seconds() > 0 && seconds() <= 60" [class.is-expired]="expired()">
      <ui-icon name="clock" />
      @if (expired()) { <span>{{ expiredLabel() }}</span> } @else { <span>{{ label() }} <span data-testid="time">{{ text() }}</span></span> }
    </span>
    <span class="sr-only" role="status">{{ announcement() }}</span>
  `,
})
export class Countdown {
  readonly until = input<string | null>(null);
  readonly label = input('Seats held for');
  readonly expiredLabel = input('Hold expired');
  readonly expired_ = output<void>({ alias: 'expired' });
  private readonly now = signal(Date.now());
  private fired = false;
  protected readonly seconds = computed(() => remainingSeconds(this.until(), this.now()));
  protected readonly text = computed(() => formatRemaining(this.seconds()));
  protected readonly expired = computed(() => !!this.until() && this.seconds() === 0);
  protected readonly announcement = computed(() => {
    const s = this.seconds();
    if (this.expired()) return this.expiredLabel();
    return s === 60 || s === 30 ? `${s} seconds left to pay` : '';
  });

  constructor() {
    const timer = setInterval(() => this.tick(), 1000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
    effect(() => {
      this.until();
      this.fired = false;
      untracked(() => this.tick());
    });
  }

  private tick() {
    this.now.set(Date.now());
    if (!this.fired && this.until() && remainingSeconds(this.until(), this.now()) === 0) {
      this.fired = true;
      this.expired_.emit();
    }
  }
}
