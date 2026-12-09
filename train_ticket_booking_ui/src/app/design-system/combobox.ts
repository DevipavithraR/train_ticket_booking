import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, input, model, output, signal, untracked } from '@angular/core';

let comboCount = 0;

export interface Segment { text: string; match: boolean; }

/** Splits `text` into segments, flagging the parts that match `query` (case-insensitive). */
export function highlight(text: string, query: string): Segment[] {
  const q = query.trim();
  if (!q) return [{ text, match: false }];
  const out: Segment[] = [];
  const lower = text.toLowerCase();
  const needle = q.toLowerCase();
  let from = 0;
  for (;;) {
    const at = lower.indexOf(needle, from);
    if (at < 0) break;
    if (at > from) out.push({ text: text.slice(from, at), match: false });
    out.push({ text: text.slice(at, at + needle.length), match: true });
    from = at + needle.length;
  }
  if (from < text.length) out.push({ text: text.slice(from), match: false });
  return out.length ? out : [{ text, match: false }];
}

/**
 * Autocomplete (ARIA 1.2 combobox with listbox popup). Input is debounced; a newer query aborts the
 * previous request (its AbortSignal fires) and its late result is ignored.
 */
@Component({
  selector: 'ui-combobox',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="field combobox">
      <label class="field-label" [for]="inputId">{{ label() }}@if (required()) { <span class="req" aria-hidden="true"> *</span> }</label>
      <input class="input" type="text" role="combobox" autocomplete="off" [id]="inputId" [placeholder]="placeholder()"
        aria-autocomplete="list" [attr.aria-expanded]="open()" [attr.aria-controls]="listId" [attr.aria-activedescendant]="activeId()"
        [attr.aria-busy]="loading()" [required]="required()" [value]="text()" (input)="onInput($any($event.target).value)"
        (keydown)="onKeydown($event)" (blur)="close()" (focus)="onFocus()" />
      @if (open()) {
        <ul class="combobox-list" role="listbox" [id]="listId" [attr.aria-label]="label()">
          @for (item of options(); track $index; let i = $index) {
            <li class="combobox-option" role="option" [id]="optionId(i)" [attr.aria-selected]="i === active()" (mousedown)="$event.preventDefault()" (click)="select(item)" (mousemove)="active.set(i)">
              <span>@for (seg of segments(display()(item)); track $index) {@if (seg.match) {<mark>{{ seg.text }}</mark>} @else {<span>{{ seg.text }}</span>}}</span>
              @if (detail(); as d) { <span class="opt-detail">{{ d(item) }}</span> }
            </li>
          } @empty {
            <li class="combobox-empty" role="presentation">No matches for "{{ text() }}"</li>
          }
        </ul>
      }
      <span class="sr-only" role="status" aria-live="polite">{{ status() }}</span>
    </div>
  `,
})
export class Combobox<T> {
  readonly label = input.required<string>();
  readonly placeholder = input('');
  readonly required = input(false);
  readonly debounceMs = input(250);
  readonly minChars = input(1);
  readonly fetcher = input.required<(query: string, signal: AbortSignal) => Promise<T[]>>();
  readonly display = input.required<(item: T) => string>();
  readonly detail = input<((item: T) => string) | null>(null);
  readonly value = model<T | null>(null);
  readonly picked = output<T>();

  protected readonly seq = ++comboCount;
  protected readonly inputId = `combo-input-${this.seq}`;
  protected readonly listId = `combo-list-${this.seq}`;
  readonly text = signal('');
  readonly options = signal<T[]>([]);
  readonly open = signal(false);
  readonly active = signal(-1);
  readonly loading = signal(false);
  protected readonly status = signal('');
  private timer: ReturnType<typeof setTimeout> | null = null;
  private controller: AbortController | null = null;
  private request = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.cancel());
    // Keep the text in step when the parent sets the value (e.g. restored from the URL or swapped).
    effect(() => {
      const v = this.value();
      untracked(() => {
        if (v !== null) this.text.set(this.display()(v));
      });
    });
  }

  protected segments(label: string) {
    return highlight(label, this.text());
  }
  protected optionId(i: number) {
    return `${this.listId}-opt-${i}`;
  }
  protected activeId() {
    return this.open() && this.active() >= 0 ? this.optionId(this.active()) : null;
  }

  onFocus() {
    /* results appear as the user types */
  }

  onInput(text: string) {
    this.text.set(text);
    if (this.value() !== null) this.value.set(null);
    this.cancel();
    if (text.trim().length < this.minChars()) {
      this.options.set([]);
      this.open.set(false);
      this.status.set('');
      return;
    }
    this.timer = setTimeout(() => void this.run(text.trim()), this.debounceMs());
  }

  private async run(query: string) {
    this.controller?.abort();
    const controller = (this.controller = new AbortController());
    const mine = ++this.request;
    this.loading.set(true);
    this.status.set('Searching');
    try {
      const result = await this.fetcher()(query, controller.signal);
      if (mine !== this.request || controller.signal.aborted) return; // stale
      this.options.set(result);
      this.active.set(-1);
      this.open.set(true);
      this.status.set(result.length ? `${result.length} suggestions available` : 'No matches');
    } catch {
      if (mine !== this.request || controller.signal.aborted) return;
      this.options.set([]);
      this.open.set(true);
      this.status.set('No matches');
    } finally {
      if (mine === this.request) this.loading.set(false);
    }
  }

  private cancel() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.controller?.abort();
    this.request++; // anything still in flight is now stale
    this.loading.set(false);
  }

  select(item: T) {
    this.cancel();
    this.value.set(item);
    this.text.set(this.display()(item));
    this.picked.emit(item);
    this.close();
  }

  close() {
    this.open.set(false);
    this.active.set(-1);
  }

  onKeydown(event: KeyboardEvent) {
    const n = this.options().length;
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        if (!this.open() && n) this.open.set(true);
        if (n) this.active.set((this.active() + 1) % n);
        break;
      case 'ArrowUp':
        event.preventDefault();
        if (!this.open() && n) this.open.set(true);
        if (n) this.active.set(this.active() <= 0 ? n - 1 : this.active() - 1);
        break;
      case 'Enter':
        if (this.open() && this.active() >= 0) {
          event.preventDefault();
          this.select(this.options()[this.active()]);
        }
        break;
      case 'Escape':
        if (this.open()) {
          event.preventDefault();
          event.stopPropagation();
          this.close();
        }
        break;
      case 'Tab':
        this.close();
        break;
    }
  }
}
