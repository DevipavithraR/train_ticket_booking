import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';

interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T;
}

export interface Toast {
  id: number;
  text: string;
  kind: 'success' | 'error' | 'info' | 'warning';
}

/**
 * Message service. The API (success/error/clear/current) is unchanged from the banner version,
 * but messages now render as aria-live toasts (see ToastHost).
 */
@Injectable({ providedIn: 'root' })
export class Notice {
  readonly toasts = signal<Toast[]>([]);
  /** Most recent message, kept for callers/tests that read it. */
  readonly current = signal<{ text: string; error: boolean } | null>(null);
  private nextId = 1;

  success(text: string) {
    this.push(text, 'success');
  }
  error(text: string) {
    this.push(text, 'error');
  }
  info(text: string) {
    this.push(text, 'info');
  }
  warning(text: string) {
    this.push(text, 'warning');
  }

  dismiss(id: number) {
    this.toasts.update((list) => list.filter((t) => t.id !== id));
  }

  clear() {
    this.toasts.set([]);
    this.current.set(null);
  }

  private push(text: string, kind: Toast['kind']) {
    if (!text) return;
    const id = this.nextId++;
    this.current.set({ text, error: kind === 'error' });
    this.toasts.update((list) => [...list.slice(-3), { id, text, kind }]);
    // Errors stay longer so they can be read.
    setTimeout(() => this.dismiss(id), kind === 'error' ? 9000 : 5000);
  }
}

@Injectable({ providedIn: 'root' })
export class Api {
  private readonly http = inject(HttpClient);
  private readonly notice = inject(Notice);

  /** `quiet` suppresses the error toast (the caller renders its own state). */
  get<T>(url: string, options: { signal?: AbortSignal; quiet?: boolean } = {}): Promise<T> {
    return this.send<T>('GET', url, undefined, undefined, options.signal, options.quiet).then((r) => r.data);
  }

  /** For changes: shows the server's message and resolves to the data. */
  async change<T>(
    method: 'POST' | 'PUT' | 'DELETE',
    url: string,
    body?: unknown,
    headers?: Record<string, string>,
  ): Promise<T> {
    const response = await this.send<T>(method, url, body, headers);
    this.notice.success(response.message);
    return response.data;
  }

  /** Like change(), but does not toast the success message and returns it alongside the data. */
  async changeWithMessage<T>(
    method: 'POST' | 'PUT' | 'DELETE',
    url: string,
    body?: unknown,
    headers?: Record<string, string>,
    quiet = false,
  ): Promise<{ data: T; message: string }> {
    const r = await this.send<T>(method, url, body, headers, undefined, quiet);
    return { data: r.data, message: r.message };
  }

  private send<T>(
    method: string,
    url: string,
    body?: unknown,
    headers?: Record<string, string>,
    signal?: AbortSignal,
    quiet = false,
  ): Promise<ApiResponse<T>> {
    return new Promise((resolve, reject) => {
      const sub = this.http
        .request<ApiResponse<T>>(method, url, { body, headers: new HttpHeaders(headers) })
        .subscribe({
          next: resolve,
          error: (error: unknown) => {
            const status = error instanceof HttpErrorResponse ? error.status : 0;
            const message = error instanceof HttpErrorResponse ? error.error?.message : undefined;
            // 401 and 429 are reported by the HTTP interceptor.
            if (!quiet && status !== 401 && status !== 429) {
              this.notice.error(message ?? 'The server could not be reached');
            }
            reject(error);
          },
        });
      signal?.addEventListener('abort', () => {
        sub.unsubscribe();
        reject(new DOMException('Aborted', 'AbortError'));
      });
    });
  }
}

/** Message from a failed request, for inline error display. */
export function errorMessage(error: unknown, fallback = 'Something went wrong'): string {
  return (error instanceof HttpErrorResponse ? error.error?.message : undefined) ?? fallback;
}

export function httpStatus(error: unknown): number {
  return error instanceof HttpErrorResponse ? error.status : 0;
}
