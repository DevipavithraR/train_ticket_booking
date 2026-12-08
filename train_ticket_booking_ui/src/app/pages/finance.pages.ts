import { CurrencyPipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { Api } from '../core/api';
import { Auth } from '../core/auth';
import { Refund, Report } from '../core/models';

@Component({
  imports: [CurrencyPipe],
  template: `
    <div class="card table-wrap">
      <h1>Refunds</h1>
      <table>
        <thead><tr><th>PNR</th><th>Paid</th><th>Refund</th><th>Status</th><th></th></tr></thead>
        <tbody>
          @for (r of refunds(); track r.refundId) {
            <tr><td>{{ r.pnr }}</td><td>{{ r.amount | currency: 'INR' }}</td><td>{{ r.refundAmount | currency: 'INR' }}</td><td>{{ r.refundStatus }}</td>
              <td>@if (r.refundStatus === 'PENDING' && auth.can('REFUND_PROCESS')) { <button (click)="process(r.refundId)">Process</button> }</td></tr>
          } @empty {
            <tr><td colspan="5" class="muted">No refunds.</td></tr>
          }
        </tbody>
      </table>
    </div>
  `,
})
export class RefundsPage implements OnInit {
  private readonly api = inject(Api);
  protected readonly auth = inject(Auth);
  readonly refunds = signal<Refund[]>([]);

  async ngOnInit() {
    this.refunds.set(await this.api.get<Refund[]>('/api/refunds'));
  }

  async process(id: number) {
    await this.api.change('POST', `/api/refunds/${id}/process`);
    await this.ngOnInit();
  }
}

@Component({
  imports: [CurrencyPipe],
  template: `
    @if (report(); as r) {
      <div class="card">
        <h1>Summary</h1>
        <p>Confirmed bookings: <strong>{{ r.totals.confirmedBookings }}</strong><br />
          Cancelled bookings: <strong>{{ r.totals.cancelledBookings }}</strong><br />
          Gross payments: <strong>{{ r.totals.grossRevenue | currency: 'INR' }}</strong><br />
          Refunded: <strong>{{ r.totals.refundedAmount | currency: 'INR' }}</strong><br />
          Refunds pending: <strong>{{ r.totals.pendingRefunds | currency: 'INR' }}</strong></p>
      </div>
      <div class="card table-wrap">
        <h2>Occupancy by train run</h2>
        <p class="muted">Passengers can exceed seats because one seat is reused on different segments.</p>
        <table>
          <thead><tr><th>Date</th><th>Train</th><th>Passengers</th><th>Seats</th></tr></thead>
          <tbody>
            @for (o of r.occupancy; track $index) {
              <tr><td>{{ o.journeyDate }}</td><td>{{ o.trainNumber }} {{ o.trainName }}</td><td>{{ o.passengers }}</td><td>{{ o.totalSeats }}</td></tr>
            } @empty {
              <tr><td colspan="4" class="muted">No confirmed bookings yet.</td></tr>
            }
          </tbody>
        </table>
      </div>
    }
  `,
})
export class ReportsPage implements OnInit {
  private readonly api = inject(Api);
  readonly report = signal<Report | null>(null);

  async ngOnInit() {
    this.report.set(await this.api.get<Report>('/api/reports/summary'));
  }
}
