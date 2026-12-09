import { TestBed } from '@angular/core/testing';
import { Column, DataTable, compareValues, pageOf, sortRows } from './data-table';

interface Row { name: string; fare: number; }
const rows: Row[] = [
  { name: 'Delta', fare: 300 }, { name: 'alpha', fare: 100 }, { name: 'Charlie', fare: 200 }, { name: 'Bravo', fare: 200 },
  { name: 'Echo', fare: 50 }, { name: 'Foxtrot', fare: 75 }, { name: 'Golf', fare: 10 },
];
const columns: Column<Row>[] = [{ key: 'name', label: 'Name' }, { key: 'fare', label: 'Fare', numeric: true }];

describe('sorting and paging helpers', () => {
  it('compares numbers numerically and text case-insensitively, empties last', () => {
    expect(compareValues(2, 10)).toBeLessThan(0);
    expect(compareValues('alpha', 'Bravo')).toBeLessThan(0);
    expect(compareValues('item 2', 'item 10')).toBeLessThan(0);
    expect(compareValues(null, 'a')).toBeGreaterThan(0);
  });

  it('sorts stably in both directions', () => {
    expect(sortRows(rows, (r) => r.fare, 'asc').map((r) => r.name).slice(0, 4)).toEqual(['Golf', 'Echo', 'Foxtrot', 'alpha']);
    const desc = sortRows(rows, (r) => r.fare, 'desc').map((r) => r.name);
    expect(desc[0]).toBe('Delta');
    expect(desc.indexOf('Charlie')).toBeLessThan(desc.indexOf('Bravo')); // equal fares keep original order
  });

  it('slices pages', () => {
    expect(pageOf(rows, 0, 3)).toHaveLength(3);
    expect(pageOf(rows, 2, 3).map((r) => r.name)).toEqual(['Golf']);
    expect(pageOf(rows, 5, 3)).toEqual([]);
  });
});

describe('DataTable component', () => {
  function setup(pageSize = 3) {
    const f = TestBed.createComponent<DataTable<Row>>(DataTable);
    f.componentRef.setInput('columns', columns);
    f.componentRef.setInput('rows', rows);
    f.componentRef.setInput('pageSize', pageSize);
    f.detectChanges();
    return f;
  }
  const names = (f: { nativeElement: HTMLElement }) => Array.from(f.nativeElement.querySelectorAll('tbody tr td:first-child')).map((td) => td.textContent?.trim());

  it('paginates and navigates between pages', () => {
    const f = setup();
    expect(names(f)).toEqual(['Delta', 'alpha', 'Charlie']);
    expect(f.nativeElement.textContent).toContain('Showing 1-3 of 7');
    (f.nativeElement.querySelectorAll('.pager button')[1] as HTMLButtonElement).click();
    f.detectChanges();
    expect(names(f)).toEqual(['Bravo', 'Echo', 'Foxtrot']);
    expect(f.nativeElement.textContent).toContain('Page 2 of 3');
  });

  it('sorts by clicking a header, toggles direction, and sets aria-sort', () => {
    const f = setup(10);
    const th = () => f.nativeElement.querySelectorAll('thead th')[1] as HTMLElement;
    (th().querySelector('button') as HTMLButtonElement).click();
    f.detectChanges();
    expect(th().getAttribute('aria-sort')).toBe('ascending');
    expect(names(f)[0]).toBe('Golf');
    (th().querySelector('button') as HTMLButtonElement).click();
    f.detectChanges();
    expect(th().getAttribute('aria-sort')).toBe('descending');
    expect(names(f)[0]).toBe('Delta');
  });

  it('labels cells for the stacked mobile layout', () => {
    const f = setup();
    expect(f.nativeElement.querySelector('tbody td')?.getAttribute('data-label')).toBe('Name');
  });
});
