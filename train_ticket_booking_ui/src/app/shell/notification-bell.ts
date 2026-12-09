import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, HostListener, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Notifications } from '../core/notifications';
import { Notification } from '../core/models';
import { Icon } from '../design-system';

@Component({
  selector: 'app-notification-bell',
  imports: [Icon, DatePipe, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="menu-wrap">
      <button type="button" class="icon-btn" aria-haspopup="true" [attr.aria-expanded]="open()" (click)="toggle()"
        [attr.aria-label]="'Notifications' + (n.unread() ? ', ' + n.unread() + ' unread' : '')">
        <ui-icon name="bell" />
        @if (n.unread() > 0) { <span class="count-badge" aria-hidden="true">{{ n.unread() > 99 ? '99+' : n.unread() }}</span> }
      </button>
      @if (open()) {
        <div class="menu menu-wide" role="region" aria-label="Recent notifications">
          <div class="menu-head">
            <span>Notifications</span>
            <button type="button" class="link-btn" [disabled]="!n.unread()" (click)="n.markAllRead()">Mark all read</button>
          </div>
          @for (item of n.recent(); track item.notificationId) {
            <button type="button" class="notif" [class.unread]="!item.readAt" (click)="go(item)">
              <span class="n-title">{{ item.title }}@if (!item.readAt) { <span class="sr-only"> (unread)</span> }</span>
              <span class="n-body" style="display:block">{{ item.body }}</span>
              <span class="n-time">{{ item.createdAt | date: 'd MMM, HH:mm' }}</span>
            </button>
          } @empty {
            <p class="muted" style="padding: var(--space-4); margin: 0">You are all caught up.</p>
          }
          <a class="menu-item" routerLink="/notifications" (click)="open.set(false)">View all notifications</a>
        </div>
      }
    </div>
  `,
})
export class NotificationBell {
  protected readonly n = inject(Notifications);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly open = signal(false);

  async toggle() {
    this.open.update((v) => !v);
    if (this.open()) await this.n.loadRecent().catch(() => undefined);
  }

  protected async go(item: Notification) {
    this.open.set(false);
    if (!item.readAt) await this.n.markRead(item.notificationId);
    if (item.link?.startsWith('/')) await this.router.navigateByUrl(item.link);
  }

  @HostListener('document:click', ['$event'])
  onDoc(event: Event) {
    if (!this.host.nativeElement.contains(event.target as Node)) this.open.set(false);
  }

  @HostListener('keydown.escape')
  onEscape() {
    this.open.set(false);
  }
}
