import { Injectable, inject, signal } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Api } from './api';
import { Profile } from './models';

@Injectable({ providedIn: 'root' })
export class Auth {
  private readonly api = inject(Api);
  readonly user = signal<Profile | null>(null);

  /** Also makes the server issue the CSRF cookie before the first change request. */
  async refresh() {
    this.user.set(await this.api.get<Profile | null>('/api/auth/me', { quiet: true }).catch(() => null));
  }

  async login(email: string, password: string) {
    this.user.set(await this.api.change<Profile>('POST', '/api/auth/login', { email, password }));
  }

  async logout() {
    await this.api.change('POST', '/api/auth/logout');
    this.user.set(null);
  }

  /** Only controls what is shown. The server enforces every permission itself. */
  can(...permissions: string[]) {
    const granted = this.user()?.permissions ?? [];
    return permissions.some((p) => granted.includes(p));
  }
}

export const requires =
  (...permissions: string[]): CanActivateFn =>
  async (_route, state) => {
    const auth = inject(Auth);
    const router = inject(Router);
    await auth.refresh();
    if (!auth.user()) {
      return router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
    }
    return permissions.length === 0 || auth.can(...permissions) || router.parseUrl('/');
  };
