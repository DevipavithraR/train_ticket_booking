import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { Injectable, Injector, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { finalize, tap } from 'rxjs';
import { Notice } from './api';
import { Auth } from './auth';

/** Counts in-flight requests for the thin global loading bar. */
@Injectable({ providedIn: 'root' })
export class LoadingBar {
  private readonly pending = signal(0);
  readonly active = computed(() => this.pending() > 0);
  start() {
    this.pending.update((n) => n + 1);
  }
  stop() {
    this.pending.update((n) => Math.max(0, n - 1));
  }
}

const AUTH_PROBES = /\/api\/auth\/(me|login|register|forgot-password|reset-password)$/;

/** Global handling: loading bar, 401 -> /login, 429 -> toast with the Retry-After time. */
export const httpInterceptor: HttpInterceptorFn = (req, next) => {
  const loading = inject(LoadingBar);
  const injector = inject(Injector);
  loading.start();
  return next(req).pipe(
    tap({
      error: (error: unknown) => {
        if (!(error instanceof HttpErrorResponse)) return;
        if (error.status === 401 && !AUTH_PROBES.test(req.url.split('?')[0])) {
          const auth = injector.get(Auth);
          const router = injector.get(Router);
          auth.user.set(null);
          const returnUrl = router.url && !router.url.startsWith('/login') ? router.url : undefined;
          void router.navigate(['/login'], { queryParams: returnUrl ? { returnUrl } : {} });
          injector.get(Notice).info('Your session has ended. Please log in again.');
        } else if (error.status === 429) {
          injector.get(Notice).error(rateLimitMessage(error));
        }
      },
    }),
    finalize(() => loading.stop()),
  );
};

export function rateLimitMessage(error: HttpErrorResponse): string {
  const raw = error.headers?.get('Retry-After');
  const seconds = raw ? Number(raw) : NaN;
  const base = error.error?.message ?? 'Too many requests.';
  if (!Number.isFinite(seconds) || seconds <= 0) return `${base} Please try again shortly.`;
  const wait = seconds >= 120 ? `${Math.ceil(seconds / 60)} minutes` : `${Math.ceil(seconds)} seconds`;
  return `${base} Try again in ${wait}.`;
}
