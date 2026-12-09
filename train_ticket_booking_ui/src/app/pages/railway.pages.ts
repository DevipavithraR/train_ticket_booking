
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api } from '../core/api';
import { Auth } from '../core/auth';
import { Loadable } from '../core/loadable';
import { Coach, FareRule, Schedule, Station, Stop, Train, TrainDetail } from '../core/models';
import { Async, Card, CellDef, Column, DataTable, Field, Icon, PageHeader, StatusChip } from '../design-system';

@Component({
  imports: [FormsModule, PageHeader, Async, DataTable, CellDef, Card, Field, Icon, StatusChip],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-page-header title="Stations" description="Stations trains can call at. Inactive stations are hidden from search." [crumbs]="[{ label: 'Operations' }, { label: 'Stations' }]" />
    <div class="stack">
      <ui-card [title]="editing() ? 'Edit station' : 'Add a station'">
        <form #form="ngForm" (ngSubmit)="save()" class="stack" novalidate>
          <div class="grid-4">
            <ui-field label="Code" [required]="true"><input class="input" name="code" required maxlength="10" [(ngModel)]="model.stationCode" /></ui-field>
            <ui-field label="Name" [required]="true"><input class="input" name="name" required maxlength="100" [(ngModel)]="model.stationName" /></ui-field>
            <ui-field label="City"><input class="input" name="city" [(ngModel)]="model.city" /></ui-field>
            <ui-field label="State"><input class="input" name="state" [(ngModel)]="model.state" /></ui-field>
          </div>
          <div class="cluster">
            <label class="check"><input type="checkbox" name="active" [(ngModel)]="model.active" />Active</label>
            <span class="spacer"></span>
            @if (editing()) { <button type="button" class="btn btn-secondary" (click)="reset()">Cancel edit</button> }
            <button class="btn btn-primary" [disabled]="form.invalid || (!editing() && !auth.can('STATION_CREATE'))">{{ editing() ? 'Update station' : 'Add station' }}</button>
          </div>
        </form>
      </ui-card>
      <ui-card>
        <ui-async [state]="data.state()" [error]="data.error()" (retry)="data.load()" emptyIcon="pin" emptyTitle="No stations yet" emptyText="Add the first station above.">
          <ui-data-table [columns]="columns" [rows]="data.data() ?? []" caption="Stations" [searchable]="true" [pageSize]="10">
            <ng-template uiCell="active" let-s><ui-status-chip [status]="s.active ? 'ACTIVE' : 'INACTIVE'" /></ng-template>
            <ng-template uiCell="actions" let-s>@if (auth.can('STATION_UPDATE')) { <button type="button" class="btn btn-secondary btn-sm" [attr.aria-label]="'Edit ' + s.stationName" (click)="edit(s)"><ui-icon name="edit" />Edit</button> }</ng-template>
          </ui-data-table>
        </ui-async>
      </ui-card>
    </div>
  `,
})
export class StationsPage {
  private readonly api = inject(Api);
  protected readonly auth = inject(Auth);
  protected readonly data = new Loadable<Station[]>(() => this.api.get<Station[]>('/api/stations', { quiet: true }));
  protected readonly editing = signal<number | null>(null);
  protected model = this.blank();
  protected readonly columns: Column<Station>[] = [
    { key: 'stationCode', label: 'Code' }, { key: 'stationName', label: 'Name' }, { key: 'city', label: 'City' }, { key: 'state', label: 'State' },
    { key: 'active', label: 'Status', value: (s) => (s.active ? 'Active' : 'Inactive') }, { key: 'actions', label: '', sortable: false },
  ];

  constructor() {
    void this.data.load();
  }

  protected edit(s: Station) {
    this.editing.set(s.stationId);
    this.model = { stationCode: s.stationCode, stationName: s.stationName, city: s.city, state: s.state, active: s.active };
  }

  protected reset() {
    this.editing.set(null);
    this.model = this.blank();
  }

  protected async save() {
    const id = this.editing();
    try {
      await this.api.change(id ? 'PUT' : 'POST', id ? `/api/stations/${id}` : '/api/stations', this.model);
      this.reset();
      await this.data.load();
    } catch { /* toast */ }
  }

  private blank() {
    return { stationCode: '', stationName: '', city: '', state: '', active: true };
  }
}

const DAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

@Component({
  imports: [FormsModule, PageHeader, Async, DataTable, CellDef, Card, Field, Icon, StatusChip],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-page-header title="Trains" description="Routes, coaches and the schedule that makes a train searchable." [crumbs]="[{ label: 'Operations' }, { label: 'Trains' }]">
      @if (auth.can('TRAIN_CREATE')) { <button actions type="button" class="btn btn-primary" (click)="create()"><ui-icon name="plus" />New train</button> }
    </ui-page-header>
    <div class="stack">
      <ui-card>
        <ui-async [state]="data.state()" [error]="data.error()" (retry)="data.load()" emptyIcon="train" emptyTitle="No trains yet" emptyText="Create a train, then publish a schedule so it can be booked.">
          <ui-data-table [columns]="columns" [rows]="data.data() ?? []" caption="Trains" [searchable]="true" [pageSize]="10">
            <ng-template uiCell="status" let-t><ui-status-chip [status]="t.status" /></ng-template>
            <ng-template uiCell="actions" let-t><button type="button" class="btn btn-secondary btn-sm" [attr.aria-label]="'Open ' + t.trainName" (click)="open(t.trainId)">Open</button></ng-template>
          </ui-data-table>
        </ui-async>
      </ui-card>

      @if (editing() !== null) {
        <ui-card [title]="editing() ? 'Train details' : 'New train'">
          <form #form="ngForm" (ngSubmit)="save()" class="stack" novalidate>
            <div class="grid-4">
              <ui-field label="Number" [required]="true"><input class="input" name="trainNumber" required maxlength="10" [(ngModel)]="model.trainNumber" /></ui-field>
              <ui-field label="Name" [required]="true"><input class="input" name="trainName" required maxlength="100" [(ngModel)]="model.trainName" /></ui-field>
              <ui-field label="Type"><input class="input" name="trainType" [(ngModel)]="model.trainType" /></ui-field>
              <ui-field label="Status"><select class="select" name="status" [(ngModel)]="model.status"><option>ACTIVE</option><option>INACTIVE</option></select></ui-field>
            </div>
            <h3>Route, in travel order</h3>
            @for (stop of model.stops; track stop; let i = $index) {
              <fieldset><legend>Stop {{ i + 1 }}</legend>
                <div class="stop-grid">
                  <ui-field label="Station" [required]="true">
                    <select class="select" [name]="'station' + i" required [(ngModel)]="stop.stationId">
                      @for (s of stations(); track s.stationId) { <option [ngValue]="s.stationId">{{ s.stationName }}</option> }
                    </select>
                  </ui-field>
                  <ui-field label="Arrival"><input class="input" type="time" [name]="'arrival' + i" [(ngModel)]="stop.arrivalTime" /></ui-field>
                  <ui-field label="Departure"><input class="input" type="time" [name]="'departure' + i" [(ngModel)]="stop.departureTime" /></ui-field>
                  <ui-field label="Day"><input class="input" type="number" min="0" [name]="'day' + i" [(ngModel)]="stop.dayOffset" /></ui-field>
                  <ui-field label="Distance (km)" [required]="true"><input class="input" type="number" min="0" [name]="'km' + i" required [(ngModel)]="stop.distanceKm" /></ui-field>
                  <button type="button" class="btn btn-danger-outline btn-sm" [disabled]="model.stops.length <= 2" (click)="removeStop(i)"><ui-icon name="trash" />Remove stop {{ i + 1 }}</button>
                </div>
              </fieldset>
            }
            <div><button type="button" class="btn btn-secondary" (click)="addStop()"><ui-icon name="plus" />Add stop</button></div>
            <h3>Coaches</h3>
            @for (coach of model.coaches; track coach; let i = $index) {
              <fieldset><legend>Coach {{ i + 1 }}</legend>
                <div class="coach-grid">
                  <ui-field label="Coach" [required]="true"><input class="input" [name]="'coach' + i" required maxlength="10" [(ngModel)]="coach.coachNumber" /></ui-field>
                  <ui-field label="Class"><select class="select" [name]="'type' + i" [(ngModel)]="coach.coachType"><option>SL</option><option>3A</option><option>2A</option><option>1A</option><option>CC</option></select></ui-field>
                  <ui-field label="Seats" [required]="true"><input class="input" type="number" min="1" max="120" [name]="'seats' + i" required [(ngModel)]="coach.totalSeats" /></ui-field>
                  <button type="button" class="btn btn-danger-outline btn-sm" [disabled]="model.coaches.length <= 1" (click)="removeCoach(i)"><ui-icon name="trash" />Remove coach {{ i + 1 }}</button>
                </div>
              </fieldset>
            }
            <div class="cluster">
              <button type="button" class="btn btn-secondary" (click)="addCoach()"><ui-icon name="plus" />Add coach</button>
              <span class="spacer"></span>
              <button type="button" class="btn btn-ghost" (click)="editing.set(null)">Close</button>
              <button class="btn btn-primary" [disabled]="form.invalid || !auth.can(editing() ? 'TRAIN_UPDATE' : 'TRAIN_CREATE')">Save train</button>
            </div>
          </form>
        </ui-card>
      }

      @if (editing()) {
        <ui-card title="Schedules">
          <ui-async [state]="schedState()" emptyIcon="calendar" emptyTitle="No schedule yet" emptyText="Without a schedule this train cannot be searched or booked.">
            <ui-data-table [columns]="schedCols" [rows]="schedules()" caption="Schedules" [pageSize]="5">
              <ng-template uiCell="status" let-s><ui-status-chip [status]="s.status" /></ng-template>
              <ng-template uiCell="actions" let-s>@if (s.status === 'ACTIVE' && auth.can('SCHEDULE_MANAGE')) { <button type="button" class="btn btn-danger-outline btn-sm" (click)="withdraw(s.scheduleId)">Withdraw</button> }</ng-template>
            </ui-data-table>
          </ui-async>
          @if (auth.can('SCHEDULE_MANAGE')) {
            <form class="stack" style="margin-top:var(--space-4)" (ngSubmit)="publish()" #sf="ngForm">
              <h3>Publish a schedule</h3>
              <div class="grid-2">
                <ui-field label="From" [required]="true"><input class="input" type="date" name="from" required [(ngModel)]="schedule.startDate" /></ui-field>
                <ui-field label="To" [required]="true"><input class="input" type="date" name="to" required [(ngModel)]="schedule.endDate" /></ui-field>
              </div>
              <fieldset><legend>Operating days</legend>
                <div class="cluster">@for (day of days; track day) { <label class="check"><input type="checkbox" [name]="'d' + day" [(ngModel)]="selectedDays[day]" />{{ day }}</label> }</div>
              </fieldset>
              <div><button class="btn btn-primary" [disabled]="sf.invalid">Publish</button></div>
            </form>
          }
        </ui-card>
      }
    </div>
  `,
  styles: `
    .stop-grid, .coach-grid { display: grid; gap: var(--space-3); grid-template-columns: 1fr; align-items: end; }
    @media (min-width: 640px) { .stop-grid { grid-template-columns: 2fr 1fr 1fr 1fr 1fr auto; } .coach-grid { grid-template-columns: 1fr 1fr 1fr auto; } }
  `,
})
export class TrainsPage {
  private readonly api = inject(Api);
  protected readonly auth = inject(Auth);
  protected readonly data = new Loadable<Train[]>(() => this.api.get<Train[]>('/api/trains', { quiet: true }));
  protected readonly stations = signal<Station[]>([]);
  protected readonly schedules = signal<Schedule[]>([]);
  protected readonly schedState = signal<'ready' | 'empty'>('empty');
  /** null: form closed, 0: new train, otherwise the train being edited. */
  protected readonly editing = signal<number | null>(null);
  protected readonly days = DAYS;
  protected selectedDays: Record<string, boolean> = Object.fromEntries(DAYS.map((d) => [d, true]));
  protected schedule = { startDate: '', endDate: '' };
  protected model = this.blank();
  protected readonly columns: Column<Train>[] = [
    { key: 'trainNumber', label: 'Number' }, { key: 'trainName', label: 'Name' }, { key: 'trainType', label: 'Type' }, { key: 'status', label: 'Status' }, { key: 'actions', label: '', sortable: false },
  ];
  protected readonly schedCols: Column<Schedule>[] = [
    { key: 'startDate', label: 'From' }, { key: 'endDate', label: 'To' }, { key: 'operatingDays', label: 'Days' }, { key: 'status', label: 'Status' }, { key: 'actions', label: '', sortable: false },
  ];

  constructor() {
    void this.data.load();
    void this.api.get<Station[]>('/api/stations', { quiet: true }).then((s) => this.stations.set(s)).catch(() => undefined);
  }

  protected create() {
    this.model = this.blank();
    this.editing.set(0);
  }

  protected async open(id: number) {
    const detail = await this.api.get<TrainDetail>(`/api/trains/${id}`);
    const time = (value: string | null) => value?.slice(0, 5) ?? null;
    this.model = {
      trainNumber: detail.train.trainNumber, trainName: detail.train.trainName, trainType: detail.train.trainType, status: detail.train.status,
      stops: detail.stops.map((s) => ({ stationId: s.stationId, arrivalTime: time(s.arrivalTime), departureTime: time(s.departureTime), dayOffset: s.dayOffset, distanceKm: s.distanceKm })),
      coaches: detail.coaches.map((c) => ({ ...c })),
    };
    await this.loadSchedules(id);
    this.editing.set(id);
  }

  protected addStop() { this.model.stops.push(this.blankStop()); }
  protected removeStop(i: number) { this.model.stops.splice(i, 1); }
  protected addCoach() { this.model.coaches.push({ coachNumber: '', coachType: 'SL', totalSeats: 72 }); }
  protected removeCoach(i: number) { this.model.coaches.splice(i, 1); }

  protected async save() {
    const id = this.editing();
    const body = { ...this.model, stops: this.model.stops.map((s) => ({ ...s, arrivalTime: s.arrivalTime || null, departureTime: s.departureTime || null })) };
    try {
      const created = await this.api.change<number>(id ? 'PUT' : 'POST', id ? `/api/trains/${id}` : '/api/trains', body);
      await this.data.load();
      await this.open(id || created);
    } catch { /* toast */ }
  }

  protected async publish() {
    const id = this.editing()!;
    const operatingDays = DAYS.filter((d) => this.selectedDays[d]);
    try {
      await this.api.change('POST', `/api/trains/${id}/schedules`, { ...this.schedule, operatingDays });
      await this.loadSchedules(id);
    } catch { /* toast */ }
  }

  protected async withdraw(scheduleId: number) {
    try {
      await this.api.change('DELETE', `/api/schedules/${scheduleId}`);
      await this.loadSchedules(this.editing()!);
    } catch { /* toast */ }
  }

  private async loadSchedules(trainId: number) {
    const list = await this.api.get<Schedule[]>(`/api/trains/${trainId}/schedules`);
    this.schedules.set(list);
    this.schedState.set(list.length ? 'ready' : 'empty');
  }

  private blankStop(): Stop {
    return { stationId: null, arrivalTime: null, departureTime: null, dayOffset: 0, distanceKm: 0 };
  }

  private blank() {
    return {
      trainNumber: '', trainName: '', trainType: '', status: 'ACTIVE',
      stops: [this.blankStop(), this.blankStop()] as Stop[],
      coaches: [{ coachNumber: 'S1', coachType: 'SL', totalSeats: 72 }] as Coach[],
    };
  }
}

@Component({
  imports: [FormsModule, PageHeader, Async, DataTable, CellDef, Card],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-page-header title="Fare rules" description="Fare per passenger = max(distance x rate, minimum) + reservation charge + other charges." [crumbs]="[{ label: 'Finance' }, { label: 'Fares' }]" />
    <ui-card>
      <ui-async [state]="data.state()" [error]="data.error()" (retry)="data.load()" emptyTitle="No fare rules">
        <ui-data-table [columns]="columns" [rows]="data.data() ?? []" caption="Fare rules" [pageSize]="10">
          <ng-template uiCell="ratePerKm" let-f><input class="input input-sm" type="number" min="0" step="0.05" [attr.aria-label]="'Rate per km, ' + f.coachType" [(ngModel)]="f.ratePerKm" /></ng-template>
          <ng-template uiCell="minimumFare" let-f><input class="input input-sm" type="number" min="0" [attr.aria-label]="'Minimum fare, ' + f.coachType" [(ngModel)]="f.minimumFare" /></ng-template>
          <ng-template uiCell="reservationCharge" let-f><input class="input input-sm" type="number" min="0" [attr.aria-label]="'Reservation charge, ' + f.coachType" [(ngModel)]="f.reservationCharge" /></ng-template>
          <ng-template uiCell="otherCharge" let-f><input class="input input-sm" type="number" min="0" [attr.aria-label]="'Other charge, ' + f.coachType" [(ngModel)]="f.otherCharge" /></ng-template>
          <ng-template uiCell="actions" let-f><button type="button" class="btn btn-primary btn-sm" [attr.aria-label]="'Save ' + f.coachType" (click)="save(f)">Save</button></ng-template>
        </ui-data-table>
      </ui-async>
    </ui-card>
  `,
})
export class FaresPage {
  private readonly api = inject(Api);
  protected readonly data = new Loadable<FareRule[]>(() => this.api.get<FareRule[]>('/api/fares', { quiet: true }));
  protected readonly columns: Column<FareRule>[] = [
    { key: 'coachType', label: 'Class' }, { key: 'ratePerKm', label: 'Rate per km', sortable: false }, { key: 'minimumFare', label: 'Minimum', sortable: false },
    { key: 'reservationCharge', label: 'Reservation', sortable: false }, { key: 'otherCharge', label: 'Other', sortable: false }, { key: 'actions', label: '', sortable: false },
  ];

  constructor() {
    void this.data.load();
  }

  protected async save(rule: FareRule) {
    await this.api.change('PUT', `/api/fares/${rule.coachType}`, rule).catch(() => undefined);
  }
}
