import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Api } from '../core/api';
import { Auth } from '../core/auth';
import { Booking, BookingDetail, SearchResult, Station } from '../core/models';

const today = () => new Date().toLocaleDateString('en-CA'); // yyyy-MM-dd in local time

@Component({
  imports: [FormsModule, DatePipe, CurrencyPipe],
  template: `
    <form class="card" #form="ngForm" (ngSubmit)="search()">
      <h1>Search trains</h1>
      <div class="row">
        <label>From
          <select name="source" required [(ngModel)]="source">
            @for (s of stations(); track s.stationId) { <option [ngValue]="s.stationId">{{ s.stationName }} ({{ s.stationCode }})</option> }
          </select>
        </label>
        <label>To
          <select name="destination" required [(ngModel)]="destination">
            @for (s of stations(); track s.stationId) { <option [ngValue]="s.stationId">{{ s.stationName }} ({{ s.stationCode }})</option> }
          </select>
        </label>
        <label>Journey date <input name="date" type="date" required [min]="minDate" [(ngModel)]="date" /></label>
        <button [disabled]="form.invalid || source === destination">Search</button>
      </div>
    </form>

    @if (results(); as list) {
      @for (train of list; track train.trainId) {
        <section class="card">
          <h2>{{ train.trainNumber }} {{ train.trainName }}</h2>
          <p class="muted">Departs {{ train.departure | date: 'd MMM, HH:mm' }}, arrives {{ train.arrival | date: 'd MMM, HH:mm' }}, {{ train.distanceKm }} km</p>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Class</th><th>Seats free</th><th>Fare per passenger</th><th></th></tr></thead>
              <tbody>
                @for (option of train.classes; track option.coachType) {
                  <tr>
                    <td>{{ option.coachType }}</td>
                    <td>{{ option.availableSeats }}</td>
                    <td>{{ option.fare | currency: 'INR' }}</td>
                    <td>
                      @if (auth.can('BOOKING_CREATE')) {
                        <button [disabled]="option.availableSeats === 0" (click)="select(train, option.coachType, option.fare)">Book</button>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      } @empty {
        <p>No trains run this journey on that date.</p>
      }
    }
  `,
})
export class SearchPage implements OnInit {
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  protected readonly auth = inject(Auth);
  readonly stations = signal<Station[]>([]);
  readonly results = signal<SearchResult[] | null>(null);
  readonly minDate = today();
  source: number | null = null;
  destination: number | null = null;
  date = today();
  private searched = { source: 0, destination: 0, date: '' };

  async ngOnInit() {
    if (!this.auth.can('STATION_READ')) return;
    this.stations.set((await this.api.get<Station[]>('/api/stations')).filter((s) => s.active));
  }

  async search() {
    this.searched = { source: this.source!, destination: this.destination!, date: this.date };
    const { source, destination, date } = this.searched;
    this.results.set(
      await this.api.get<SearchResult[]>(`/api/trains/search?source=${source}&destination=${destination}&date=${date}`),
    );
  }

  select(train: SearchResult, travelClass: string, fare: number) {
    void this.router.navigate(['/book'], {
      queryParams: {
        trainId: train.trainId,
        train: `${train.trainNumber} ${train.trainName}`,
        travelClass,
        fare,
        ...this.searched,
      },
    });
  }
}

@Component({
  imports: [FormsModule, CurrencyPipe],
  template: `
    <form class="card" #form="ngForm" (ngSubmit)="submit()">
      <h1>Passenger details</h1>
      <p>{{ train() }}, class {{ travelClass() }}, {{ date() }}</p>
      @for (p of passengers; track p; let i = $index) {
        <div class="row">
          <label>Name <input [name]="'name' + i" required maxlength="100" [(ngModel)]="p.name" /></label>
          <label>Age <input [name]="'age' + i" type="number" required min="1" max="120" [(ngModel)]="p.age" /></label>
          <label>Gender
            <select [name]="'gender' + i" [(ngModel)]="p.gender"><option>FEMALE</option><option>MALE</option><option>OTHER</option></select>
          </label>
          <label>Berth preference
            <select [name]="'berth' + i" [(ngModel)]="p.berthPreference">
              <option value="">No preference</option>
              @for (b of berths(); track b) { <option [value]="b">{{ b }}</option> }
            </select>
          </label>
          @if (passengers.length > 1) { <button type="button" class="danger" (click)="remove(i)">Remove</button> }
        </div>
      }
      <p><strong>Total: {{ +fare() * passengers.length | currency: 'INR' }}</strong></p>
      <div class="row">
        <button type="button" class="secondary" [disabled]="passengers.length >= 6" (click)="add()">Add passenger</button>
        <button [disabled]="form.invalid || busy()">Hold seats and continue to payment</button>
      </div>
    </form>
  `,
})
export class BookPage {
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  readonly trainId = input.required<string>();
  readonly train = input('');
  readonly source = input.required<string>();
  readonly destination = input.required<string>();
  readonly date = input.required<string>();
  readonly travelClass = input.required<string>();
  readonly fare = input('0');
  readonly busy = signal(false);
  readonly berths = computed(() =>
    this.travelClass() === 'CC' ? ['WINDOW', 'MIDDLE', 'AISLE'] : ['LOWER', 'MIDDLE', 'UPPER', 'SIDE_LOWER', 'SIDE_UPPER'],
  );
  passengers = [this.blank()];
  // One key per form, so a double submit cannot create two bookings.
  private readonly idempotencyKey = crypto.randomUUID();

  add() {
    this.passengers.push(this.blank());
  }

  remove(index: number) {
    this.passengers.splice(index, 1);
  }

  async submit() {
    this.busy.set(true);
    try {
      const detail = await this.api.change<BookingDetail>(
        'POST',
        '/api/bookings',
        {
          trainId: +this.trainId(),
          sourceStationId: +this.source(),
          destinationStationId: +this.destination(),
          journeyDate: this.date(),
          travelClass: this.travelClass(),
          passengers: this.passengers,
        },
        { 'Idempotency-Key': this.idempotencyKey },
      );
      await this.router.navigate(['/bookings', detail.booking.bookingId]);
    } finally {
      this.busy.set(false);
    }
  }

  private blank() {
    return { name: '', age: null as number | null, gender: 'FEMALE', berthPreference: '' };
  }
}

@Component({
  imports: [FormsModule, DatePipe, CurrencyPipe],
  template: `
    @if (detail(); as d) {
      <section class="card">
        <h1>E-ticket <span class="status">{{ d.booking.bookingStatus }}</span></h1>
        <div class="muted">PNR number</div>
        <div class="pnr">{{ d.booking.pnr }}</div>
        <p>{{ d.booking.trainNumber }} {{ d.booking.trainName }}, class {{ d.booking.travelClass }}<br />
          {{ d.booking.sourceStation }} to {{ d.booking.destinationStation }}<br />
          Departs {{ d.booking.departureAt | date: 'd MMM y, HH:mm' }}</p>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Passenger</th><th>Age</th><th>Gender</th><th>Seat</th><th>Berth</th><th>Status</th></tr></thead>
            <tbody>
              @for (p of d.passengers; track $index) {
                <tr><td>{{ p.passengerName }}</td><td>{{ p.age }}</td><td>{{ p.gender }}</td><td>{{ p.coachNumber }}-{{ p.seatNumber }}</td><td>{{ p.berthType }}</td><td>{{ p.passengerStatus }}</td></tr>
              }
            </tbody>
          </table>
        </div>
        <p><strong>Total {{ d.booking.totalFare | currency: 'INR' }}</strong>, payment {{ d.booking.paymentStatus }}
          @if (d.booking.refundStatus) { <br />Refund {{ d.booking.refundAmount | currency: 'INR' }}: {{ d.booking.refundStatus }} }
        </p>
      </section>

      @if (d.booking.bookingStatus === 'PENDING' && d.ownedByCaller) {
        <section class="card no-print">
          <h2>Payment (simulated)</h2>
          <p class="muted">Seats are held until {{ d.booking.holdExpiresAt | date: 'HH:mm' }}.</p>
          <div class="row">
            <label>Method <select [(ngModel)]="method"><option>UPI</option><option>CARD</option><option>NETBANKING</option></select></label>
            <label class="check"><input type="checkbox" [(ngModel)]="simulateFailure" /> Simulate a failed payment</label>
            <button [disabled]="busy()" (click)="pay()">Pay {{ d.booking.totalFare | currency: 'INR' }}</button>
          </div>
        </section>
      }

      <div class="row no-print">
        @if (d.booking.bookingStatus === 'CONFIRMED') { <button class="secondary" (click)="print()">Print or save as PDF</button> }
        @if (cancellable() && auth.can('BOOKING_CANCEL')) { <button class="danger" [disabled]="busy()" (click)="cancel()">Cancel booking</button> }
      </div>
    }
  `,
})
export class BookingPage implements OnInit {
  private readonly api = inject(Api);
  protected readonly auth = inject(Auth);
  readonly id = input.required<string>();
  readonly detail = signal<BookingDetail | null>(null);
  readonly busy = signal(false);
  readonly cancellable = computed(() => ['PENDING', 'CONFIRMED'].includes(this.detail()?.booking.bookingStatus ?? ''));
  method = 'UPI';
  simulateFailure = false;

  async ngOnInit() {
    this.detail.set(await this.api.get<BookingDetail>(`/api/bookings/${this.id()}`));
  }

  pay() {
    return this.act('pay', { method: this.method, simulateFailure: this.simulateFailure });
  }

  async cancel() {
    if (window.confirm('Cancel this booking? A cancellation charge may apply.')) {
      await this.act('cancel', {});
    }
  }

  print() {
    window.print();
  }

  private async act(action: 'pay' | 'cancel', body: unknown) {
    this.busy.set(true);
    try {
      this.detail.set(await this.api.change<BookingDetail>('POST', `/api/bookings/${this.id()}/${action}`, body));
    } finally {
      this.busy.set(false);
    }
  }
}

@Component({
  imports: [DatePipe, CurrencyPipe, RouterLink],
  template: `
    <section class="card">
      <h1>{{ managed() ? 'All bookings in your scope' : 'My bookings' }}</h1>
      <div class="table-wrap">
        <table>
          <thead><tr><th>PNR</th><th>Train</th><th>Journey</th><th>Departure</th><th>Fare</th><th>Status</th></tr></thead>
          <tbody>
            @for (b of bookings(); track b.bookingId) {
              <tr>
                <td><a [routerLink]="['/bookings', b.bookingId]">{{ b.pnr }}</a></td>
                <td>{{ b.trainNumber }} {{ b.trainName }}</td>
                <td>{{ b.sourceStation }} to {{ b.destinationStation }}</td>
                <td>{{ b.departureAt | date: 'd MMM y, HH:mm' }}</td>
                <td>{{ b.totalFare | currency: 'INR' }}</td>
                <td class="status">{{ b.bookingStatus }}</td>
              </tr>
            } @empty {
              <tr><td colspan="6" class="muted">No bookings yet.</td></tr>
            }
          </tbody>
        </table>
      </div>
    </section>
  `,
})
export class BookingListPage implements OnInit {
  private readonly api = inject(Api);
  readonly managed = input<boolean | undefined>(false);
  readonly bookings = signal<Booking[]>([]);

  async ngOnInit() {
    this.bookings.set(await this.api.get<Booking[]>(this.managed() ? '/api/bookings' : '/api/bookings/my'));
  }
}
