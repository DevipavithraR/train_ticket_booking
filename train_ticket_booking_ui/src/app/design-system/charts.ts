import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export interface Point { label: string; value: number; secondary?: number; }

/** Vertical bar chart (hand-written SVG). `describe` builds the tooltip / table text. */
@Component({
  selector: 'ui-bar-chart',
  imports: [DecimalPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <figure style="margin:0">
      <svg class="chart" viewBox="0 0 640 240" role="img" [attr.aria-label]="title()" preserveAspectRatio="xMidYMid meet" style="width:100%;height:auto">
        <title>{{ title() }}</title>
        @for (t of ticks(); track t.y) {
          <line class="grid-line" x1="44" [attr.x2]="620" [attr.y1]="t.y" [attr.y2]="t.y" />
          <text x="38" [attr.y]="t.y + 4" text-anchor="end">{{ t.label }}</text>
        }
        @for (b of bars(); track b.label) {
          <rect class="bar" [attr.x]="b.x" [attr.y]="b.y" [attr.width]="b.w" [attr.height]="b.h" rx="3"><title>{{ b.tip }}</title></rect>
          <text [attr.x]="b.x + b.w / 2" y="228" text-anchor="middle">{{ b.short }}</text>
        }
      </svg>
      <table class="sr-only">
        <caption>{{ title() }}</caption>
        <thead><tr><th scope="col">Day</th><th scope="col">{{ valueLabel() }}</th></tr></thead>
        <tbody>@for (p of points(); track p.label) { <tr><td>{{ p.label }}</td><td>{{ p.value | number }}</td></tr> }</tbody>
      </table>
    </figure>
  `,
})
export class BarChart {
  readonly points = input.required<Point[]>();
  readonly title = input('Bar chart');
  readonly valueLabel = input('Value');
  readonly format = input<(v: number) => string>((v) => String(v));
  protected readonly max = computed(() => niceMax(Math.max(4, ...this.points().map((p) => p.value))));
  protected readonly ticks = computed(() =>
    [0, 0.5, 1].map((f) => ({ y: 200 - f * 170, label: this.format()(Math.round(this.max() * f)) })),
  );
  protected readonly bars = computed(() => {
    const pts = this.points();
    const slot = 576 / Math.max(1, pts.length);
    return pts.map((p, i) => {
      const h = (p.value / this.max()) * 170;
      return { label: p.label, x: 48 + i * slot + slot * 0.15, w: slot * 0.7, y: 200 - h, h, short: p.label.slice(5), tip: `${p.label}: ${this.format()(p.value)}` };
    });
  });
}

function niceMax(v: number): number {
  const pow = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / pow;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * pow;
}

/** Horizontal bars: top routes and the funnel. Value is always printed as text next to the bar. */
@Component({
  selector: 'ui-hbars',
  imports: [DecimalPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="stack-sm" role="list" [attr.aria-label]="title()">
      @for (p of points(); track p.label) {
        <div class="hbar" role="listitem" [attr.title]="p.label + ': ' + p.value">
          <span>{{ p.label }}</span>
          <span class="track" aria-hidden="true"><span class="fill" [style.width.%]="(p.value / max()) * 100" [style.background]="p.color ?? null" style="display:block"></span></span>
          <span class="val">{{ p.value | number }}</span>
        </div>
      }
    </div>
  `,
})
export class HBars {
  readonly points = input.required<(Point & { color?: string })[]>();
  readonly title = input('Bars');
  protected readonly max = computed(() => Math.max(1, ...this.points().map((p) => p.value)));
}

