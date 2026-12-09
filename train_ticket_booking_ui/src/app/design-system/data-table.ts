import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, Directive, TemplateRef, computed, contentChildren, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Icon } from './icon';

export interface Column<T> {
  key: string;
  label: string;
  /** Value used for display, sorting and filtering. Defaults to row[key]. */
  value?: (row: T) => string | number | null | undefined;
  sortable?: boolean;
  numeric?: boolean;
}

export type SortDir = 'asc' | 'desc';

export function compareValues(a: unknown, b: unknown): number {
  const an = a === null || a === undefined || a === '';
  const bn = b === null || b === undefined || b === '';
  if (an || bn) return an === bn ? 0 : an ? 1 : -1; // empty values last
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
}

export function sortRows<T>(rows: readonly T[], get: (row: T) => unknown, dir: SortDir): T[] {
  const sign = dir === 'asc' ? 1 : -1;
  // Array.prototype.sort is stable, so equal rows keep their original order.
  return [...rows].sort((x, y) => sign * compareValues(get(x), get(y)));
}

export function pageOf<T>(rows: readonly T[], page: number, size: number): T[] {
  const start = Math.max(0, page) * size;
  return rows.slice(start, start + size);
}

/** Template for a column's cell: `<ng-template uiCell="status" let-row>...</ng-template>`. */
@Directive({ selector: 'ng-template[uiCell]' })
export class CellDef {
  readonly key = input.required<string>({ alias: 'uiCell' });
  readonly template = inject<TemplateRef<{ $implicit: unknown }>>(TemplateRef);
}

@Component({
  selector: 'ui-data-table',
  imports: [NgTemplateOutlet, FormsModule, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (searchable()) {
      <div class="table-toolbar">
        <label class="field" style="min-width: min(20rem, 100%)">
          <span class="sr-only">Filter {{ caption() }}</span>
          <input class="input input-sm" type="search" placeholder="Filter rows" [ngModel]="filter()" (ngModelChange)="setFilter($event)" />
        </label>
        <span class="muted" role="status">{{ processed().length }} of {{ rows().length }} rows</span>
      </div>
    }
    <div class="table-wrap">
      <table class="table stackable">
        <caption class="sr-only">{{ caption() }}</caption>
        <thead>
          <tr>
            @for (c of columns(); track c.key) {
              <th scope="col" [class.num]="c.numeric" [attr.aria-sort]="ariaSort(c)">
                @if (c.sortable !== false && c.label) {
                  <button type="button" class="sort-btn" [attr.data-active]="sortKey() === c.key" (click)="toggleSort(c)">{{ c.label }}<ui-icon name="sort" /></button>
                } @else if (c.label) { {{ c.label }} } @else { <span class="sr-only">Actions</span> }
              </th>
            }
          </tr>
        </thead>
        <tbody>
          @for (row of visible(); track $index) {
            <tr>
              @for (c of columns(); track c.key) {
                <td [attr.data-label]="c.label" [class.num]="c.numeric">
                  @if (cellFor(c.key); as t) { <ng-container [ngTemplateOutlet]="t" [ngTemplateOutletContext]="{ $implicit: row }" /> } @else { {{ valueOf(row, c) }} }
                </td>
              }
            </tr>
          } @empty {
            <tr><td [attr.colspan]="columns().length" data-label="" class="muted">No rows match.</td></tr>
          }
        </tbody>
      </table>
    </div>
    @if (processed().length > pageSize()) {
      <nav class="pager" aria-label="Table pagination">
        <span role="status">Showing {{ from() }}-{{ to() }} of {{ processed().length }}</span>
        <span class="cluster">
          <button type="button" class="btn btn-secondary btn-sm" [disabled]="page() === 0" (click)="go(page() - 1)">Previous</button>
          <span>Page {{ page() + 1 }} of {{ pageCount() }}</span>
          <button type="button" class="btn btn-secondary btn-sm" [disabled]="page() >= pageCount() - 1" (click)="go(page() + 1)">Next</button>
        </span>
      </nav>
    }
  `,
})
export class DataTable<T> {
  readonly columns = input.required<Column<T>[]>();
  readonly rows = input.required<readonly T[]>();
  readonly caption = input('Data');
  readonly pageSize = input(10);
  readonly searchable = input(false);
  readonly defaultSort = input<{ key: string; dir: SortDir } | null>(null);
  private readonly cells = contentChildren(CellDef);

  readonly sortKey = signal<string | null>(null);
  readonly sortDir = signal<SortDir>('asc');
  readonly page = signal(0);
  readonly filter = signal('');

  readonly processed = computed(() => {
    let list: readonly T[] = this.rows();
    const f = this.filter().trim().toLowerCase();
    if (f) list = list.filter((r) => this.columns().some((c) => String(this.valueOf(r, c) ?? '').toLowerCase().includes(f)));
    const key = this.sortKey();
    const col = this.columns().find((c) => c.key === key);
    return col ? sortRows(list, (r) => this.valueOf(r, col), this.sortDir()) : [...list];
  });
  readonly pageCount = computed(() => Math.max(1, Math.ceil(this.processed().length / this.pageSize())));
  readonly visible = computed(() => pageOf(this.processed(), Math.min(this.page(), this.pageCount() - 1), this.pageSize()));
  protected readonly from = computed(() => (this.processed().length ? this.page() * this.pageSize() + 1 : 0));
  protected readonly to = computed(() => Math.min(this.processed().length, (this.page() + 1) * this.pageSize()));

  constructor() {
    effect(() => {
      const d = this.defaultSort();
      untracked(() => {
        if (d && this.sortKey() === null) {
          this.sortKey.set(d.key);
          this.sortDir.set(d.dir);
        }
      });
    });
    effect(() => {
      this.rows();
      untracked(() => this.page.set(0));
    });
  }

  protected cellFor(key: string) {
    return this.cells().find((c) => c.key() === key)?.template ?? null;
  }

  valueOf(row: T, col: Column<T>): string | number | null | undefined {
    return col.value ? col.value(row) : ((row as Record<string, unknown>)[col.key] as string | number | null | undefined);
  }

  toggleSort(col: Column<T>) {
    if (this.sortKey() === col.key) this.sortDir.update((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      this.sortKey.set(col.key);
      this.sortDir.set('asc');
    }
    this.page.set(0);
  }

  protected ariaSort(col: Column<T>) {
    return this.sortKey() === col.key ? (this.sortDir() === 'asc' ? 'ascending' : 'descending') : null;
  }

  go(page: number) {
    this.page.set(Math.min(Math.max(0, page), this.pageCount() - 1));
  }

  setFilter(value: string) {
    this.filter.set(value);
    this.page.set(0);
  }
}
