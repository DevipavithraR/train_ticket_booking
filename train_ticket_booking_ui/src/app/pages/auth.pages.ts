import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { Auth } from '../core/auth';
import { Field } from '../design-system';

/** Only same-site paths are honoured, so a crafted returnUrl cannot redirect off site. */
export function safeReturnUrl(url: string | null | undefined): string {
  return url && url.startsWith('/') && !url.startsWith('//') && !url.startsWith('/login') ? url : '/';
}

@Component({
  imports: [FormsModule, RouterLink, Field],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="auth-wrap">
      <form class="card card-pad auth-card stack" #form="ngForm" (ngSubmit)="submit()" novalidate>
        <div><h1>Log in</h1><p class="muted">Welcome back. Log in to search and manage your bookings.</p></div>
        @if (problem()) { <div class="alert alert-danger" role="alert">{{ problem() }}</div> }
        <ui-field label="Email" [required]="true" [error]="email.touched && email.invalid ? 'Enter a valid email address' : ''">
          <input class="input" name="email" type="email" required email autocomplete="username" #email="ngModel" [(ngModel)]="model.email" />
        </ui-field>
        <ui-field label="Password" [required]="true" [error]="pw.touched && pw.invalid ? 'Enter your password' : ''">
          <input class="input" name="password" type="password" required autocomplete="current-password" #pw="ngModel" [(ngModel)]="model.password" />
        </ui-field>
        <button class="btn btn-primary btn-block" [disabled]="busy()">@if (busy()) { <span class="spinner"></span> } Log in</button>
        <p class="muted" style="margin:0"><a routerLink="/forgot-password">Forgot your password?</a></p>
        <p class="muted" style="margin:0">New here? <a routerLink="/register">Create an account</a></p>
      </form>
    </div>
  `,
})
export class LoginPage {
  private readonly auth = inject(Auth);
  private readonly router = inject(Router);
  readonly returnUrl = input<string | undefined>();
  protected readonly busy = signal(false);
  protected readonly problem = signal('');
  protected model = { email: '', password: '' };

  constructor() {
    void this.auth.refresh();
  }

  protected async submit() {
    if (!this.model.email || !this.model.password) return;
    this.busy.set(true);
    this.problem.set('');
    try {
      await this.auth.login(this.model.email, this.model.password);
      await this.router.navigateByUrl(safeReturnUrl(this.returnUrl()));
    } catch (e) {
      this.problem.set(errorMessage(e, 'Could not log in'));
    } finally {
      this.busy.set(false);
    }
  }
}

@Component({
  imports: [FormsModule, RouterLink, Field],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="auth-wrap">
      <form class="card card-pad auth-card stack" #form="ngForm" (ngSubmit)="submit()" novalidate>
        <div><h1>Create account</h1><p class="muted">Book tickets, save passengers and track your journeys.</p></div>
        <ui-field label="Full name" [required]="true" [error]="name.touched && name.invalid ? 'Enter your name' : ''">
          <input class="input" name="fullName" required maxlength="100" autocomplete="name" #name="ngModel" [(ngModel)]="model.fullName" />
        </ui-field>
        <ui-field label="Email" [required]="true" [error]="email.touched && email.invalid ? 'Enter a valid email address' : ''">
          <input class="input" name="email" type="email" required email autocomplete="email" #email="ngModel" [(ngModel)]="model.email" />
        </ui-field>
        <ui-field label="Phone (optional)"><input class="input" name="phone" type="tel" autocomplete="tel" [(ngModel)]="model.phone" /></ui-field>
        <ui-field label="Password" hint="8 to 72 characters" [required]="true" [error]="pw.touched && pw.invalid ? 'Use 8 to 72 characters' : ''">
          <input class="input" name="password" type="password" required minlength="8" maxlength="72" autocomplete="new-password" #pw="ngModel" [(ngModel)]="model.password" />
        </ui-field>
        <button class="btn btn-primary btn-block" [disabled]="busy()">@if (busy()) { <span class="spinner"></span> } Register</button>
        <p class="muted" style="margin:0">Already registered? <a routerLink="/login">Log in</a></p>
      </form>
    </div>
  `,
})
export class RegisterPage {
  private readonly api = inject(Api);
  private readonly auth = inject(Auth);
  private readonly router = inject(Router);
  protected readonly busy = signal(false);
  protected model = { fullName: '', email: '', phone: '', password: '' };

  constructor() {
    void this.auth.refresh();
  }

  protected async submit() {
    if (!this.model.fullName || !this.model.email || this.model.password.length < 8) return;
    this.busy.set(true);
    try {
      await this.api.change('POST', '/api/auth/register', { ...this.model, phone: this.model.phone || undefined });
      await this.router.navigateByUrl('/login');
    } catch {
      /* the toast already shows the server message */
    } finally {
      this.busy.set(false);
    }
  }
}

@Component({
  imports: [FormsModule, RouterLink, Field],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="auth-wrap">
      <form class="card card-pad auth-card stack" #form="ngForm" (ngSubmit)="submit()" novalidate>
        <div><h1>Forgot password</h1><p class="muted">Enter your account email and we will send reset instructions.</p></div>
        @if (sent()) {
          <div class="alert alert-success" role="status">If the email is registered, a reset link has been sent. Check your inbox.</div>
        }
        <ui-field label="Email" [required]="true" [error]="email.touched && email.invalid ? 'Enter a valid email address' : ''">
          <input class="input" name="email" type="email" required email autocomplete="username" #email="ngModel" [(ngModel)]="address" />
        </ui-field>
        <button class="btn btn-primary btn-block" [disabled]="busy()">@if (busy()) { <span class="spinner"></span> } Send reset link</button>
        <p class="muted" style="margin:0"><a routerLink="/login">Back to log in</a></p>
      </form>
    </div>
  `,
})
export class ForgotPasswordPage {
  private readonly api = inject(Api);
  protected readonly busy = signal(false);
  protected readonly sent = signal(false);
  protected address = '';

  constructor() {
    void inject(Auth).refresh(); // makes the server issue the CSRF cookie
  }

  protected async submit() {
    if (!this.address) return;
    this.busy.set(true);
    try {
      // The server always answers 200 and never reveals whether the address exists; the UI does the same.
      await this.api.changeWithMessage('POST', '/api/auth/forgot-password', { email: this.address });
      this.sent.set(true);
    } catch {
      /* error toast shown by Api (e.g. rate limit) */
    } finally {
      this.busy.set(false);
    }
  }
}

@Component({
  imports: [FormsModule, RouterLink, Field],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="auth-wrap">
      <form class="card card-pad auth-card stack" #form="ngForm" (ngSubmit)="submit()" novalidate>
        <div><h1>Choose a new password</h1></div>
        @if (!token()) {
          <div class="alert alert-warning" role="alert">This reset link is missing its token. Request a new link.</div>
          <a class="btn btn-secondary" routerLink="/forgot-password">Request a new link</a>
        } @else {
          @if (problem()) { <div class="alert alert-danger" role="alert">{{ problem() }}</div> }
          <ui-field label="New password" hint="8 to 72 characters" [required]="true" [error]="pw.touched && pw.invalid ? 'Use 8 to 72 characters' : ''">
            <input class="input" name="password" type="password" required minlength="8" maxlength="72" autocomplete="new-password" #pw="ngModel" [(ngModel)]="password" />
          </ui-field>
          <ui-field label="Confirm new password" [required]="true" [error]="confirm.touched && confirmValue !== password ? 'Passwords do not match' : ''">
            <input class="input" name="confirm" type="password" required autocomplete="new-password" #confirm="ngModel" [(ngModel)]="confirmValue" />
          </ui-field>
          <button class="btn btn-primary btn-block" [disabled]="busy()">@if (busy()) { <span class="spinner"></span> } Reset password</button>
        }
      </form>
    </div>
  `,
})
export class ResetPasswordPage {
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  /** Bound from the `?token=` query parameter. */
  readonly token = input<string | undefined>();
  protected readonly busy = signal(false);
  protected readonly problem = signal('');
  protected password = '';
  protected confirmValue = '';

  constructor() {
    void inject(Auth).refresh(); // makes the server issue the CSRF cookie
  }

  protected async submit() {
    if (this.password.length < 8 || this.password !== this.confirmValue) return;
    this.busy.set(true);
    this.problem.set('');
    try {
      await this.api.change('POST', '/api/auth/reset-password', { token: this.token(), password: this.password });
      await this.router.navigateByUrl('/login');
    } catch (e) {
      this.problem.set(errorMessage(e, 'The reset link is invalid or has expired'));
    } finally {
      this.busy.set(false);
    }
  }
}
