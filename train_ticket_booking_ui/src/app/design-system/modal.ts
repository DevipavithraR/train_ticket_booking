import { ChangeDetectionStrategy, Component, ElementRef, effect, input, output, viewChild } from '@angular/core';

let modalCount = 0;
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Accessible modal: role=dialog, focus moves in, Tab is trapped, Esc closes, focus returns on close. */
@Component({
  selector: 'ui-modal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (open()) {
      <div class="modal-backdrop" (mousedown)="onBackdrop($event)">
        <div #dialog class="modal" role="dialog" aria-modal="true" tabindex="-1" [attr.aria-labelledby]="titleId" (keydown)="onKey($event)">
          <h2 [id]="titleId">{{ title() }}</h2>
          <ng-content />
        </div>
      </div>
    }
  `,
})
export class Modal {
  readonly open = input(false);
  readonly title = input.required<string>();
  readonly closed = output<void>();
  protected readonly titleId = `modal-title-${++modalCount}`;
  private readonly dialog = viewChild<ElementRef<HTMLElement>>('dialog');
  private previous: HTMLElement | null = null;

  constructor() {
    effect(() => {
      if (this.open()) {
        this.previous = document.activeElement as HTMLElement | null;
        setTimeout(() => {
          const el = this.dialog()?.nativeElement;
          const first = el?.querySelector<HTMLElement>('[autofocus], textarea, input, select') ?? el?.querySelector<HTMLElement>(FOCUSABLE);
          (first ?? el)?.focus();
        });
      } else if (this.previous) {
        this.previous.focus?.();
        this.previous = null;
      }
    });
  }

  protected onBackdrop(event: MouseEvent) {
    if (event.target === event.currentTarget) this.closed.emit();
  }

  protected onKey(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.stopPropagation();
      this.closed.emit();
      return;
    }
    if (event.key !== 'Tab') return;
    const nodes = Array.from(this.dialog()?.nativeElement.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
    if (!nodes.length) {
      event.preventDefault();
      return;
    }
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === this.dialog()?.nativeElement)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }
}

@Component({
  selector: 'ui-confirm-dialog',
  imports: [Modal],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-modal [open]="open()" [title]="title()" (closed)="cancelled.emit()">
      @if (message()) { <p>{{ message() }}</p> }
      <ng-content />
      <div class="modal-actions">
        <button type="button" class="btn btn-secondary" (click)="cancelled.emit()">{{ cancelLabel() }}</button>
        <button type="button" class="btn" [class.btn-danger]="tone() === 'danger'" [class.btn-primary]="tone() !== 'danger'" [disabled]="busy()" (click)="confirmed.emit()">
          {{ confirmLabel() }}
        </button>
      </div>
    </ui-modal>
  `,
})
export class ConfirmDialog {
  readonly open = input(false);
  readonly title = input.required<string>();
  readonly message = input('');
  readonly confirmLabel = input('Confirm');
  readonly cancelLabel = input('Keep it');
  readonly tone = input<'danger' | 'primary'>('primary');
  readonly busy = input(false);
  readonly confirmed = output<void>();
  readonly cancelled = output<void>();
}
