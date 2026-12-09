import { CurrencyPipe, DatePipe, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Api } from '../core/api';
import { Auth } from '../core/auth';
import { Loadable } from '../core/loadable';
import { Booking, BookingDetail, TrackingEvent } from '../core/models';
import { Async, CellDef, Column, ConfirmDialog, Countdown, DataTable, Icon, PageHeader, PseudoQr, StatusChip, Tabs, statusLabel } from '../design-system';

export type BookingTab = 'upcoming' | 'past' | 'cancelled' | 'waitlisted';

/** Which filter tab a booking belongs to. */
export function bookingTab(b: Pick<Booking, 'bookingStatus' | 'departureAt'>, now = Date.now()): BookingTab {
  switch (b.bookingStatus) {
    case 'WAITLISTED': return 'waitlisted';
    case 'CANCELLED': case 'FAILED': case 'EXPIRED': return 'cancelled';
    default: return new Date(b.departureAt).getTime() >= now ? 'upcoming' : 'past';
  }
}

@Component({
  imports: [NgTemplateOutlet, DatePipe, CurrencyPipe, RouterLink, PageHeader, Tabs, Async, DataTable, CellDef, StatusChip, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-page-header [title]="managed() ? 'All bookings' : 'My bookings'"
      [description]="managed() ? 'Every booking within your access scope.' : 'Your tickets, holds and waiting list entries.'"
      [crumbs]="[{ label: 'Home', link: '/' }, { label: managed() ? 'All bookings' : 'My bookings' }]">
      <a actions class="btn btn-primary" routerLink="/"><ui-icon name="search" />Search trains</a>
    </ui-page-header>

    @if (managed()) {
      <ui-async [state]="data.state()" [error]="data.error()" (retry)="data.load()" emptyIcon="ticket" emptyTitle="No bookings yet">
        <ng-container *ngTemplateOutlet="table; context: { $implicit: data.data() ?? [] }" />
      </ui-async>
    } @else {
      <ui-tabs [tabs]="tabDefs()" [selected]="activeTab()" (selectedChange)="setTab($event)" label="Booking filters">
        <ui-async [state]="data.state() === 'ready' && filtered().length === 0 ? 'empty' : data.state()" [error]="data.error()" (retry)="data.load()"
          emptyIcon="ticket" [emptyTitle]="empty().title" [emptyText]="empty().text">
          <a emptyAction class="btn btn-primary" routerLink="/">Search trains</a>
          <ng-container *ngTemplateOutlet="table; context: { $implicit: filtered() }" />
        </ui-async>
      </ui-tabs>
    }

    <ng-template #table let-rows>
      <ui-data-table [columns]="columns" [rows]="rows" caption="Bookings" [searchable]="true" [pageSize]="10" [defaultSort]="{ key: 'departureAt', dir: managed() || activeTab() === 'past' ? 'desc' : 'asc' }">
        <ng-template uiCell="pnr" let-b><a class="pnr" style="font-size:var(--text-md)" [routerLink]="['/bookings', b.bookingId]">{{ b.pnr }}</a></ng-template>
        <ng-template uiCell="train" let-b>{{ b.trainNumber }} {{ b.trainName }}</ng-template>
        <ng-template uiCell="journey" let-b>{{ b.sourceStation }} <span class="muted">to</span> {{ b.destinationStation }}</ng-template>
        <ng-template uiCell="departureAt" let-b><time [attr.datetime]="b.departureAt">{{ b.departureAt | date: 'd MMM y, HH:mm' }}</time></ng-template>
        <ng-template uiCell="totalFare" let-b>{{ b.totalFare | currency: 'INR' }}</ng-template>
        <ng-template uiCell="bookingStatus" let-b><ui-status-chip [status]="b.bookingStatus" /></ng-template>
      </ui-data-table>
    </ng-template>
  `,
})
export class BookingListPage {
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  readonly managed = input<boolean | undefined>(false);
  readonly tab = input<string | undefined>();
  protected readonly data = new Loadable<Booking[]>(() => this.api.get<Booking[]>(this.managed() ? '/api/bookings' : '/api/bookings/my', { quiet: true }));
  protected readonly columns: Column<Booking>[] = [
    { key: 'pnr', label: 'PNR' },
    { key: 'train', label: 'Train', value: (b) => `${b.trainNumber} ${b.trainName}` },
    { key: 'journey', label: 'Journey', value: (b) => `${b.sourceStation} ${b.destinationStation}` },
    { key: 'departureAt', label: 'Departure' },
    { key: 'totalFare', label: 'Fare', numeric: true },
    { key: 'bookingStatus', label: 'Status', value: (b) => statusLabel(b.bookingStatus) },
  ];
  protected readonly activeTab = computed<BookingTab>(() => {
    const t = this.tab();
    return t === 'past' || t === 'cancelled' || t === 'waitlisted' ? t : 'upcoming';
  });
  protected readonly filtered = computed(() => (this.data.data() ?? []).filter((b) => bookingTab(b) === this.activeTab()));
  protected readonly tabDefs = computed(() => {
    const all = this.data.data() ?? [];
    const count = (t: BookingTab) => all.filter((b) => bookingTab(b) === t).length;
    return (['upcoming', 'past', 'cancelled', 'waitlisted'] as BookingTab[]).map((id) => ({
      id, label: id.charAt(0).toUpperCase() + id.slice(1), count: this.data.data() ? count(id) : undefined,
    }));
  });
  protected readonly empty = computed(() => {
    const t = this.activeTab();
    return {
      upcoming: { title: 'No upcoming journeys', text: 'Search for a train to plan your next trip.' },
      past: { title: 'No past journeys', text: 'Completed journeys appear here.' },
      cancelled: { title: 'Nothing cancelled', text: 'Cancelled, failed and expired bookings appear here.' },
      waitlisted: { title: 'No waiting list entries', text: 'When a train is full you can join the waiting list.' },
    }[t];
  });

  constructor() {
    effect(() => {
      this.managed();
      untracked(() => void this.data.load());
    });
  }

  protected setTab(id: string) {
    void this.router.navigate([], { queryParams: { tab: id }, queryParamsHandling: 'merge' });
  }
}

@Component({
  imports: [DatePipe, CurrencyPipe, FormsModule, RouterLink, PageHeader, Async, StatusChip, PseudoQr, ConfirmDialog, Icon, Countdown],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-page-header title="Ticket" [crumbs]="[{ label: 'My bookings', link: '/bookings' }, { label: detail.data()?.booking?.pnr ?? 'Ticket' }]">
      <div actions class="cluster">
        @if (detail.data(); as d) {
          @if (d.booking.bookingStatus === 'PENDING' && d.ownedByCaller) {
            <a class="btn btn-primary" [routerLink]="['/book']" [queryParams]="{ bookingId: d.booking.bookingId }">Pay now</a>
          }
          @if (printable()) { <button type="button" class="btn btn-secondary" (click)="print()"><ui-icon name="printer" />Print or save as PDF</button> }
          @if (cancellable() && auth.can('BOOKING_CANCEL')) {
            <button type="button" class="btn btn-danger-outline" (click)="askCancel(false)">Cancel booking</button>
          }
        }
      </div>
    </ui-page-header>

    <ui-async [state]="detail.state()" [error]="detail.error()" (retry)="reload()" skeletonVariant="block" [skeletonCount]="3">
      @if (detail.data(); as d) {
        <div class="stack">
          <article class="card ticket" [attr.aria-label]="'E-ticket for PNR ' + d.booking.pnr">
            <div class="ticket-head">
              <div>
                <div class="muted" style="font-size:var(--text-sm)">PNR number</div>
                <div class="pnr" data-testid="pnr">{{ d.booking.pnr }}</div>
                <div style="margin-top:var(--space-2)"><ui-status-chip [status]="d.booking.bookingStatus" /></div>
              </div>
              <ui-pseudo-qr [pnr]="d.booking.pnr" />
            </div>
            <div class="card-pad stack">
              <div class="route">
                <div><div class="muted" style="font-size:var(--text-xs)">From</div><div class="stn">{{ d.booking.sourceStation }}</div></div>
                <ui-icon name="arrow-right" />
                <div style="text-align:right"><div class="muted" style="font-size:var(--text-xs)">To</div><div class="stn">{{ d.booking.destinationStation }}</div></div>
              </div>
              <dl class="kv" style="grid-template-columns:repeat(auto-fit,minmax(10rem,1fr));gap:var(--space-3)">
                <div><dt>Train</dt><dd style="text-align:left">{{ d.booking.trainNumber }} {{ d.booking.trainName }}</dd></div>
                <div><dt>Departure</dt><dd style="text-align:left">{{ d.booking.departureAt | date: 'EEE, d MMM y, HH:mm' }}</dd></div>
                <div><dt>Class</dt><dd style="text-align:left">{{ d.booking.travelClass }}@if (d.booking.quota && d.booking.quota !== 'GENERAL') { ({{ d.booking.quota }}) }</dd></div>
                <div><dt>Total fare</dt><dd style="text-align:left">{{ d.booking.totalFare | currency: 'INR' }}</dd></div>
                <div><dt>Payment</dt><dd style="text-align:left">{{ d.booking.paymentStatus }}</dd></div>
              </dl>

              @if (d.booking.bookingStatus === 'WAITLISTED') {
                <div class="alert alert-info" role="status"><ui-icon name="clock" />You are number {{ d.booking.waitlistPosition ?? '-' }} on the waiting list. When a seat frees up you are notified and the booking moves to a payment hold.</div>
              }
              @if (d.booking.bookingStatus === 'PENDING' && d.ownedByCaller && d.booking.holdExpiresAt) {
                <div class="no-print"><ui-countdown [until]="d.booking.holdExpiresAt" (expired)="reload()" /></div>
              }
              @if (d.booking.refundStatus) {
                <div class="alert alert-success"><ui-icon name="info" />Refund {{ d.booking.refundAmount | currency: 'INR' }}: {{ d.booking.refundStatus }}</div>
              }

              <div class="table-wrap">
                <table class="table stackable">
                  <caption class="sr-only">Passengers</caption>
                  <thead><tr>
                    @if (canPartial()) { <th scope="col"><span class="sr-only">Select to cancel</span></th> }
                    <th scope="col">Passenger</th><th scope="col">Age</th><th scope="col">Gender</th><th scope="col">Seat</th><th scope="col">Berth</th><th scope="col" class="num">Fare</th><th scope="col">Status</th>
                  </tr></thead>
                  <tbody>
                    @for (p of d.passengers; track p.passengerId) {
                      <tr>
                        @if (canPartial()) {
                          <td data-label="">
                            @if (p.passengerStatus === 'CONFIRMED') {
                              <label class="check no-print"><input type="checkbox" [checked]="selected().has(p.passengerId)" (change)="toggle(p.passengerId)" /><span class="sr-only">Cancel {{ p.passengerName }}</span></label>
                            }
                          </td>
                        }
                        <td data-label="Passenger"><strong>{{ p.passengerName }}</strong></td>
                        <td data-label="Age" class="num">{{ p.age }}</td>
                        <td data-label="Gender">{{ p.gender }}</td>
                        <td data-label="Seat" class="num">@if (p.coachNumber) { {{ p.coachNumber }}-{{ p.seatNumber }} } @else { <span class="muted">Not assigned</span> }</td>
                        <td data-label="Berth">{{ p.berthType ?? '-' }}</td>
                        <td data-label="Fare" class="num">{{ p.fare | currency: 'INR' }}</td>
                        <td data-label="Status"><ui-status-chip [status]="p.passengerStatus" /></td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
              @if (canPartial() && auth.can('BOOKING_CANCEL')) {
                <div class="cluster no-print">
                  <button type="button" class="btn btn-danger-outline" [disabled]="!selected().size" (click)="askCancel(true)">Cancel {{ selected().size || '' }} selected passenger{{ selected().size === 1 ? '' : 's' }}</button>
                  <span class="muted" style="font-size:var(--text-sm)">Tick passengers to cancel only them. A cancellation charge may apply.</span>
                </div>
              }
            </div>
          </article>

          <section class="card card-pad no-print" aria-labelledby="tl">
            <h2 id="tl" class="card-title">Booking timeline</h2>
            <ui-async [state]="tracking.state()" [error]="tracking.error()" (retry)="tracking.load()" emptyIcon="clock" emptyTitle="No events yet" skeletonVariant="lines" [skeletonCount]="3">
              <ol class="timeline">
                @for (ev of tracking.data(); track $index) {
                  <li><strong>{{ label(ev.eventType) }}</strong><div class="when"><time [attr.datetime]="ev.at">{{ ev.at | date: 'd MMM y, HH:mm' }}</time></div>@if (ev.detail) { <div class="muted">{{ ev.detail }}</div> }</li>
                }
              </ol>
            </ui-async>
          </section>
        </div>

        <ui-confirm-dialog [open]="confirmOpen()" tone="danger" [busy]="busy()" cancelLabel="Keep booking"
          [title]="partial() ? 'Cancel ' + selected().size + ' passenger(s)?' : 'Cancel this booking?'"
          [message]="partial() ? 'Only the selected passengers are cancelled. A cancellation charge may apply and the refund is calculated by the server.' : 'All passengers are cancelled and the seats are released. A cancellation charge may apply.'"
          [confirmLabel]="partial() ? 'Cancel selected' : 'Cancel booking'" (confirmed)="doCancel()" (cancelled)="confirmOpen.set(false)">
          <label class="field"><span class="field-label">Reason (optional)</span><textarea class="textarea input" rows="2" maxlength="200" name="reason" [(ngModel)]="reason"></textarea></label>
        </ui-confirm-dialog>
      }
    </ui-async>
  `,
})
export class TicketPage {
  private readonly api = inject(Api);
  protected readonly auth = inject(Auth);
  readonly id = input.required<string>();
  protected readonly detail = new Loadable<BookingDetail>(() => this.api.get<BookingDetail>(`/api/bookings/${this.id()}`, { quiet: true }));
  protected readonly tracking = new Loadable<TrackingEvent[]>(() => this.api.get<TrackingEvent[]>(`/api/bookings/${this.id()}/tracking`, { quiet: true }));
  protected readonly selected = signal<ReadonlySet<number>>(new Set());
  protected readonly confirmOpen = signal(false);
  protected readonly partial = signal(false);
  protected readonly busy = signal(false);
  protected reason = '';
  protected readonly status = computed(() => this.detail.data()?.booking.bookingStatus);
  protected readonly printable = computed(() => ['CONFIRMED', 'PARTIALLY_CANCELLED'].includes(this.status() ?? ''));
  protected readonly cancellable = computed(() => ['PENDING', 'CONFIRMED', 'PARTIALLY_CANCELLED', 'WAITLISTED'].includes(this.status() ?? ''));
  protected readonly canPartial = computed(() => ['CONFIRMED', 'PARTIALLY_CANCELLED'].includes(this.status() ?? '') && (this.detail.data()?.passengers.filter((p) => p.passengerStatus === 'CONFIRMED').length ?? 0) > 0);

  constructor() {
    effect(() => {
      this.id();
      untracked(() => this.reload());
    });
  }

  protected label = statusLabel;

  protected reload() {
    this.selected.set(new Set());
    void this.detail.load();
    void this.tracking.load();
  }

  protected toggle(id: number) {
    this.selected.update((s) => {
      const next = new Set(s);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  protected print() {
    window.print();
  }

  protected askCancel(partial: boolean) {
    this.partial.set(partial);
    this.confirmOpen.set(true);
  }

  protected async doCancel() {
    const d = this.detail.data()!;
    const confirmed = d.passengers.filter((p) => p.passengerStatus === 'CONFIRMED').map((p) => p.passengerId);
    const ids = this.partial() ? [...this.selected()] : [];
    // Selecting everyone is the same as cancelling the booking.
    const body: { reason?: string; passengerIds?: number[] } = { reason: this.reason.trim() || undefined };
    if (this.partial() && ids.length && ids.length < confirmed.length) body.passengerIds = ids;
    this.busy.set(true);
    try {
      this.detail.data.set(await this.api.change<BookingDetail>('POST', `/api/bookings/${d.booking.bookingId}/cancel`, body));
      this.selected.set(new Set());
      this.confirmOpen.set(false);
      this.reason = '';
      void this.tracking.load();
    } catch { /* toast shows the server message */ } finally {
      this.busy.set(false);
    }
  }
}


