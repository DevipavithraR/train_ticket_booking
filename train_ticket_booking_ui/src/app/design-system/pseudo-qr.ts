import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

const SIZE = 25;

/**
 * DECORATIVE ONLY: this is NOT a real QR code and cannot be scanned. It draws a deterministic pattern
 * derived from the PNR (FNV-1a hash feeding a small PRNG) so each ticket looks distinct, with
 * QR-style finder squares in three corners.
 */
export function pseudoQr(seedText: string): boolean[][] {
  let h = 2166136261;
  for (const ch of seedText) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  const next = () => {
    // xorshift32
    h ^= h << 13; h >>>= 0;
    h ^= h >>> 17;
    h ^= h << 5; h >>>= 0;
    return h;
  };
  const grid = Array.from({ length: SIZE }, () => Array.from({ length: SIZE }, () => (next() & 1) === 1));
  const finder = (r0: number, c0: number) => {
    for (let r = -1; r <= 7; r++)
      for (let c = -1; c <= 7; c++) {
        const rr = r0 + r, cc = c0 + c;
        if (rr < 0 || cc < 0 || rr >= SIZE || cc >= SIZE) continue;
        const edge = r === 0 || r === 6 || c === 0 || c === 6;
        const core = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        grid[rr][cc] = r >= 0 && r <= 6 && c >= 0 && c <= 6 && (edge || core);
      }
  };
  finder(0, 0);
  finder(0, SIZE - 7);
  finder(SIZE - 7, 0);
  return grid;
}

@Component({
  selector: 'ui-pseudo-qr',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg class="qr" [attr.viewBox]="'0 0 ' + size + ' ' + size" role="img" [attr.aria-label]="'Decorative code for PNR ' + pnr()" shape-rendering="crispEdges">
      @for (cell of cells(); track cell.key) { <rect [attr.x]="cell.x" [attr.y]="cell.y" width="1" height="1" /> }
    </svg>
  `,
})
export class PseudoQr {
  readonly pnr = input.required<string>();
  protected readonly size = SIZE;
  protected readonly cells = computed(() => {
    const out: { key: string; x: number; y: number }[] = [];
    pseudoQr(this.pnr()).forEach((row, y) => row.forEach((on, x) => on && out.push({ key: `${x}-${y}`, x, y })));
    return out;
  });
}
