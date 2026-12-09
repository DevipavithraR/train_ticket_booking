import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api } from '../core/api';
import { Loadable } from '../core/loadable';
import { Gender, SavedPassenger, UserProfile } from '../core/models';
import { Async, Card, Field, Icon, PageHeader } from '../design-system';

@Component({
  imports: [FormsModule, PageHeader, Async, Card, Field, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-page-header title="Profile" description="Your contact details and the passengers you travel with." [crumbs]="[{ label: 'Home', link: '/' }, { label: 'Profile' }]" />
    <div class="grid-2" style="align-items:start">
      <ui-card title="Your details">
        <ui-async [state]="profile.state()" [error]="profile.error()" (retry)="profile.load()" skeletonVariant="rows" [skeletonCount]="3">
          <form class="stack" #pf="ngForm" (ngSubmit)="save()" novalidate>
            <ui-field label="Email" hint="Your login. It cannot be changed here."><input class="input" [value]="profile.data()?.email ?? ''" disabled /></ui-field>
            <ui-field label="Full name" [required]="true" [error]="nm.touched && nm.invalid ? 'Enter your name' : ''">
              <input class="input" name="fullName" required maxlength="100" #nm="ngModel" [(ngModel)]="form.fullName" />
            </ui-field>
            <ui-field label="Phone"><input class="input" name="phone" type="tel" autocomplete="tel" [(ngModel)]="form.phone" /></ui-field>
            <label class="check"><input type="checkbox" name="emailNotifications" [(ngModel)]="form.emailNotifications" />Send me booking updates by email</label>
            <div><button class="btn btn-primary" [disabled]="saving()">@if (saving()) { <span class="spinner"></span> } Save changes</button></div>
          </form>
        </ui-async>
      </ui-card>

      <ui-card title="Saved passengers">
        <ui-async [state]="saved.state()" [error]="saved.error()" (retry)="saved.load()" emptyIcon="users" emptyTitle="No saved passengers" emptyText="Save people you travel with to fill in bookings faster." skeletonVariant="lines">
          <ul style="list-style:none;margin:0 0 var(--space-4);padding:0" class="stack-sm">
            @for (p of saved.data(); track p.savedPassengerId) {
              <li class="cluster" style="justify-content:space-between;border:1px solid var(--border-subtle);border-radius:var(--radius-md);padding:var(--space-2) var(--space-3)">
                <span><strong>{{ p.name }}</strong> <span class="muted">{{ p.age }}, {{ p.gender.toLowerCase() }}@if (p.berthPreference) { , {{ p.berthPreference }} }</span></span>
                <button type="button" class="btn btn-ghost btn-sm" [attr.aria-label]="'Remove ' + p.name" (click)="remove(p)"><ui-icon name="trash" />Remove</button>
              </li>
            }
          </ul>
        </ui-async>
        <form class="stack" #sf="ngForm" (ngSubmit)="add(sf)" novalidate>
          <h3 style="font-size:var(--text-md);margin:0">Add a passenger</h3>
          <div class="grid-2">
            <ui-field label="Name" [required]="true"><input class="input" name="pname" required maxlength="100" [(ngModel)]="draft.name" /></ui-field>
            <ui-field label="Age" [required]="true"><input class="input" name="page" type="number" required min="1" max="120" [(ngModel)]="draft.age" /></ui-field>
            <ui-field label="Gender"><select class="select" name="pgender" [(ngModel)]="draft.gender"><option value="FEMALE">Female</option><option value="MALE">Male</option><option value="OTHER">Other</option></select></ui-field>
            <ui-field label="Berth preference">
              <select class="select" name="pberth" [(ngModel)]="draft.berthPreference">
                <option value="">No preference</option>
                @for (b of berths; track b) { <option [value]="b">{{ b }}</option> }
              </select>
            </ui-field>
          </div>
          <div><button class="btn btn-secondary" [disabled]="sf.invalid || adding()"><ui-icon name="plus" />Add passenger</button></div>
        </form>
      </ui-card>
    </div>
  `,
})
export class ProfilePage {
  private readonly api = inject(Api);
  protected readonly profile = new Loadable<UserProfile>(() => this.api.get<UserProfile>('/api/profile', { quiet: true }));
  protected readonly saved = new Loadable<SavedPassenger[]>(() => this.api.get<SavedPassenger[]>('/api/profile/passengers', { quiet: true }));
  protected readonly saving = signal(false);
  protected readonly adding = signal(false);
  protected readonly berths = ['LOWER', 'MIDDLE', 'UPPER', 'SIDE_LOWER', 'SIDE_UPPER', 'WINDOW', 'AISLE'];
  protected form = { fullName: '', phone: '', emailNotifications: true };
  protected draft = this.blank();

  constructor() {
    void this.profile.load().then(() => {
      const p = this.profile.data();
      if (p) this.form = { fullName: p.fullName, phone: p.phone ?? '', emailNotifications: p.emailNotifications };
    });
    void this.saved.load();
  }

  private blank() {
    return { name: '', age: null as number | null, gender: 'FEMALE' as Gender, berthPreference: '' };
  }

  protected async save() {
    if (!this.form.fullName.trim()) return;
    this.saving.set(true);
    try {
      await this.api.change('PUT', '/api/profile', { fullName: this.form.fullName.trim(), phone: this.form.phone || null, emailNotifications: this.form.emailNotifications });
    } catch { /* toast */ } finally {
      this.saving.set(false);
    }
  }

  protected async add(f: { resetForm: (v?: unknown) => void }) {
    this.adding.set(true);
    try {
      await this.api.change('POST', '/api/profile/passengers', { ...this.draft, berthPreference: this.draft.berthPreference || undefined });
      this.draft = this.blank();
      f.resetForm(this.draft);
      await this.saved.load();
    } catch { /* toast */ } finally {
      this.adding.set(false);
    }
  }

  protected async remove(p: SavedPassenger) {
    await this.api.change('DELETE', `/api/profile/passengers/${p.savedPassengerId}`).catch(() => undefined);
    await this.saved.load();
  }
}
