import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Api } from '../core/api';
import { Auth } from '../core/auth';

@Component({
  imports: [FormsModule, RouterLink],
  template: `
    <form class="card narrow" #form="ngForm" (ngSubmit)="submit()">
      <h1>Log in</h1>
      <div class="row"><label>Email <input name="email" type="email" required email autocomplete="username" [(ngModel)]="email" /></label></div>
      <div class="row"><label>Password <input name="password" type="password" required autocomplete="current-password" [(ngModel)]="password" /></label></div>
      <button [disabled]="form.invalid">Log in</button>
      <p class="muted">New here? <a routerLink="/register">Create an account</a></p>
    </form>
  `,
})
export class LoginPage {
  private readonly auth = inject(Auth);
  private readonly router = inject(Router);
  email = '';
  password = '';

  constructor() {
    void this.auth.refresh();
  }

  async submit() {
    await this.auth.login(this.email, this.password);
    await this.router.navigateByUrl('/');
  }
}

@Component({
  imports: [FormsModule, RouterLink],
  template: `
    <form class="card narrow" #form="ngForm" (ngSubmit)="submit()">
      <h1>Create account</h1>
      <div class="row"><label>Full name <input name="fullName" required maxlength="100" [(ngModel)]="model.fullName" /></label></div>
      <div class="row"><label>Email <input name="email" type="email" required email [(ngModel)]="model.email" /></label></div>
      <div class="row"><label>Phone (optional) <input name="phone" type="tel" [(ngModel)]="model.phone" /></label></div>
      <div class="row"><label>Password (8 characters or more) <input name="password" type="password" required minlength="8" maxlength="72" autocomplete="new-password" [(ngModel)]="model.password" /></label></div>
      <button [disabled]="form.invalid">Register</button>
      <p class="muted">Already registered? <a routerLink="/login">Log in</a></p>
    </form>
  `,
})
export class RegisterPage {
  private readonly api = inject(Api);
  private readonly auth = inject(Auth);
  private readonly router = inject(Router);
  model = { fullName: '', email: '', phone: '', password: '' };

  constructor() {
    void this.auth.refresh();
  }

  async submit() {
    await this.api.change('POST', '/api/auth/register', this.model);
    await this.router.navigateByUrl('/login');
  }
}
