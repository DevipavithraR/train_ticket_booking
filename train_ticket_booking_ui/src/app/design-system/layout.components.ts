import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Icon } from './icon';
import { ViewState } from '../core/loadable';

@Component({
  selector: 'ui-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="card card-pad" [attr.aria-label]="title() || null">
      @if (title()) { <h2 class="card-title">{{ title() }}</h2> }
      <ng-content />
    </section>
  `,
})
export class Card {
  readonly title = input('');
}

export interface Crumb { label: string; link?: string | unknown[]; }

@Component({
  selector: 'ui-page-header',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="page-header">
      <div>
        @if (crumbs().length) {
          <nav class="breadcrumbs" aria-label="Breadcrumb">
            <ol>
              @for (c of crumbs(); track c.label; let last = $last) {
                <li [attr.aria-current]="last ? 'page' : null">
                  @if (c.link && !last) { <a [routerLink]="c.link">{{ c.label }}</a> } @else { {{ c.label }} }
                </li>
              }
            </ol>
          </nav>
        }
        <h1 id="page-title" tabindex="-1">{{ title() }}</h1>
        @if (description()) { <p class="desc">{{ description() }}</p> }
      </div>
      <div class="cluster no-print"><ng-content select="[actions]" /></div>
    </header>
  `,
})
export class PageHeader {
  readonly title = input.required<string>();
  readonly description = input('');
  readonly crumbs = input<Crumb[]>([]);
}

@Component({
  selector: 'ui-empty-state',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="empty" [class.is-error]="tone() === 'error'">
      <ui-icon [name]="icon()" />
      <h3>{{ title() }}</h3>
      @if (text()) { <p>{{ text() }}</p> }
      <div class="cluster"><ng-content /></div>
    </div>
  `,
})
export class EmptyState {
  readonly icon = input('inbox');
  readonly title = input.required<string>();
  readonly text = input('');
  readonly tone = input<'normal' | 'error'>('normal');
}

@Component({
  selector: 'ui-skeleton',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="stack-sm" aria-hidden="true">
      @for (n of rows(); track n) {
        <span class="skeleton" [class.skeleton-lg]="variant() === 'rows'" [class.skeleton-block]="variant() === 'block'" [style.width.%]="n === count() ? 60 : 100"></span>
      }
    </div>
  `,
})
export class Skeleton {
  readonly count = input(3);
  readonly variant = input<'lines' | 'rows' | 'block'>('lines');
  protected readonly rows = computed(() => Array.from({ length: this.count() }, (_, i) => i + 1));
}

/** One wrapper for the four screen states: loading (skeleton), error (retry), empty, ready (content). */
@Component({
  selector: 'ui-async',
  imports: [EmptyState, Skeleton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @switch (state()) {
      @case ('loading') {
        <div role="status" aria-busy="true"><span class="sr-only">Loading</span><ui-skeleton [count]="skeletonCount()" [variant]="skeletonVariant()" /></div>
      }
      @case ('error') {
        <ui-empty-state icon="alert" tone="error" title="This could not be loaded" [text]="error() ?? ''">
          <button type="button" class="btn btn-secondary" (click)="retry.emit()">Try again</button>
        </ui-empty-state>
      }
      @case ('empty') {
        <ui-empty-state [icon]="emptyIcon()" [title]="emptyTitle()" [text]="emptyText()"><ng-content select="[emptyAction]" /></ui-empty-state>
      }
      @default { <ng-content /> }
    }
  `,
})
export class Async {
  readonly state = input.required<ViewState>();
  readonly error = input<string | null>(null);
  readonly emptyTitle = input('Nothing here yet');
  readonly emptyText = input('');
  readonly emptyIcon = input('inbox');
  readonly skeletonCount = input(4);
  readonly skeletonVariant = input<'lines' | 'rows' | 'block'>('rows');
  readonly retry = output<void>();
}

@Component({
  selector: 'ui-stepper',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav aria-label="Booking progress">
      <ol class="stepper">
        @for (s of steps(); track s; let i = $index) {
          <li class="step" [class.is-done]="i < current()" [class.is-current]="i === current()" [attr.aria-current]="i === current() ? 'step' : null">
            <span class="step-dot">@if (i < current()) { <ui-icon name="check" /> } @else { {{ i + 1 }} }</span>
            <span class="step-label">{{ s }}@if (i < current()) { <span class="sr-only"> (completed)</span> }</span>
          </li>
        }
      </ol>
    </nav>
  `,
})
export class Stepper {
  readonly steps = input<string[]>([]);
  readonly current = input(0);
}
