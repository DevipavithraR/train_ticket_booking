import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { Notification, NotificationPage as Page } from '../core/models';
import { Notifications } from '../core/notifications';
import { ViewState } from '../core/loadable';
import { Async, PageHeader } from '../design-system';

@Component({
  imports: [DatePipe, PageHeader, Async],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-page-header title="Notifications" description="Updates about your bookings, waiting list and train runs." [crumbs]="[{ label: 'Home', link: '/' }, { label: 'Notifications' }]">
      <button actions type="button" class="btn btn-secondary" [disabled]="!bell.unread()" (click)="markAll()">Mark all as read</button>
    </ui-page-header>
    <ui-async [state]="state()" [error]="error()" (retry)="load(true)" emptyIcon="bell" emptyTitle="You are all caught up" emptyText="New notifications will show up here.">
      <div class="card" style="overflow:hidden">
        <ul style="list-style:none;margin:0;padding:0">
          @for (n of items(); track n.notificationId) {
            <li>
              <button type="button" class="notif" [class.unread]="!n.readAt" (click)="open(n)">
                <span class="n-title">{{ n.title }}@if (!n.readAt) { <span class="sr-only"> (unread)</span> }</span>
                <span class="n-body" style="display:block">{{ n.body }}</span>
                <span class="n-time"><time [attr.datetime]="n.createdAt">{{ n.createdAt | date: 'd MMM y, HH:mm' }}</time></span>
              </button>
            </li>
          }
        </ul>
      </div>
      @if (next()) {
        <div style="text-align:center;margin-top:var(--space-4)"><button type="button" class="btn btn-secondary" [disabled]="loadingMore()" (click)="load(false)">@if (loadingMore()) { <span class="spinner"></span> } Load older</button></div>
      }
    </ui-async>
  `,
})
export class NotificationsPage {
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  protected readonly bell = inject(Notifications);
  protected readonly items = signal<Notification[]>([]);
  protected readonly next = signal('');
  protected readonly state = signal<ViewState>('loading');
  protected readonly error = signal<string | null>(null);
  protected readonly loadingMore = signal(false);

  constructor() {
    void this.load(true);
  }

  /** Keyset pagination: `next` is the cursor for the following (older) page, "" when there is none. */
  protected async load(reset: boolean) {
    if (reset) { this.state.set('loading'); this.items.set([]); this.next.set(''); } else this.loadingMore.set(true);
    try {
      const cursor = reset || !this.next() ? '' : `&before=${encodeURIComponent(this.next())}`;
      const page = await this.api.get<Page>(`/api/notifications?size=20${cursor}`, { quiet: true });
      this.items.update((l) => [...l, ...page.items]);
      this.next.set(page.next ?? '');
      this.bell.unread.set(page.unread);
      this.state.set(this.items().length ? 'ready' : 'empty');
    } catch (e) {
      this.error.set(errorMessage(e, 'Notifications could not be loaded'));
      if (reset) this.state.set('error');
    } finally {
      this.loadingMore.set(false);
    }
  }

  protected async open(n: Notification) {
    if (!n.readAt) {
      await this.bell.markRead(n.notificationId);
      this.items.update((l) => l.map((x) => (x.notificationId === n.notificationId ? { ...x, readAt: new Date().toISOString() } : x)));
    }
    if (n.link?.startsWith('/')) await this.router.navigateByUrl(n.link);
  }

  protected async markAll() {
    await this.bell.markAllRead();
    this.items.update((l) => l.map((x) => ({ ...x, readAt: x.readAt ?? new Date().toISOString() })));
  }
}
