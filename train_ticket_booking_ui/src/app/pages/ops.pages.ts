import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Api } from '../core/api';
import { Loadable } from '../core/loadable';
import { OutboxEvent, Train, TrainRun } from '../core/models';
import { Async, Card, CellDef, Column, ConfirmDialog, DataTable, Field, Modal, PageHeader, StatusChip, Tabs } from '../design-system';

@Component({
  imports: [FormsModule, DatePipe, PageHeader, Async, DataTable, CellDef, Card, Field, StatusChip, Modal, ConfirmDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-page-header title="Train runs" description="See each dated run of a train, delay it, or cancel it. Cancelling releases and refunds the affected bookings." [crumbs]="[{ label: 'Operations' }, { label: 'Train runs' }]" />
    <div class="stack">
      <ui-card>
        <label class="field" style="max-width:24rem">
          <span class="field-label">Train</span>
          <select class="select" name="train" [ngModel]="trainId() ?? ''" (ngModelChange)="pick($event)">
            <option value="">Choose a train...</option>
            @for (t of trains(); track t.trainId) { <option [value]="t.trainId">{{ t.trainNumber }} {{ t.trainName }}</option> }
          </select>
        </label>
      </ui-card>
      @if (trainId()) {
        <ui-card>
          <ui-async [state]="runs.state()" [error]="runs.error()" (retry)="runs.load()" emptyIcon="calendar" emptyTitle="No runs" emptyText="This train has no dated runs yet. Runs appear once a schedule is published and bookings are made.">
            <ui-data-table [columns]="columns" [rows]="runs.data() ?? []" caption="Runs of the selected train" [pageSize]="10" [defaultSort]="{ key: 'journeyDate', dir: 'asc' }">
              <ng-template uiCell="journeyDate" let-r><time [attr.datetime]="r.journeyDate">{{ r.journeyDate | date: 'EEE, d MMM y' }}</time></ng-template>
              <ng-template uiCell="status" let-r><ui-status-chip [status]="r.status" /></ng-template>
              <ng-template uiCell="delayMinutes" let-r>{{ r.delayMinutes ? r.delayMinutes + ' min' : '-' }}</ng-template>
              <ng-template uiCell="actions" let-r>
                @if (r.status !== 'CANCELLED') {
                  <span class="cluster">
                    <button type="button" class="btn btn-secondary btn-sm" (click)="askDelay(r)">Delay</button>
                    <button type="button" class="btn btn-danger-outline btn-sm" (click)="askCancel(r)">Cancel run</button>
                  </span>
                }
              </ng-template>
            </ui-data-table>
          </ui-async>
        </ui-card>
      }
    </div>

    <ui-modal [open]="delayOpen()" title="Delay this run" (closed)="delayOpen.set(false)">
      <form class="stack" #df="ngForm" (ngSubmit)="doDelay()">
        <p class="muted">{{ target()?.journeyDate | date: 'EEE, d MMM y' }}. Passengers are notified.</p>
        <ui-field label="Delay in minutes" hint="1 to 1440" [required]="true"><input class="input" type="number" name="minutes" min="1" max="1440" required [(ngModel)]="minutes" /></ui-field>
        <ui-field label="Note for passengers"><input class="input" name="note" maxlength="200" [(ngModel)]="note" /></ui-field>
        <div class="modal-actions"><button type="button" class="btn btn-secondary" (click)="delayOpen.set(false)">Close</button><button class="btn btn-primary" [disabled]="df.invalid || busy()">Apply delay</button></div>
      </form>
    </ui-modal>

    <ui-confirm-dialog [open]="cancelOpen()" tone="danger" title="Cancel this run?" [busy]="busy()" confirmLabel="Cancel run" cancelLabel="Keep the run"
      [message]="'Every booking on ' + (target()?.journeyDate ?? '') + ' is cancelled and refunded. This cannot be undone.'" (confirmed)="doCancel()" (cancelled)="cancelOpen.set(false)">
      <ui-field label="Reason (shown to passengers)"><input class="input" name="reason" maxlength="200" [(ngModel)]="reason" /></ui-field>
    </ui-confirm-dialog>
  `,
})
export class RunsPage {
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  /** Selected train, carried in the URL (?trainId=) so a refresh keeps it. */
  readonly trainId = input<string | undefined>();
  protected readonly trains = signal<Train[]>([]);
  protected readonly runs = new Loadable<TrainRun[]>(() => this.api.get<TrainRun[]>(`/api/trains/${this.trainId()}/runs`, { quiet: true }));
  protected readonly target = signal<TrainRun | null>(null);
  protected readonly delayOpen = signal(false);
  protected readonly cancelOpen = signal(false);
  protected readonly busy = signal(false);
  protected minutes: number | null = 30;
  protected note = '';
  protected reason = '';
  protected readonly columns: Column<TrainRun>[] = [
    { key: 'journeyDate', label: 'Journey date' }, { key: 'status', label: 'Status' }, { key: 'delayMinutes', label: 'Delay', numeric: true },
    { key: 'passengers', label: 'Passengers', numeric: true }, { key: 'statusNote', label: 'Note', value: (r) => r.statusNote ?? '' }, { key: 'actions', label: '', sortable: false },
  ];

  constructor() {
    void this.api.get<Train[]>('/api/trains', { quiet: true }).then((t) => this.trains.set(t)).catch(() => undefined);
    effect(() => {
      const id = this.trainId();
      untracked(() => { if (id) void this.runs.load(); });
    });
  }

  protected pick(id: string) {
    void this.router.navigate([], { queryParams: { trainId: id || null }, queryParamsHandling: 'merge' });
  }

  protected askDelay(r: TrainRun) { this.target.set(r); this.delayOpen.set(true); }
  protected askCancel(r: TrainRun) { this.target.set(r); this.cancelOpen.set(true); }

  protected async doDelay() {
    const r = this.target()!;
    this.busy.set(true);
    try {
      await this.api.change('POST', '/api/runs/delay', { trainId: +this.trainId()!, journeyDate: r.journeyDate, minutes: this.minutes, note: this.note || undefined });
      this.delayOpen.set(false);
      await this.runs.load();
    } catch { /* toast */ } finally { this.busy.set(false); }
  }

  protected async doCancel() {
    const r = this.target()!;
    this.busy.set(true);
    try {
      // The server message says how many bookings were affected, and the toast shows it.
      await this.api.change('POST', '/api/runs/cancel', { trainId: +this.trainId()!, journeyDate: r.journeyDate, reason: this.reason || undefined });
      this.cancelOpen.set(false);
      this.reason = '';
      await this.runs.load();
    } catch { /* toast */ } finally { this.busy.set(false); }
  }
}

@Component({
  imports: [DatePipe, PageHeader, Async, DataTable, CellDef, Card, StatusChip, Tabs],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-page-header title="Failed events" description="Notification events that could not be delivered. Replay a dead event once the cause is fixed." [crumbs]="[{ label: 'Operations' }, { label: 'Failed events' }]" />
    <ui-card>
      <ui-tabs [tabs]="tabDefs()" [(selected)]="tab" label="Event filters">
        <ui-async [state]="state()" [error]="data.error()" (retry)="data.load()" emptyIcon="check" [emptyTitle]="tab() === 'dead' ? 'No failed events' : 'No events'" emptyText="Everything has been delivered.">
          <ui-data-table [columns]="columns" [rows]="rows()" caption="Outbox events" [searchable]="true" [pageSize]="10" [defaultSort]="{ key: 'createdAt', dir: 'desc' }">
            <ng-template uiCell="status" let-e><ui-status-chip [status]="e.status" /></ng-template>
            <ng-template uiCell="createdAt" let-e><time [attr.datetime]="e.createdAt">{{ e.createdAt | date: 'd MMM, HH:mm' }}</time></ng-template>
            <ng-template uiCell="lastError" let-e><span style="word-break:break-word">{{ e.lastError ?? '-' }}</span></ng-template>
            <ng-template uiCell="actions" let-e>@if (e.status === 'DEAD') { <button type="button" class="btn btn-primary btn-sm" [disabled]="replaying() === e.eventId" [attr.aria-label]="'Replay event ' + e.eventId" (click)="replay(e)">Replay</button> }</ng-template>
          </ui-data-table>
        </ui-async>
      </ui-tabs>
    </ui-card>
  `,
})
export class OutboxPage {
  private readonly api = inject(Api);
  protected readonly data = new Loadable<OutboxEvent[]>(() => this.api.get<OutboxEvent[]>('/api/outbox', { quiet: true }));
  protected readonly tab = signal('dead');
  protected readonly replaying = signal<number | null>(null);
  protected readonly rows = computed(() => (this.data.data() ?? []).filter((e) => this.tab() === 'all' || e.status === 'DEAD'));
  protected readonly state = computed(() => (this.data.state() === 'ready' && !this.rows().length ? 'empty' : this.data.state()));
  protected readonly tabDefs = computed(() => [
    { id: 'dead', label: 'Dead', count: (this.data.data() ?? []).filter((e) => e.status === 'DEAD').length },
    { id: 'all', label: 'All events', count: this.data.data()?.length },
  ]);
  protected readonly columns: Column<OutboxEvent>[] = [
    { key: 'eventId', label: 'ID', numeric: true }, { key: 'eventType', label: 'Type' }, { key: 'aggregate', label: 'Aggregate', value: (e) => `${e.aggregateType} ${e.aggregateId}` },
    { key: 'status', label: 'Status' }, { key: 'attempts', label: 'Attempts', numeric: true }, { key: 'lastError', label: 'Last error', value: (e) => e.lastError ?? '' },
    { key: 'createdAt', label: 'Created' }, { key: 'actions', label: '', sortable: false },
  ];

  constructor() {
    void this.data.load();
  }

  protected async replay(e: OutboxEvent) {
    this.replaying.set(e.eventId);
    try {
      await this.api.change('POST', `/api/outbox/${e.eventId}/replay`);
      await this.data.load();
    } catch { /* toast */ } finally { this.replaying.set(null); }
  }
}
