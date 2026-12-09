import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Label + control + hint + error. The control is nested in the label so the name association is implicit. */
@Component({
  selector: 'ui-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <label class="field">
      <span class="field-label">{{ label() }}@if (required()) { <span class="req" aria-hidden="true"> *</span> }</span>
      <ng-content />
      @if (hint()) { <span class="field-hint">{{ hint() }}</span> }
      @if (error()) { <span class="field-error" role="alert">{{ error() }}</span> }
    </label>
  `,
})
export class Field {
  readonly label = input.required<string>();
  readonly hint = input('');
  readonly error = input('');
  readonly required = input(false);
}
