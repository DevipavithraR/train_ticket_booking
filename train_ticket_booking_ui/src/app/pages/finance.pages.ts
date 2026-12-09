import { CurrencyPipe, DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../core/api';
import { Auth } from '../core/auth';
import { Loadable } from '../core/loadable';
import { Refund, Report } from '../core/models';
import { Async, Card, CellDef, Column, DataTable, Icon, PageHeader, StatusChip } from '../design-system';

@Component({
  imports: [CurrencyPipe, PageHeader, Async, DataTable, CellDef, Card, StatusChip],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-page-header title="Refunds" description="Refunds raised by cancellations, waiting to be processed or already paid." [crumbs]="[{ label: 'Finance' }, { label: 'Refunds' }]" />
    <ui-card>
      <ui-async [state]="data.state()" [error]="data.error()" (retry)="data.load()" emptyIcon="refresh" emptyTitle="No refunds" emptyText="Refunds appear here when a paid booking is cancelled.">
        <ui-data-table [columns]="columns" [rows]="data.data() ?? []" caption="Refunds" [searchable]="true" [pageSize]="10">
          <ng-template uiCell="pnr" let-r><span class="pnr" style="font-size:var(--text-md)">{{ r.pnr }}</span></ng-template>
          <ng-template uiCell="amount" let-r>{{ r.amount | currency: 'INR' }}</ng-template>
          <ng-template uiCell="refundAmount" let-r>{{ r.refundAmount | currency: 'INR' }}</ng-template>
          <ng-template uiCell="refundStatus" let-r><ui-status-chip [status]="r.refundStatus" /></ng-template>
          <ng-template uiCell="actions" let-r>@if (r.refundStatus === 'PENDING' && auth.can('REFUND_PROCESS')) { <button type="button" class="btn btn-primary btn-sm" [attr.aria-label]="'Process refund for ' + r.pnr" (click)="process(r.refundId)">Process</button> }</ng-template>
        </ui-data-table>
      </ui-async>
    </ui-card>
  `,
})
export class RefundsPage {
  private readonly api = inject(Api);
  protected readonly auth = inject(Auth);
  protected readonly data = new Loadable<Refund[]>(() => this.api.get<Refund[]>('/api/refunds', { quiet: true }));
  protected readonly columns: Column<Refund>[] = [
    { key: 'pnr', label: 'PNR' }, { key: 'amount', label: 'Paid', numeric: true }, { key: 'refundAmount', label: 'Refund', numeric: true },
    { key: 'refundStatus', label: 'Status' }, { key: 'actions', label: '', sortable: false },
  ];

  constructor() {
    void this.data.load();
  }

  protected async process(id: number) {
    try {
      await this.api.change('POST', `/api/refunds/${id}/process`);
      await this.data.load();
    } catch { /* toast */ }
  }
}

@Component({
  imports: [CurrencyPipe, DatePipe, RouterLink, PageHeader, Async, DataTable, CellDef, Card, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-page-header title="Reports" description="Totals and seat occupancy across train runs." [crumbs]="[{ label: 'Finance' }, { label: 'Reports' }]">
      <div actions class="cluster">
        <a class="btn btn-secondary" routerLink="/manage/dashboard"><ui-icon name="dashboard" />Dashboard</a>
        <!-- A plain link so the browser downloads the CSV with the session cookie. -->
        <a class="btn btn-primary" href="/api/reports/export" download="bookings.csv"><ui-icon name="download" />Export CSV</a>
      </div>
    </ui-page-header>
    <ui-async [state]="data.state()" [error]="data.error()" (retry)="data.load()" skeletonVariant="block" [skeletonCount]="2">
      @if (data.data(); as r) {
        <div class="stack">
          <div class="grid-4" role="list">
            <div class="card card-pad kpi" role="listitem"><span class="kpi-value">{{ r.totals.confirmedBookings }}</span><span class="kpi-label">Confirmed bookings</span></div>
            <div class="card card-pad kpi" role="listitem"><span class="kpi-value">{{ r.totals.cancelledBookings }}</span><span class="kpi-label">Cancelled bookings</span></div>
            <div class="card card-pad kpi" role="listitem"><span class="kpi-value">{{ r.totals.grossRevenue | currency: 'INR' : 'symbol' : '1.0-0' }}</span><span class="kpi-label">Gross payments</span></div>
            <div class="card card-pad kpi" role="listitem"><span class="kpi-value">{{ r.totals.refundedAmount | currency: 'INR' : 'symbol' : '1.0-0' }}</span><span class="kpi-label">Refunded, {{ r.totals.pendingRefunds | currency: 'INR' : 'symbol' : '1.0-0' }} pending</span></div>
          </div>
          <ui-card title="Occupancy by train run">
            <p class="muted">Passengers can exceed seats because one seat is reused on different segments.</p>
            <ui-data-table [columns]="columns" [rows]="r.occupancy" caption="Occupancy by train run" [pageSize]="10" [defaultSort]="{ key: 'journeyDate', dir: 'desc' }">
              <ng-template uiCell="journeyDate" let-o><time [attr.datetime]="o.journeyDate">{{ o.journeyDate | date: 'd MMM y' }}</time></ng-template>
            </ui-data-table>
            @if (!r.occupancy.length) { <p class="muted">No confirmed bookings yet.</p> }
          </ui-card>
        </div>
      }
    </ui-async>
  `,
})
export class ReportsPage {
  private readonly api = inject(Api);
  protected readonly data = new Loadable<Report>(() => this.api.get<Report>('/api/reports/summary', { quiet: true }));
  protected readonly columns: Column<Report['occupancy'][number]>[] = [
    { key: 'journeyDate', label: 'Date' }, { key: 'train', label: 'Train', value: (o) => `${o.trainNumber} ${o.trainName}` },
    { key: 'passengers', label: 'Passengers', numeric: true }, { key: 'totalSeats', label: 'Seats', numeric: true },
  ];

  constructor() {
    void this.data.load();
  }
}
