import { CurrencyPipe, DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { Auth } from '../core/auth';
import { Itinerary, SearchResult, Station } from '../core/models';
import { StationDirectory, formatDuration, minutesBetween, stationDetail, stationLabel, todayIso } from '../core/stations';
import { Async, Combobox, Icon, PageHeader, Tabs } from '../design-system';
import { ViewState } from '../core/loadable';

@Component({
  imports: [FormsModule, RouterLink, DatePipe, CurrencyPipe, Combobox, Icon, PageHeader, Tabs, Async],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-page-header title="Search trains" description="Find direct trains, or plan a journey with one change." />

    <form class="card card-pad" (ngSubmit)="submit()" #form="ngForm" aria-label="Train search">
      <div class="search-grid">
        <ui-combobox label="From" placeholder="Station or city" [required]="true" [fetcher]="directory.search" [display]="label" [detail]="detail" [(value)]="fromStation" />
        <button type="button" class="icon-btn swap" (click)="swap()" aria-label="Swap origin and destination"><ui-icon name="swap" /></button>
        <ui-combobox label="To" placeholder="Station or city" [required]="true" [fetcher]="directory.search" [display]="label" [detail]="detail" [(value)]="toStation" />
        <label class="field">
          <span class="field-label">Journey date <span class="req" aria-hidden="true">*</span></span>
          <input class="input" type="date" name="date" required [min]="minDate" [(ngModel)]="dateValue" />
        </label>
        <button class="btn btn-primary btn-lg" [disabled]="!canSearch()">Search</button>
      </div>
      @if (fromStation() && toStation() && fromStation()!.stationId === toStation()!.stationId) {
        <p class="field-error" role="alert" style="margin:var(--space-3) 0 0">Origin and destination must differ.</p>
      }
    </form>

    <div style="margin-top: var(--space-5)">
      @if (searched()) {
        <ui-tabs [tabs]="[{ id: 'direct', label: 'Direct trains' }, { id: 'plan', label: 'Plan with a change' }]" [selected]="mode() === 'plan' ? 'plan' : 'direct'" (selectedChange)="setMode($event)" label="Search type">
          <ui-async [state]="state()" [error]="error()" (retry)="reload()" emptyIcon="train" skeletonVariant="block" [skeletonCount]="3"
            [emptyTitle]="mode() === 'plan' ? 'No journeys found' : 'No trains on that date'"
            [emptyText]="mode() === 'plan' ? 'No direct or one-change journey is available for that date. Try another date.' : 'No trains run this journey on that date. Try another date, or plan with a change.'">
            @if (mode() === 'plan') {
              <ul class="stack" style="list-style:none;margin:0;padding:0">
                @for (it of plans(); track $index) {
                  <li class="card card-pad card-interactive">
                    <div class="cluster" style="justify-content:space-between;margin-bottom:var(--space-3)">
                      <strong>{{ it.transfers === 0 ? 'Direct' : it.transfers + ' change' }}</strong>
                      <span class="muted num">Total {{ dur(it.totalMinutes) }}@if (it.layoverMinutes) { , layover {{ dur(it.layoverMinutes) }} }</span>
                    </div>
                    <ol class="stack-sm" style="list-style:none;margin:0;padding:0">
                      @for (leg of it.legs; track $index) {
                        <li class="cluster" style="justify-content:space-between">
                          <span><strong>{{ leg.trainNumber }}</strong> {{ leg.trainName }}<br />
                            <span class="muted">{{ leg.from }} <ui-icon name="arrow-right" /> {{ leg.to }}</span></span>
                          <span class="num">{{ leg.departure | date: 'd MMM, HH:mm' }} to {{ leg.arrival | date: 'HH:mm' }}</span>
                          @if (legLink(leg); as q) { <a class="btn btn-secondary btn-sm" routerLink="/" [queryParams]="q">See classes and book</a> }
                        </li>
                      }
                    </ol>
                  </li>
                }
              </ul>
            } @else {
              <ul class="stack" style="list-style:none;margin:0;padding:0">
                @for (t of direct(); track t.trainId) {
                  <li class="card card-pad card-interactive">
                    <div class="train-row">
                      <div>
                        <h2 style="margin:0;font-size:var(--text-lg)"><span class="num">{{ t.trainNumber }}</span> {{ t.trainName }}</h2>
                        <p class="muted" style="margin:0">{{ t.distanceKm }} km</p>
                      </div>
                      <div class="times num" aria-label="Departure and arrival">
                        <strong>{{ t.departure | date: 'HH:mm' }}</strong>
                        <span class="muted"><ui-icon name="clock" /> {{ dur(minutes(t)) }}</span>
                        <strong>{{ t.arrival | date: 'HH:mm' }}</strong>
                      </div>
                      <div class="muted num">{{ t.departure | date: 'EEE, d MMM' }}</div>
                    </div>
                    <div class="cluster" style="margin-top:var(--space-3)" role="group" [attr.aria-label]="'Classes on ' + t.trainName">
                      @for (c of t.classes; track c.coachType) {
                        @if (canBook()) {
                          <a class="chip-link" [class.is-full]="c.availableSeats === 0" routerLink="/book" [queryParams]="bookParams(t, c.coachType)"
                            [attr.aria-label]="c.coachType + ', ' + (c.fare | currency: 'INR') + ', ' + (c.availableSeats ? c.availableSeats + ' seats left' : 'full, waiting list') + '. Book'">
                            <span class="chip-class">{{ c.coachType }}</span>
                            <span class="chip-fare">{{ c.fare | currency: 'INR' : 'symbol' : '1.0-0' }}</span>
                            <span class="chip-seats">{{ c.availableSeats ? c.availableSeats + ' seats left' : 'Full: waiting list' }}</span>
                          </a>
                        } @else {
                          <span class="chip-link"><span class="chip-class">{{ c.coachType }}</span><span class="chip-fare">{{ c.fare | currency: 'INR' : 'symbol' : '1.0-0' }}</span><span class="chip-seats">{{ c.availableSeats }} seats left</span></span>
                        }
                      }
                    </div>
                  </li>
                }
              </ul>
            }
          </ui-async>
        </ui-tabs>
      } @else {
        <div class="card card-pad"><div class="empty"><ui-icon name="train" /><h3>Where to?</h3><p>Pick an origin, a destination and a date to see available trains.</p></div></div>
      }
    </div>
  `,
  styles: `
    .search-grid { display: grid; gap: var(--space-3); grid-template-columns: 1fr; align-items: end; }
    .swap { justify-self: center; border: 1px solid var(--border); }
    @media (min-width: 1024px) { .search-grid { grid-template-columns: 1fr auto 1fr 11rem auto; } .swap { margin-bottom: 0; } }
    .train-row { display: grid; gap: var(--space-3); grid-template-columns: 1fr; align-items: center; }
    .times { display: flex; gap: var(--space-3); align-items: center; font-size: var(--text-lg); }
    @media (min-width: 640px) { .train-row { grid-template-columns: 1fr auto auto; } }
  `,
})
export class SearchPage {
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  protected readonly auth = inject(Auth);
  protected readonly directory = inject(StationDirectory);
  // Deep link state: all of it lives in the URL so a refresh restores the search.
  readonly from = input<string | undefined>();
  readonly to = input<string | undefined>();
  readonly date = input<string | undefined>();
  readonly mode = input<string | undefined>();

  protected readonly label = stationLabel;
  protected readonly detail = stationDetail;
  protected readonly minDate = todayIso();
  protected readonly fromStation = signal<Station | null>(null);
  protected readonly toStation = signal<Station | null>(null);
  protected dateValue = todayIso();
  protected readonly state = signal<ViewState>('loading');
  protected readonly error = signal<string | null>(null);
  protected readonly direct = signal<SearchResult[]>([]);
  protected readonly plans = signal<Itinerary[]>([]);
  protected readonly searched = computed(() => !!(this.from() && this.to() && this.date()));
  protected readonly canSearch = computed(() => !!this.fromStation() && !!this.toStation() && this.fromStation()!.stationId !== this.toStation()!.stationId);
  protected readonly canBook = computed(() => this.auth.can('BOOKING_CREATE'));
  private stations: Station[] = [];
  private readonly nonce = signal(0);

  constructor() {
    void this.directory.list().then((list) => {
      this.stations = list;
      this.hydrate();
    }).catch(() => undefined);
    effect(() => {
      this.from(); this.to(); this.date();
      untracked(() => this.hydrate());
    });
    effect(() => {
      const f = this.from(), t = this.to(), d = this.date(), m = this.mode();
      this.nonce();
      if (f && t && d) untracked(() => void this.run(+f, +t, d, m === 'plan'));
    });
  }

  protected dur = formatDuration;
  protected minutes = (t: SearchResult) => minutesBetween(t.departure, t.arrival);

  /** Restore the comboboxes and date from the URL (e.g. after a refresh). */
  private hydrate() {
    const f = this.from(), t = this.to(), d = this.date();
    if (d) this.dateValue = d;
    const find = (id?: string) => this.stations.find((s) => String(s.stationId) === id) ?? null;
    if (f && this.fromStation()?.stationId !== +f) this.fromStation.set(find(f));
    if (t && this.toStation()?.stationId !== +t) this.toStation.set(find(t));
  }

  protected swap() {
    const a = this.fromStation();
    this.fromStation.set(this.toStation());
    this.toStation.set(a);
  }

  protected submit() {
    if (!this.canSearch()) return;
    void this.navigate(this.mode() === 'plan' ? 'plan' : undefined);
    this.nonce.update((n) => n + 1);
  }

  protected setMode(id: string) {
    void this.navigate(id === 'plan' ? 'plan' : undefined);
  }

  protected reload() {
    this.nonce.update((n) => n + 1);
  }

  private navigate(mode?: string) {
    return this.router.navigate([], {
      queryParams: { from: this.fromStation()?.stationId ?? this.from(), to: this.toStation()?.stationId ?? this.to(), date: this.dateValue, mode: mode ?? null },
    });
  }

  private async run(source: number, destination: number, date: string, plan: boolean) {
    this.state.set('loading');
    this.error.set(null);
    const q = `source=${source}&destination=${destination}&date=${date}`;
    try {
      if (plan) {
        const list = await this.api.get<Itinerary[]>(`/api/journeys/plan?${q}`, { quiet: true });
        this.plans.set(list);
        this.state.set(list.length ? 'ready' : 'empty');
      } else {
        const list = await this.api.get<SearchResult[]>(`/api/trains/search?${q}`, { quiet: true });
        this.direct.set(list);
        this.state.set(list.length ? 'ready' : 'empty');
      }
    } catch (e) {
      this.error.set(errorMessage(e, 'Search failed'));
      this.state.set('error');
    }
  }

  protected bookParams(t: SearchResult, travelClass: string) {
    return {
      trainId: t.trainId,
      train: `${t.trainNumber} ${t.trainName}`,
      source: this.from(),
      destination: this.to(),
      date: this.date(),
      travelClass,
      dep: t.departure,
      arr: t.arrival,
      from: this.fromStation()?.stationName,
      to: this.toStation()?.stationName,
    };
  }

  protected legLink(leg: Itinerary['legs'][number]) {
    const a = this.stations.find((s) => s.stationName === leg.from);
    const b = this.stations.find((s) => s.stationName === leg.to);
    return a && b ? { from: a.stationId, to: b.stationId, date: leg.departure.slice(0, 10) } : null;
  }
}
