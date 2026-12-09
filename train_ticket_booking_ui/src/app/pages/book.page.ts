import { CurrencyPipe, DatePipe, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Api, Notice, errorMessage, httpStatus } from '../core/api';
import { Auth } from '../core/auth';
import { BookingDetail, Gender, Quote, Quota, SavedPassenger, SeatView } from '../core/models';
import { Async, Card, Countdown, EmptyState, Icon, PageHeader, StatusChip, Stepper } from '../design-system';
import { ViewState } from '../core/loadable';

interface PassengerForm { name: string; age: number | null; gender: Gender; berthPreference: string; }

const STEPS = ['Search', 'Passengers', 'Payment', 'Ticket'];

/** Berth choices depend on the class: chair car has seats, sleeper classes have berths. */
export function berthOptions(travelClass: string): string[] {
  return travelClass === 'CC' ? ['WINDOW', 'MIDDLE', 'AISLE'] : ['LOWER', 'MIDDLE', 'UPPER', 'SIDE_LOWER', 'SIDE_UPPER'];
}

@Component({
  imports: [NgTemplateOutlet, FormsModule, RouterLink, DatePipe, CurrencyPipe, Stepper, PageHeader, Countdown, StatusChip, Icon, Async, EmptyState, Card],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-page-header title="Book tickets" [crumbs]="[{ label: 'Search', link: '/' }, { label: 'Book' }]"
      [description]="train() ? train() + ', ' + travelClass() + ', ' + (date() | date: 'EEE, d MMM y') : ''" />
    <ui-stepper [steps]="steps" [current]="stepIndex()" />

    @if (!bookingId() && !trainId()) {
      <div class="card card-pad"><ui-empty-state icon="train" title="No journey selected" text="Choose a train and class from the search results to start a booking.">
        <a class="btn btn-primary" routerLink="/">Search trains</a></ui-empty-state></div>
    } @else if (!bookingId()) {
      <!-- STEP 2: passengers -->
      <form class="grid book-grid" #form="ngForm" (ngSubmit)="submit(false)" novalidate>
        <div class="stack">
          <ui-card title="Journey">
            <p class="cluster" style="margin:0"><strong>{{ from() }}</strong><ui-icon name="arrow-right" /><strong>{{ to() }}</strong></p>
            <p class="muted num" style="margin:var(--space-1) 0 0">@if (dep()) { Departs {{ dep() | date: 'HH:mm' }}, } class {{ travelClass() }}</p>
            <div class="cluster" style="margin-top:var(--space-3)">
              <button type="button" class="btn btn-secondary btn-sm" [attr.aria-expanded]="showSeats()" (click)="toggleSeats()">{{ showSeats() ? 'Hide' : 'Show' }} seat availability</button>
            </div>
            @if (showSeats()) {
              <div style="margin-top:var(--space-3)">
                <ui-async [state]="seatState()" [error]="seatError()" (retry)="loadSeats()" emptyTitle="No seats listed" skeletonVariant="lines" [skeletonCount]="3">
                  <p class="muted" role="status">{{ freeSeats() }} of {{ seats().length }} seats free on your stretch. The system assigns seats when you book.</p>
                  @for (c of coaches(); track c.coach) {
                    <div class="seat-coach">
                      <h3 style="font-size:var(--text-sm);margin-bottom:var(--space-1)">Coach {{ c.coach }}</h3>
                      <div class="seats" role="list">
                        @for (s of c.seats; track s.seatId) {
                          <span class="seat" role="listitem" [class.free]="s.available" [class.taken]="!s.available" [attr.title]="s.seatNumber + ' ' + s.berthType + (s.available ? ' free' : ' taken')"
                            [attr.aria-label]="'Seat ' + s.seatNumber + ', ' + s.berthType + ', ' + (s.available ? 'free' : 'taken')">{{ s.seatNumber }}</span>
                        }
                      </div>
                    </div>
                  }
                </ui-async>
              </div>
            }
          </ui-card>

          <ui-card title="Passengers">
            @if (saved().length) {
              <label class="field" style="max-width:20rem;margin-bottom:var(--space-3)">
                <span class="field-label">Add a saved passenger</span>
                <select class="select" [ngModel]="''" name="savedPicker" (ngModelChange)="addSaved($event)">
                  <option value="">Choose...</option>
                  @for (s of saved(); track s.savedPassengerId) { <option [value]="s.savedPassengerId">{{ s.name }} ({{ s.age }}, {{ s.gender.toLowerCase() }})</option> }
                </select>
              </label>
            }
            <div class="stack">
              @for (p of passengers(); track p; let i = $index) {
                <fieldset>
                  <legend>Passenger {{ i + 1 }}</legend>
                  <div class="pax-grid">
                    <label class="field"><span class="field-label">Name <span class="req" aria-hidden="true">*</span></span>
                      <input class="input" [name]="'name' + i" required maxlength="100" autocomplete="off" #nm="ngModel" [(ngModel)]="p.name" />
                      @if (nm.touched && nm.invalid) { <span class="field-error" role="alert">Enter the name</span> }</label>
                    <label class="field"><span class="field-label">Age <span class="req" aria-hidden="true">*</span></span>
                      <input class="input" [name]="'age' + i" type="number" required min="1" max="120" #ag="ngModel" [(ngModel)]="p.age" (ngModelChange)="requote()" />
                      @if (ag.touched && ag.invalid) { <span class="field-error" role="alert">Age must be 1 to 120</span> }</label>
                    <label class="field"><span class="field-label">Gender</span>
                      <select class="select" [name]="'gender' + i" [(ngModel)]="p.gender"><option value="FEMALE">Female</option><option value="MALE">Male</option><option value="OTHER">Other</option></select></label>
                    <label class="field"><span class="field-label">Berth preference</span>
                      <select class="select" [name]="'berth' + i" [(ngModel)]="p.berthPreference">
                        <option value="">No preference</option>
                        @for (b of berths(); track b) { <option [value]="b">{{ b }}</option> }
                      </select></label>
                  </div>
                  @if (passengers().length > 1) {
                    <button type="button" class="btn btn-danger-outline btn-sm" style="margin-top:var(--space-3)" (click)="remove(i)"><ui-icon name="trash" />Remove passenger {{ i + 1 }}</button>
                  }
                </fieldset>
              }
            </div>
            <button type="button" class="btn btn-secondary" style="margin-top:var(--space-3)" [disabled]="passengers().length >= 6" (click)="add()"><ui-icon name="plus" />Add passenger</button>
            @if (passengers().length >= 6) { <span class="muted"> Up to 6 passengers per booking.</span> }
          </ui-card>
        </div>

        <aside class="stack" aria-label="Fare summary">
          <ui-card title="Quota and fare">
            <fieldset>
              <legend>Quota</legend>
              <div class="stack-sm">
                @for (q of quotas; track q.id) {
                  <label class="radio-card"><input type="radio" name="quota" [value]="q.id" [ngModel]="quota()" (ngModelChange)="setQuota($event)" /><span><strong>{{ q.label }}</strong><br /><span class="muted" style="font-size:var(--text-sm)">{{ q.hint }}</span></span></label>
                }
              </div>
            </fieldset>
            <div style="margin-top:var(--space-4)" aria-live="polite">
              @if (quoteError()) { <div class="alert alert-warning" role="alert"><ui-icon name="alert" />{{ quoteError() }}</div> }
              @else if (quote(); as q) {
                <dl class="kv">
                  <dt>Base fare</dt><dd>{{ q.perPassenger.base | currency: 'INR' }}</dd>
                  <dt>Reservation</dt><dd>{{ q.perPassenger.reservation | currency: 'INR' }}</dd>
                  <dt>Other charges</dt><dd>{{ q.perPassenger.other | currency: 'INR' }}</dd>
                  @if (q.perPassenger.quotaSurcharge) { <dt>Tatkal surcharge</dt><dd>{{ q.perPassenger.quotaSurcharge | currency: 'INR' }}</dd> }
                  <dt>Per passenger</dt><dd>{{ q.perPassenger.total | currency: 'INR' }}</dd>
                  <dt>Passengers</dt><dd>{{ q.passengers }}</dd>
                  <dt><strong>Total</strong></dt><dd style="font-size:var(--text-lg)">{{ q.total | currency: 'INR' }}</dd>
                </dl>
              } @else { <ui-async state="loading" skeletonVariant="lines" [skeletonCount]="4" /> }
            </div>
            @if (full()) {
              <div class="alert alert-warning" role="alert" style="margin-top:var(--space-4)"><ui-icon name="alert" />
                <div><strong>Not enough seats are available.</strong> You can join the waiting list. If a seat frees up you are notified and given time to pay.
                  <div style="margin-top:var(--space-2)"><button type="button" class="btn btn-secondary btn-sm" [disabled]="busy()" (click)="submit(true)">Join waiting list</button></div></div></div>
            }
            @if (problem()) { <div class="alert alert-danger" role="alert" style="margin-top:var(--space-4)"><ui-icon name="alert" />{{ problem() }}</div> }
            <button class="btn btn-primary btn-lg btn-block" style="margin-top:var(--space-4)" [disabled]="busy()">
              @if (busy()) { <span class="spinner"></span> } Hold seats and continue
            </button>
            <p class="muted" style="font-size:var(--text-xs);margin:var(--space-2) 0 0">Seats are held for a few minutes while you pay.</p>
          </ui-card>
        </aside>
      </form>
    } @else {
      <ui-async [state]="detailState()" [error]="detailError()" (retry)="loadDetail()" skeletonVariant="block" [skeletonCount]="2">
        @if (detail(); as d) {
          @switch (d.booking.bookingStatus) {
            @case ('PENDING') {
              <!-- STEP 3: payment -->
              <div class="grid book-grid">
                <ui-card title="Payment">
                  <div class="cluster" style="justify-content:space-between;margin-bottom:var(--space-4)">
                    <ui-countdown [until]="d.booking.holdExpiresAt" (expired)="onExpired()" />
                    <span class="muted">Pay before the timer ends or the seats are released.</span>
                  </div>
                  <fieldset>
                    <legend>Payment method</legend>
                    <div class="stack-sm">
                      @for (m of methods; track m.id) {
                        <label class="radio-card"><input type="radio" name="method" [value]="m.id" [(ngModel)]="method" /><span><strong>{{ m.label }}</strong><br /><span class="muted" style="font-size:var(--text-sm)">{{ m.hint }}</span></span></label>
                      }
                    </div>
                  </fieldset>
                  <label class="check" style="margin-top:var(--space-4)"><input type="checkbox" name="fail" [(ngModel)]="simulateFailure" />Simulate a failed payment (demo)</label>
                  @if (payFailure()) {
                    <div class="alert alert-danger" role="alert" style="margin-top:var(--space-4)"><ui-icon name="alert" />{{ payFailure() }}</div>
                  }
                  <div class="cluster" style="margin-top:var(--space-5)">
                    <button type="button" class="btn btn-primary btn-lg" [disabled]="busy() || holdOver()" (click)="pay()">@if (busy()) { <span class="spinner"></span> } Pay {{ d.booking.totalFare | currency: 'INR' }}</button>
                    <a class="btn btn-ghost" [routerLink]="['/bookings', d.booking.bookingId]">Pay later from My bookings</a>
                  </div>
                </ui-card>
                <ui-card title="Order summary">
                  <ng-container *ngTemplateOutlet="summary; context: { $implicit: d }" />
                </ui-card>
              </div>
            }
            @case ('WAITLISTED') {
              <div class="card card-pad stack">
                <ui-empty-state icon="clock" title="You are on the waiting list" [text]="'Position ' + (d.booking.waitlistPosition ?? '-') + '. If a seat frees up you get a notification and a short window to pay. Nothing is charged until then.'">
                  <a class="btn btn-primary" [routerLink]="['/bookings', d.booking.bookingId]">View booking</a>
                  <a class="btn btn-secondary" routerLink="/bookings" [queryParams]="{ tab: 'waitlisted' }">All waitlisted</a>
                </ui-empty-state>
                <ng-container *ngTemplateOutlet="summary; context: { $implicit: d }" />
              </div>
            }
            @case ('CONFIRMED') {
              <!-- STEP 4: ticket -->
              <div class="card card-pad stack">
                <ui-empty-state icon="check" title="Booking confirmed" text="Your e-ticket is ready. You can print it or save it as PDF.">
                  <a class="btn btn-primary" [routerLink]="['/bookings', d.booking.bookingId]">Open ticket</a>
                  <a class="btn btn-secondary" routerLink="/">Book another</a>
                </ui-empty-state>
                <ng-container *ngTemplateOutlet="summary; context: { $implicit: d }" />
              </div>
            }
            @default {
              <div class="card card-pad">
                <ui-empty-state icon="alert" tone="error" [title]="d.booking.bookingStatus === 'EXPIRED' ? 'The seat hold expired' : 'This booking did not go through'"
                  text="The seats were released and nothing was charged. Start again to pick seats.">
                  <a class="btn btn-primary" routerLink="/book" [queryParams]="retryParams()">Try again</a>
                  <a class="btn btn-secondary" routerLink="/">Back to search</a>
                </ui-empty-state>
                <p class="cluster" style="justify-content:center">PNR <span class="pnr" style="font-size:var(--text-lg)">{{ d.booking.pnr }}</span><ui-status-chip [status]="d.booking.bookingStatus" /></p>
              </div>
            }
          }
        }
      </ui-async>
    }

    <ng-template #summary let-d>
      <dl class="kv">
        <dt>PNR</dt><dd class="pnr" style="font-size:var(--text-md)">{{ d.booking.pnr }}</dd>
        <dt>Status</dt><dd><ui-status-chip [status]="d.booking.bookingStatus" /></dd>
        <dt>Train</dt><dd>{{ d.booking.trainNumber }} {{ d.booking.trainName }}</dd>
        <dt>Journey</dt><dd>{{ d.booking.sourceStation }} to {{ d.booking.destinationStation }}</dd>
        <dt>Departure</dt><dd>{{ d.booking.departureAt | date: 'd MMM y, HH:mm' }}</dd>
        <dt>Class</dt><dd>{{ d.booking.travelClass }}</dd>
        <dt>Passengers</dt><dd>{{ d.passengers.length }}</dd>
        <dt><strong>Total</strong></dt><dd>{{ d.booking.totalFare | currency: 'INR' }}</dd>
      </dl>
    </ng-template>
  `,
  styles: `
    .book-grid { grid-template-columns: 1fr; align-items: start; }
    @media (min-width: 1024px) { .book-grid { grid-template-columns: 1fr 22rem; } }
    .pax-grid { display: grid; gap: var(--space-3); grid-template-columns: 1fr; }
    @media (min-width: 640px) { .pax-grid { grid-template-columns: 2fr 1fr 1fr 1.4fr; } }
  `,
})
export class BookPage {
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  private readonly notice = inject(Notice);
  private readonly auth = inject(Auth);
  // All of the page state is in the URL so a refresh keeps the booking in progress.
  readonly trainId = input<string | undefined>();
  readonly train = input('');
  readonly source = input<string | undefined>();
  readonly destination = input<string | undefined>();
  readonly date = input<string | undefined>();
  readonly travelClass = input('');
  readonly from = input('');
  readonly to = input('');
  readonly dep = input<string | undefined>();
  readonly arr = input<string | undefined>();
  readonly bookingId = input<string | undefined>();

  protected readonly steps = STEPS;
  protected readonly quotas: { id: Quota; label: string; hint: string }[] = [
    { id: 'GENERAL', label: 'General', hint: 'Standard fare' },
    { id: 'TATKAL', label: 'Tatkal', hint: 'Last-minute quota, +30% of base fare' },
    { id: 'LADIES', label: 'Ladies', hint: 'Female passengers or children under 12 only' },
  ];
  protected readonly methods = [
    { id: 'UPI', label: 'UPI', hint: 'Pay with any UPI app' },
    { id: 'CARD', label: 'Card', hint: 'Credit or debit card' },
    { id: 'NETBANKING', label: 'Net banking', hint: 'Pay from your bank account' },
  ];
  protected readonly passengers = signal<PassengerForm[]>([this.blank()]);
  protected readonly quota = signal<Quota>('GENERAL');
  protected readonly quote = signal<Quote | null>(null);
  protected readonly quoteError = signal('');
  protected readonly saved = signal<SavedPassenger[]>([]);
  protected readonly busy = signal(false);
  protected readonly full = signal(false);
  protected readonly problem = signal('');
  protected readonly berths = computed(() => berthOptions(this.travelClass()));
  // seat map
  protected readonly showSeats = signal(false);
  protected readonly seats = signal<SeatView[]>([]);
  protected readonly seatState = signal<ViewState>('loading');
  protected readonly seatError = signal<string | null>(null);
  protected readonly freeSeats = computed(() => this.seats().filter((s) => s.available).length);
  protected readonly coaches = computed(() => {
    const map = new Map<string, SeatView[]>();
    for (const s of this.seats()) map.set(s.coachNumber, [...(map.get(s.coachNumber) ?? []), s]);
    return [...map].map(([coach, seats]) => ({ coach, seats }));
  });
  // payment
  protected readonly detail = signal<BookingDetail | null>(null);
  protected readonly detailState = signal<ViewState>('loading');
  protected readonly detailError = signal<string | null>(null);
  protected readonly payFailure = signal('');
  protected readonly holdOver = signal(false);
  protected method = 'UPI';
  protected simulateFailure = false;
  protected readonly stepIndex = computed(() => {
    if (!this.bookingId()) return 1;
    const s = this.detail()?.booking.bookingStatus;
    return s === 'CONFIRMED' || s === 'PARTIALLY_CANCELLED' ? 3 : 2;
  });
  protected readonly retryParams = computed(() => ({
    trainId: this.trainId(), train: this.train(), source: this.source(), destination: this.destination(), date: this.date(),
    travelClass: this.travelClass(), from: this.from(), to: this.to(),
  }));

  // One Idempotency-Key per booking attempt; reused when the same request is retried.
  private attemptKey = crypto.randomUUID();
  private attemptBody = '';
  private quoteSeq = 0;

  constructor() {
    effect(() => {
      const id = this.bookingId();
      untracked(() => {
        this.holdOver.set(false);
        if (id) void this.loadDetail();
      });
    });
    effect(() => {
      if (this.trainId() && !this.bookingId()) {
        untracked(() => {
          void this.requote();
          void this.loadSaved();
        });
      }
    });
  }

  private blank(): PassengerForm {
    return { name: '', age: null, gender: 'FEMALE', berthPreference: '' };
  }

  protected add() {
    this.passengers.update((l) => [...l, this.blank()]);
    void this.requote();
  }

  protected remove(i: number) {
    this.passengers.update((l) => l.filter((_, idx) => idx !== i));
    void this.requote();
  }

  protected setQuota(q: Quota) {
    this.quota.set(q);
    void this.requote();
  }

  protected addSaved(id: string) {
    const s = this.saved().find((x) => String(x.savedPassengerId) === id);
    if (!s || this.passengers().length >= 6) return;
    const entry: PassengerForm = { name: s.name, age: s.age, gender: s.gender, berthPreference: s.berthPreference ?? '' };
    const first = this.passengers()[0];
    this.passengers.update((l) => (l.length === 1 && !first.name && !first.age ? [entry] : [...l, entry]));
    void this.requote();
  }

  private async loadSaved() {
    if (!this.auth.can('PROFILE_MANAGE')) return;
    this.saved.set(await this.api.get<SavedPassenger[]>('/api/profile/passengers', { quiet: true }).catch(() => []));
  }

  protected async requote() {
    const trainId = this.trainId();
    if (!trainId || !this.source() || !this.destination() || !this.date()) return;
    const mine = ++this.quoteSeq;
    this.quoteError.set('');
    try {
      const { data } = await this.api.changeWithMessage<Quote>('POST', '/api/fares/quote', {
        trainId: +trainId, sourceStationId: +this.source()!, destinationStationId: +this.destination()!, journeyDate: this.date(),
        travelClass: this.travelClass(), quota: this.quota(), passengers: this.passengers().length,
      }, undefined, true);
      if (mine === this.quoteSeq) this.quote.set(data);
    } catch (e) {
      if (mine === this.quoteSeq) { this.quote.set(null); this.quoteError.set(errorMessage(e, 'Could not calculate the fare')); }
    }
  }

  protected toggleSeats() {
    this.showSeats.update((v) => !v);
    if (this.showSeats() && !this.seats().length) void this.loadSeats();
  }

  protected async loadSeats() {
    this.seatState.set('loading');
    try {
      const q = `source=${this.source()}&destination=${this.destination()}&date=${this.date()}&travelClass=${this.travelClass()}`;
      const list = await this.api.get<SeatView[]>(`/api/trains/${this.trainId()}/seats?${q}`, { quiet: true });
      this.seats.set(list);
      this.seatState.set(list.length ? 'ready' : 'empty');
    } catch (e) {
      this.seatError.set(errorMessage(e, 'Seat availability could not be loaded'));
      this.seatState.set('error');
    }
  }

  protected async submit(allowWaitlist: boolean) {
    const list = this.passengers();
    if (list.some((p) => !p.name.trim() || !p.age || p.age < 1 || p.age > 120)) {
      this.problem.set('Fill in the name and age of every passenger.');
      return;
    }
    this.problem.set('');
    this.full.set(false);
    const body = {
      trainId: +this.trainId()!, sourceStationId: +this.source()!, destinationStationId: +this.destination()!, journeyDate: this.date(),
      travelClass: this.travelClass(), quota: this.quota(), allowWaitlist: allowWaitlist || undefined,
      passengers: list.map((p) => ({ name: p.name.trim(), age: p.age, gender: p.gender, berthPreference: p.berthPreference || undefined })),
    };
    const json = JSON.stringify(body);
    if (json !== this.attemptBody) { this.attemptKey = crypto.randomUUID(); this.attemptBody = json; }
    this.busy.set(true);
    try {
      const { data, message } = await this.api.changeWithMessage<BookingDetail>('POST', '/api/bookings', body, { 'Idempotency-Key': this.attemptKey });
      this.notice.success(message);
      this.attemptKey = crypto.randomUUID();
      this.attemptBody = '';
      await this.router.navigate([], { queryParams: { bookingId: data.booking.bookingId }, queryParamsHandling: 'merge' });
    } catch (e) {
      const msg = errorMessage(e, '');
      if (httpStatus(e) === 409 && /seat/i.test(msg) && !allowWaitlist) this.full.set(true);
      else this.problem.set(msg || 'The booking could not be created.');
    } finally {
      this.busy.set(false);
    }
  }

  protected async loadDetail() {
    this.detailState.set(this.detail() ? 'ready' : 'loading');
    try {
      this.detail.set(await this.api.get<BookingDetail>(`/api/bookings/${this.bookingId()}`, { quiet: true }));
      this.detailState.set('ready');
    } catch (e) {
      this.detailError.set(errorMessage(e, 'The booking could not be loaded'));
      this.detailState.set('error');
    }
  }

  protected async pay() {
    const d = this.detail();
    if (!d) return;
    this.busy.set(true);
    this.payFailure.set('');
    try {
      const { data, message } = await this.api.changeWithMessage<BookingDetail>('POST', '/api/payments/initiate', {
        bookingId: d.booking.bookingId, method: this.method, simulateFailure: this.simulateFailure || undefined,
      });
      this.detail.set(data);
      if (data.booking.bookingStatus === 'CONFIRMED') this.notice.success(message);
      else {
        this.payFailure.set(message);
        this.notice.error(message);
      }
    } catch { /* the toast shows the server message */ } finally {
      this.busy.set(false);
    }
  }

  protected async onExpired() {
    this.holdOver.set(true);
    await this.loadDetail(); // the server decides what the booking is now (usually EXPIRED)
  }
}
