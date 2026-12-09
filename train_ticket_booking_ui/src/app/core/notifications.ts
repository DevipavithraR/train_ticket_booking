import { Injectable, effect, inject, signal } from '@angular/core';
import { Api } from './api';
import { Auth } from './auth';
import { Notification, NotificationPage } from './models';

const POLL_MS = 30_000;

/** Unread badge polling (every 30 s, paused while the tab is hidden) and notification actions. */
@Injectable({ providedIn: 'root' })
export class Notifications {
  private readonly api = inject(Api);
  private readonly auth = inject(Auth);
  readonly unread = signal(0);
  readonly recent = signal<Notification[]>([]);
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    effect(() => {
      if (this.auth.user() && this.auth.can('NOTIFICATION_READ')) this.start();
      else this.stop();
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && this.timer) void this.poll();
    });
  }

  async poll() {
    if (document.hidden) return;
    try {
      const page = await this.api.get<NotificationPage>('/api/notifications?size=1', { quiet: true });
      this.unread.set(page.unread);
    } catch {
      /* polling is best-effort */
    }
  }

  async loadRecent() {
    const page = await this.api.get<NotificationPage>('/api/notifications?size=6', { quiet: true });
    this.recent.set(page.items);
    this.unread.set(page.unread);
  }

  async markRead(id: number) {
    await this.api.change('POST', `/api/notifications/${id}/read`).catch(() => undefined);
    this.recent.update((l) => l.map((n) => (n.notificationId === id ? { ...n, readAt: n.readAt ?? new Date().toISOString() } : n)));
    await this.poll();
  }

  async markAllRead() {
    await this.api.change('POST', '/api/notifications/read-all');
    this.unread.set(0);
    this.recent.update((l) => l.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })));
  }

  private start() {
    if (this.timer) return;
    void this.poll();
    this.timer = setInterval(() => void this.poll(), POLL_MS);
  }

  private stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.unread.set(0);
    this.recent.set([]);
  }
}
