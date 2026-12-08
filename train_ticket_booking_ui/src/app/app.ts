import { Component, inject } from '@angular/core';
import { NavigationStart, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Notice } from './core/api';
import { Auth } from './core/auth';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <header>
      <span class="brand">Train Ticket Booking</span>
      @if (auth.user(); as user) {
        @for (link of links; track link.path) {
          @if (auth.can(...link.any)) {
            <a [routerLink]="link.path" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }">{{ link.label }}</a>
          }
        }
        <span class="spacer"></span>
        <span>{{ user.fullName }}</span>
        <button (click)="logout()">Log out</button>
      }
    </header>
    <main>
      @if (notice.current(); as n) {
        <div class="notice" [class.error]="n.error" role="status">{{ n.text }}</div>
      }
      <router-outlet />
    </main>
  `,
})
export class App {
  protected readonly auth = inject(Auth);
  protected readonly notice = inject(Notice);
  private readonly router = inject(Router);

  protected readonly links = [
    { path: '/', label: 'Search', any: ['TRAIN_READ'] },
    { path: '/bookings', label: 'My bookings', any: ['BOOKING_READ'] },
    { path: '/manage/bookings', label: 'All bookings', any: ['BOOKING_ACCESS_ALL', 'BOOKING_ACCESS_STATION'] },
    { path: '/manage/stations', label: 'Stations', any: ['STATION_CREATE', 'STATION_UPDATE'] },
    { path: '/manage/trains', label: 'Trains', any: ['TRAIN_CREATE', 'TRAIN_UPDATE', 'SCHEDULE_MANAGE'] },
    { path: '/manage/fares', label: 'Fares', any: ['FARE_MANAGE'] },
    { path: '/manage/refunds', label: 'Refunds', any: ['PAYMENT_READ'] },
    { path: '/manage/reports', label: 'Reports', any: ['REPORT_READ'] },
    { path: '/manage/users', label: 'Users', any: ['USER_READ'] },
    { path: '/manage/roles', label: 'Roles', any: ['ROLE_READ'] },
    { path: '/manage/api-rules', label: 'API rules', any: ['ENDPOINT_READ'] },
    { path: '/manage/audit', label: 'Audit', any: ['AUDIT_READ'] },
  ];

  constructor() {
    // A message survives the navigation it was raised just before, then clears on the next one.
    let carried: unknown = null;
    this.router.events.subscribe((event) => {
      if (event instanceof NavigationStart) {
        if (carried === this.notice.current()) this.notice.clear();
        carried = this.notice.current();
      }
    });
  }

  protected async logout() {
    await this.auth.logout();
    await this.router.navigateByUrl('/login');
  }
}
