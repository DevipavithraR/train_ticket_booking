import { ChangeDetectionStrategy, Component, ElementRef, HostListener, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { Auth } from './core/auth';
import { isStaff, visibleGroups, CUSTOMER_LINKS } from './core/nav';
import { Notifications } from './core/notifications';
import { ThemeService } from './core/theme';
import { Icon, LoadingBarView, ToastHost } from './design-system';
import { NotificationBell } from './shell/notification-bell';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Icon, ToastHost, LoadingBarView, NotificationBell],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-loading-bar />
    <a class="skip-link" href="#main" (click)="skip($event)">Skip to content</a>
    <div class="shell">
      <header class="topbar">
        @if (staff()) {
          <button type="button" class="icon-btn menu-btn" aria-label="Open navigation" [attr.aria-expanded]="navOpen()" aria-controls="sidenav" (click)="navOpen.set(!navOpen())"><ui-icon name="menu" /></button>
          <button type="button" class="icon-btn collapse-btn" [attr.aria-label]="collapsed() ? 'Expand navigation' : 'Collapse navigation'" aria-controls="sidenav" (click)="collapsed.set(!collapsed())"><ui-icon name="panel" /></button>
        }
        <a class="brand" routerLink="/" aria-label="Train Ticket Booking home"><ui-icon name="train" /><span class="brand-text">Train Ticket Booking</span></a>
        @if (auth.user() && !staff()) {
          <nav class="topnav" aria-label="Main">
            @for (l of customerLinks(); track l.path) {
              <a [routerLink]="l.path" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: !!l.exact }">{{ l.label }}</a>
            }
          </nav>
        }
        <span class="spacer"></span>
        <button type="button" class="icon-btn" (click)="theme.toggle()" [attr.aria-label]="theme.theme() === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'">
          <ui-icon [name]="theme.theme() === 'dark' ? 'sun' : 'moon'" />
        </button>
        @if (auth.user(); as user) {
          @if (auth.can('NOTIFICATION_READ')) { <app-notification-bell /> }
          <div class="menu-wrap">
            <button type="button" class="btn btn-ghost" aria-haspopup="true" [attr.aria-expanded]="userMenu()" (click)="userMenu.set(!userMenu())">
              <ui-icon name="user" /><span class="brand-text">{{ user.fullName }}</span><ui-icon name="chevron-down" />
            </button>
            @if (userMenu()) {
              <div class="menu" role="menu" aria-label="Account">
                <div class="menu-head"><span style="font-size: var(--text-sm)">{{ user.email }}</span></div>
                @if (auth.can('PROFILE_MANAGE')) { <a class="menu-item" role="menuitem" routerLink="/profile" (click)="userMenu.set(false)"><ui-icon name="user" />Profile and saved passengers</a> }
                <a class="menu-item" role="menuitem" routerLink="/notifications" (click)="userMenu.set(false)"><ui-icon name="bell" />Notifications</a>
                <button type="button" class="menu-item" role="menuitem" (click)="logout()"><ui-icon name="log-out" />Log out</button>
              </div>
            }
          </div>
        } @else {
          <a class="btn btn-secondary btn-sm" routerLink="/login">Log in</a>
          <a class="btn btn-primary btn-sm" routerLink="/register">Register</a>
        }
      </header>
      @if (auth.user() && !staff() && customerLinks().length) {
        <nav class="mobile-links" aria-label="Main (mobile)">
          @for (l of customerLinks(); track l.path) {
            <a [routerLink]="l.path" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: !!l.exact }">{{ l.label }}</a>
          }
        </nav>
      }
      <div class="body-row">
        @if (staff()) {
          <div class="nav-scrim" [class.is-open]="navOpen()" (click)="navOpen.set(false)"></div>
          <nav id="sidenav" class="sidenav" [class.is-collapsed]="collapsed()" [class.is-open]="navOpen()" aria-label="Staff navigation">
            @for (g of groups(); track g.title) {
              <h2>{{ g.title }}</h2>
              <ul>
                @for (i of g.items; track i.path) {
                  <li>
                    <a [routerLink]="i.path" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: !!i.exact }" [attr.title]="collapsed() ? i.label : null" (click)="navOpen.set(false)">
                      <ui-icon [name]="i.icon" /><span class="nav-label">{{ i.label }}</span>
                    </a>
                  </li>
                }
              </ul>
            }
          </nav>
        }
        <main id="main" class="main" tabindex="-1"><div class="container"><router-outlet /></div></main>
      </div>
    </div>
    <ui-toast-host />
  `,
})
export class App {
  protected readonly auth = inject(Auth);
  protected readonly theme = inject(ThemeService);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly navOpen = signal(false);
  protected readonly collapsed = signal(false);
  protected readonly userMenu = signal(false);
  protected readonly staff = computed(() => !!this.auth.user() && isStaff((...p) => this.auth.can(...p)));
  protected readonly groups = computed(() => visibleGroups((...p) => this.auth.can(...p)));
  protected readonly customerLinks = computed(() => CUSTOMER_LINKS.filter((l) => this.auth.can(...l.any)));

  constructor() {
    inject(Notifications); // starts unread polling while signed in
    // Move focus to the page heading after each navigation so keyboard and screen reader users land on the new page.
    let first = true;
    this.router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe(() => {
      this.userMenu.set(false);
      if (first) {
        first = false;
        return;
      }
      setTimeout(() => (document.getElementById('page-title') ?? document.getElementById('main'))?.focus({ preventScroll: false }));
    });
  }

  protected skip(event: Event) {
    event.preventDefault();
    document.getElementById('main')?.focus();
  }

  protected async logout() {
    this.userMenu.set(false);
    await this.auth.logout();
    await this.router.navigateByUrl('/login');
  }

  @HostListener('document:click', ['$event'])
  onDocClick(event: Event) {
    if (this.userMenu() && !(event.target as HTMLElement).closest('.menu-wrap')) this.userMenu.set(false);
  }

  @HostListener('document:keydown.escape')
  onEscape() {
    this.userMenu.set(false);
    this.navOpen.set(false);
  }
}
