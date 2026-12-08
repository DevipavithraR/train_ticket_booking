import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api } from '../core/api';
import { Auth } from '../core/auth';
import { Coach, FareRule, Schedule, Station, Stop, Train, TrainDetail } from '../core/models';

@Component({
  imports: [FormsModule],
  template: `
    <form class="card" #form="ngForm" (ngSubmit)="save()">
      <h1>Stations</h1>
      <div class="row">
        <label>Code <input name="code" required maxlength="10" [(ngModel)]="model.stationCode" /></label>
        <label>Name <input name="name" required maxlength="100" [(ngModel)]="model.stationName" /></label>
        <label>City <input name="city" [(ngModel)]="model.city" /></label>
        <label>State <input name="state" [(ngModel)]="model.state" /></label>
        <label class="check"><input type="checkbox" name="active" [(ngModel)]="model.active" /> Active</label>
        <button [disabled]="form.invalid || (!editing() && !auth.can('STATION_CREATE'))">{{ editing() ? 'Update' : 'Add' }}</button>
        @if (editing()) { <button type="button" class="secondary" (click)="reset()">New</button> }
      </div>
    </form>
    <div class="card table-wrap">
      <table>
        <thead><tr><th>Code</th><th>Name</th><th>City</th><th>State</th><th>Active</th><th></th></tr></thead>
        <tbody>
          @for (s of stations(); track s.stationId) {
            <tr><td>{{ s.stationCode }}</td><td>{{ s.stationName }}</td><td>{{ s.city }}</td><td>{{ s.state }}</td><td>{{ s.active ? 'Yes' : 'No' }}</td>
              <td>@if (auth.can('STATION_UPDATE')) { <button class="secondary" (click)="edit(s)">Edit</button> }</td></tr>
          }
        </tbody>
      </table>
    </div>
  `,
})
export class StationsPage implements OnInit {
  private readonly api = inject(Api);
  protected readonly auth = inject(Auth);
  readonly stations = signal<Station[]>([]);
  readonly editing = signal<number | null>(null);
  model = this.blank();

  ngOnInit() {
    return this.load();
  }

  edit(station: Station) {
    this.editing.set(station.stationId);
    this.model = { ...station };
  }

  reset() {
    this.editing.set(null);
    this.model = this.blank();
  }

  async save() {
    const id = this.editing();
    await this.api.change(id ? 'PUT' : 'POST', id ? `/api/stations/${id}` : '/api/stations', this.model);
    this.reset();
    await this.load();
  }

  private async load() {
    this.stations.set(await this.api.get<Station[]>('/api/stations'));
  }

  private blank() {
    return { stationCode: '', stationName: '', city: '', state: '', active: true };
  }
}

const DAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

@Component({
  imports: [FormsModule],
  template: `
    <div class="card">
      <h1>Trains</h1>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Number</th><th>Name</th><th>Type</th><th>Status</th><th></th></tr></thead>
          <tbody>
            @for (t of trains(); track t.trainId) {
              <tr><td>{{ t.trainNumber }}</td><td>{{ t.trainName }}</td><td>{{ t.trainType }}</td><td>{{ t.status }}</td>
                <td><button class="secondary" (click)="open(t.trainId)">Open</button></td></tr>
            }
          </tbody>
        </table>
      </div>
      @if (auth.can('TRAIN_CREATE')) { <p><button (click)="create()">New train</button></p> }
    </div>

    @if (editing() !== null) {
      <form class="card" #form="ngForm" (ngSubmit)="save()">
        <h2>{{ editing() ? 'Train details' : 'New train' }}</h2>
        <div class="row">
          <label>Number <input name="trainNumber" required maxlength="10" [(ngModel)]="model.trainNumber" /></label>
          <label>Name <input name="trainName" required maxlength="100" [(ngModel)]="model.trainName" /></label>
          <label>Type <input name="trainType" [(ngModel)]="model.trainType" /></label>
          <label>Status <select name="status" [(ngModel)]="model.status"><option>ACTIVE</option><option>INACTIVE</option></select></label>
        </div>
        <h2>Route (in travel order)</h2>
        @for (stop of model.stops; track stop; let i = $index) {
          <div class="row">
            <label>Station
              <select [name]="'station' + i" required [(ngModel)]="stop.stationId">
                @for (s of stations(); track s.stationId) { <option [ngValue]="s.stationId">{{ s.stationName }}</option> }
              </select>
            </label>
            <label>Arrival <input type="time" [name]="'arrival' + i" [(ngModel)]="stop.arrivalTime" /></label>
            <label>Departure <input type="time" [name]="'departure' + i" [(ngModel)]="stop.departureTime" /></label>
            <label>Day <input type="number" min="0" [name]="'day' + i" [(ngModel)]="stop.dayOffset" /></label>
            <label>Distance (km) <input type="number" min="0" [name]="'km' + i" required [(ngModel)]="stop.distanceKm" /></label>
            <button type="button" class="danger" [disabled]="model.stops.length <= 2" (click)="removeStop(i)">Remove</button>
          </div>
        }
        <button type="button" class="secondary" (click)="addStop()">Add stop</button>
        <h2>Coaches</h2>
        @for (coach of model.coaches; track coach; let i = $index) {
          <div class="row">
            <label>Coach <input [name]="'coach' + i" required maxlength="10" [(ngModel)]="coach.coachNumber" /></label>
            <label>Class <select [name]="'type' + i" [(ngModel)]="coach.coachType"><option>SL</option><option>3A</option><option>2A</option><option>1A</option><option>CC</option></select></label>
            <label>Seats <input type="number" min="1" max="120" [name]="'seats' + i" required [(ngModel)]="coach.totalSeats" /></label>
            <button type="button" class="danger" [disabled]="model.coaches.length <= 1" (click)="removeCoach(i)">Remove</button>
          </div>
        }
        <div class="row">
          <button type="button" class="secondary" (click)="addCoach()">Add coach</button>
          <button [disabled]="form.invalid || !auth.can(editing() ? 'TRAIN_UPDATE' : 'TRAIN_CREATE')">Save train</button>
        </div>
      </form>
    }

    @if (editing()) {
      <div class="card">
        <h2>Schedules</h2>
        <div class="table-wrap">
          <table>
            <thead><tr><th>From</th><th>To</th><th>Days</th><th>Status</th><th></th></tr></thead>
            <tbody>
              @for (s of schedules(); track s.scheduleId) {
                <tr><td>{{ s.startDate }}</td><td>{{ s.endDate }}</td><td>{{ s.operatingDays }}</td><td>{{ s.status }}</td>
                  <td>@if (s.status === 'ACTIVE' && auth.can('SCHEDULE_MANAGE')) { <button class="danger" (click)="withdraw(s.scheduleId)">Withdraw</button> }</td></tr>
              } @empty {
                <tr><td colspan="5" class="muted">No schedule yet, so this train cannot be searched or booked.</td></tr>
              }
            </tbody>
          </table>
        </div>
        @if (auth.can('SCHEDULE_MANAGE')) {
          <div class="row">
            <label>From <input type="date" [(ngModel)]="schedule.startDate" /></label>
            <label>To <input type="date" [(ngModel)]="schedule.endDate" /></label>
            @for (day of days; track day) {
              <label class="check"><input type="checkbox" [(ngModel)]="selectedDays[day]" /> {{ day }}</label>
            }
            <button [disabled]="!schedule.startDate || !schedule.endDate" (click)="publish()">Publish</button>
          </div>
        }
      </div>
    }
  `,
})
export class TrainsPage implements OnInit {
  private readonly api = inject(Api);
  protected readonly auth = inject(Auth);
  readonly trains = signal<Train[]>([]);
  readonly stations = signal<Station[]>([]);
  readonly schedules = signal<Schedule[]>([]);
  /** null: form closed, 0: new train, otherwise the train being edited. */
  readonly editing = signal<number | null>(null);
  readonly days = DAYS;
  selectedDays: Record<string, boolean> = Object.fromEntries(DAYS.map((d) => [d, true]));
  schedule = { startDate: '', endDate: '' };
  model = this.blank();

  async ngOnInit() {
    this.stations.set(await this.api.get<Station[]>('/api/stations'));
    await this.load();
  }

  create() {
    this.model = this.blank();
    this.editing.set(0);
  }

  async open(id: number) {
    const detail = await this.api.get<TrainDetail>(`/api/trains/${id}`);
    const time = (value: string | null) => value?.slice(0, 5) ?? null;
    this.model = {
      trainNumber: detail.train.trainNumber,
      trainName: detail.train.trainName,
      trainType: detail.train.trainType,
      status: detail.train.status,
      stops: detail.stops.map((s) => ({
        stationId: s.stationId,
        arrivalTime: time(s.arrivalTime),
        departureTime: time(s.departureTime),
        dayOffset: s.dayOffset,
        distanceKm: s.distanceKm,
      })),
      coaches: detail.coaches.map((c) => ({ ...c })),
    };
    await this.loadSchedules(id);
    this.editing.set(id);
  }

  addStop() {
    this.model.stops.push(this.blankStop());
  }

  removeStop(index: number) {
    this.model.stops.splice(index, 1);
  }

  addCoach() {
    this.model.coaches.push({ coachNumber: '', coachType: 'SL', totalSeats: 72 });
  }

  removeCoach(index: number) {
    this.model.coaches.splice(index, 1);
  }

  async save() {
    const id = this.editing();
    const body = {
      ...this.model,
      stops: this.model.stops.map((s) => ({
        ...s,
        arrivalTime: s.arrivalTime || null,
        departureTime: s.departureTime || null,
      })),
    };
    const created = await this.api.change<number>(id ? 'PUT' : 'POST', id ? `/api/trains/${id}` : '/api/trains', body);
    await this.load();
    await this.open(id || created);
  }

  async publish() {
    const id = this.editing()!;
    const operatingDays = DAYS.filter((d) => this.selectedDays[d]);
    await this.api.change('POST', `/api/trains/${id}/schedules`, { ...this.schedule, operatingDays });
    await this.loadSchedules(id);
  }

  async withdraw(scheduleId: number) {
    await this.api.change('DELETE', `/api/schedules/${scheduleId}`);
    await this.loadSchedules(this.editing()!);
  }

  private async load() {
    this.trains.set(await this.api.get<Train[]>('/api/trains'));
  }

  private async loadSchedules(trainId: number) {
    this.schedules.set(await this.api.get<Schedule[]>(`/api/trains/${trainId}/schedules`));
  }

  private blankStop(): Stop {
    return { stationId: null, arrivalTime: null, departureTime: null, dayOffset: 0, distanceKm: 0 };
  }

  private blank() {
    return {
      trainNumber: '',
      trainName: '',
      trainType: '',
      status: 'ACTIVE',
      stops: [this.blankStop(), this.blankStop()] as Stop[],
      coaches: [{ coachNumber: 'S1', coachType: 'SL', totalSeats: 72 }] as Coach[],
    };
  }
}

@Component({
  imports: [FormsModule],
  template: `
    <div class="card table-wrap">
      <h1>Fare rules</h1>
      <p class="muted">Fare per passenger = max(distance x rate, minimum) + reservation charge + other charges.</p>
      <table>
        <thead><tr><th>Class</th><th>Rate per km</th><th>Minimum</th><th>Reservation</th><th>Other</th><th></th></tr></thead>
        <tbody>
          @for (f of fares(); track f.coachType) {
            <tr>
              <td>{{ f.coachType }}</td>
              <td><input type="number" min="0" step="0.05" aria-label="Rate per km" [(ngModel)]="f.ratePerKm" /></td>
              <td><input type="number" min="0" aria-label="Minimum fare" [(ngModel)]="f.minimumFare" /></td>
              <td><input type="number" min="0" aria-label="Reservation charge" [(ngModel)]="f.reservationCharge" /></td>
              <td><input type="number" min="0" aria-label="Other charge" [(ngModel)]="f.otherCharge" /></td>
              <td><button (click)="save(f)">Save</button></td>
            </tr>
          }
        </tbody>
      </table>
    </div>
  `,
})
export class FaresPage implements OnInit {
  private readonly api = inject(Api);
  readonly fares = signal<FareRule[]>([]);

  async ngOnInit() {
    this.fares.set(await this.api.get<FareRule[]>('/api/fares'));
  }

  async save(rule: FareRule) {
    await this.api.change('PUT', `/api/fares/${rule.coachType}`, rule);
  }
}
