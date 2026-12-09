import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export type Tone = 'success' | 'warning' | 'danger' | 'info' | 'brand' | 'neutral';

const TONES: Record<string, Tone> = {
  PENDING: 'warning',
  CONFIRMED: 'success',
  CANCELLED: 'danger',
  FAILED: 'danger',
  EXPIRED: 'neutral',
  PARTIALLY_CANCELLED: 'info',
  WAITLISTED: 'brand',
  // passenger / payment / refund / run / outbox statuses
  HELD: 'warning',
  RELEASED: 'neutral',
  PAID: 'success',
  SUCCESS: 'success',
  PROCESSED: 'success',
  SENT: 'success',
  ACTIVE: 'success',
  INACTIVE: 'neutral',
  BLOCKED: 'danger',
  DEAD: 'danger',
  DELAYED: 'warning',
  RUNNING: 'success',
  ON_TIME: 'success',
  SCHEDULED: 'info',
};

/** Maps a booking (or related) status to a colour tone. Unknown statuses stay neutral. */
export function statusTone(status: string | null | undefined): Tone {
  return TONES[(status ?? '').toUpperCase()] ?? 'neutral';
}

/** "PARTIALLY_CANCELLED" -> "Partially cancelled". */
export function statusLabel(status: string | null | undefined): string {
  const text = (status ?? '').toLowerCase().replace(/_/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

@Component({
  selector: 'ui-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="badge" [class]="'badge ' + 'tone-' + tone()"><ng-content /></span>`,
})
export class Badge {
  readonly tone = input<Tone>('neutral');
}

/** Status shown as text plus a coloured dot, never colour alone. */
@Component({
  selector: 'ui-status-chip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="badge" [class]="'badge tone-' + tone()" data-testid="status-chip">{{ label() }}</span>`,
})
export class StatusChip {
  readonly status = input<string | null | undefined>('');
  protected readonly tone = computed(() => statusTone(this.status()));
  protected readonly label = computed(() => statusLabel(this.status()));
}
