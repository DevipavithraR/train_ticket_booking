import { CurrencyPipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../core/api';
import { Loadable } from '../core/loadable';
import { Dashboard } from '../core/models';
import { Async, BarChart, Card, HBars, Icon, PageHeader } from '../design-system';

@Component({
  imports: [CurrencyPipe, DecimalPipe, RouterLink, PageHeader, Async, Card, BarChart, HBars, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-page-header title="Dashboard" description="Bookings, revenue and demand over the last 14 days." [crumbs]="[{ label: 'Operations' }, { label: 'Dashboard' }]">
      <div actions class="cluster">
        <button type="button" class="btn btn-secondary" (click)="data.load()"><ui-icon name="refresh" />Refresh</button>
        <a class="btn btn-secondary" href="/api/reports/export" download="bookings.csv"><ui-icon name="download" />Export CSV</a>
      </div>
    </ui-page-header>
    <ui-async [state]="data.state()" [error]="data.error()" (retry)="data.load()" skeletonVariant="block" [skeletonCount]="3">
      @if (data.data(); as d) {
        <div class="stack">
          <div class="grid-4" role="list">
            <div class="card card-pad kpi" role="listitem"><span class="kpi-value">{{ totalBookings() | number }}</span><span class="kpi-label">Bookings, 14 days</span></div>
            <div class="card card-pad kpi" role="listitem"><span class="kpi-value">{{ totalRevenue() | currency: 'INR' : 'symbol' : '1.0-0' }}</span><span class="kpi-label">Revenue, 14 days</span></div>
            <div class="card card-pad kpi" role="listitem"><span class="kpi-value">{{ d.openWaitlist | number }}</span><span class="kpi-label">Open waiting list entries</span></div>
            <div class="card card-pad kpi" role="listitem">
              <span class="kpi-value" [style.color]="d.deadEvents ? 'var(--danger-fg)' : null">{{ d.deadEvents | number }}</span>
              <span class="kpi-label">Failed events @if (d.deadEvents) { <a routerLink="/manage/outbox">Review</a> }</span>
            </div>
          </div>
          <div class="grid-2">
            <ui-card title="Bookings per day"><ui-bar-chart [points]="bookingPoints()" title="Bookings per day, last 14 days" valueLabel="Bookings" /></ui-card>
            <ui-card title="Revenue per day"><ui-bar-chart [points]="revenuePoints()" title="Revenue per day in rupees, last 14 days" valueLabel="Revenue (INR)" [format]="money" /></ui-card>
            <ui-card title="Top routes"><ui-hbars [points]="routes()" title="Top routes by passengers" />
              @if (!d.topRoutes.length) { <p class="muted">No bookings yet.</p> }</ui-card>
            <ui-card title="Booking funnel"><ui-hbars [points]="funnel()" title="Booking funnel" /></ui-card>
          </div>
        </div>
      }
    </ui-async>
  `,
})
export class DashboardPage {
  private readonly api = inject(Api);
  protected readonly data = new Loadable<Dashboard>(() => this.api.get<Dashboard>('/api/reports/dashboard', { quiet: true }));
  protected readonly money = (v: number) => (v >= 1000 ? `${Math.round(v / 100) / 10}k` : String(v));
  protected readonly totalBookings = computed(() => (this.data.data()?.daily ?? []).reduce((a, d) => a + d.bookings, 0));
  protected readonly totalRevenue = computed(() => (this.data.data()?.daily ?? []).reduce((a, d) => a + d.revenue, 0));
  protected readonly bookingPoints = computed(() => (this.data.data()?.daily ?? []).map((d) => ({ label: d.day, value: d.bookings })));
  protected readonly revenuePoints = computed(() => (this.data.data()?.daily ?? []).map((d) => ({ label: d.day, value: d.revenue })));
  protected readonly routes = computed(() => (this.data.data()?.topRoutes ?? []).map((r) => ({ label: r.route, value: r.passengers })));
  protected readonly funnel = computed(() => {
    const f = this.data.data()?.funnel;
    return f ? [
      { label: 'Created', value: f.created, color: 'var(--chart-1)' },
      { label: 'Confirmed', value: f.confirmed, color: 'var(--chart-2)' },
      { label: 'Waitlisted', value: f.waitlisted, color: 'var(--chart-5)' },
      { label: 'Cancelled', value: f.cancelled, color: 'var(--chart-3)' },
      { label: 'Expired or failed', value: f.expiredOrFailed, color: 'var(--chart-4)' },
    ] : [];
  });

  constructor() {
    void this.data.load();
  }
}
