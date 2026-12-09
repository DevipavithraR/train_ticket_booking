import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Notice } from '../core/api';
import { Icon } from './icon';
import { LoadingBar } from '../core/http';

/** Renders Notice messages as toasts. Errors use role=alert, others role=status (both announced). */
@Component({
  selector: 'ui-toast-host',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="toasts" aria-live="polite" aria-atomic="false">
      @for (t of notice.toasts(); track t.id) {
        <div class="toast" [class]="'toast toast-' + t.kind" [attr.role]="t.kind === 'error' ? 'alert' : 'status'">
          <span class="toast-msg">{{ t.text }}</span>
          <button type="button" class="icon-btn" style="width:2rem;height:2rem" aria-label="Dismiss message" (click)="notice.dismiss(t.id)"><ui-icon name="x" /></button>
        </div>
      }
    </div>
  `,
})
export class ToastHost {
  protected readonly notice = inject(Notice);
}

@Component({
  selector: 'ui-loading-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (bar.active()) { <div class="loading-bar" role="progressbar" aria-label="Loading"></div> }`,
})
export class LoadingBarView {
  protected readonly bar = inject(LoadingBar);
}
