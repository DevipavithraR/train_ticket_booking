import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';

export interface TabDef { id: string; label: string; count?: number; }

/** WAI-ARIA tabs with roving tabindex and arrow-key navigation. Content is projected into the panel. */
@Component({
  selector: 'ui-tabs',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="tabs" role="tablist" [attr.aria-label]="label()" (keydown)="onKey($event)">
      @for (t of tabs(); track t.id) {
        <button type="button" class="tab" role="tab" [id]="'tab-' + t.id" [attr.aria-controls]="'panel-' + t.id"
          [attr.aria-selected]="t.id === selected()" [attr.tabindex]="t.id === selected() ? 0 : -1" (click)="selected.set(t.id)">
          {{ t.label }}
          @if (t.count !== undefined) { <span class="tab-count">{{ t.count }}</span> }
        </button>
      }
    </div>
    <div role="tabpanel" [id]="'panel-' + selected()" [attr.aria-labelledby]="'tab-' + selected()" tabindex="0"><ng-content /></div>
  `,
})
export class Tabs {
  readonly tabs = input.required<TabDef[]>();
  readonly selected = model.required<string>();
  readonly label = input('Sections');

  protected onKey(event: KeyboardEvent) {
    const ids = this.tabs().map((t) => t.id);
    const i = ids.indexOf(this.selected());
    let next = i;
    if (event.key === 'ArrowRight') next = (i + 1) % ids.length;
    else if (event.key === 'ArrowLeft') next = (i - 1 + ids.length) % ids.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = ids.length - 1;
    else return;
    event.preventDefault();
    this.selected.set(ids[next]);
    setTimeout(() => document.getElementById('tab-' + ids[next])?.focus());
  }
}
