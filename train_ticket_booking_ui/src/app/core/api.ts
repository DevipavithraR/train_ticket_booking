import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T;
}

/** Banner shown above every page. */
@Injectable({ providedIn: 'root' })
export class Notice {
  readonly current = signal<{ text: string; error: boolean } | null>(null);

  success(text: string) {
    this.current.set({ text, error: false });
  }

  error(text: string) {
    this.current.set({ text, error: true });
  }

  clear() {
    this.current.set(null);
  }
}

@Injectable({ providedIn: 'root' })
export class Api {
  private readonly http = inject(HttpClient);
  private readonly notice = inject(Notice);

  get<T>(url: string): Promise<T> {
    return this.send<T>('GET', url).then((r) => r.data);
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

  private async send<T>(method: string, url: string, body?: unknown, headers?: Record<string, string>) {
    try {
      return await firstValueFrom(
        this.http.request<ApiResponse<T>>(method, url, { body, headers: new HttpHeaders(headers) }),
      );
    } catch (error) {
      const message = error instanceof HttpErrorResponse ? error.error?.message : undefined;
      this.notice.error(message ?? 'The server could not be reached');
      throw error;
    }
  }
}
