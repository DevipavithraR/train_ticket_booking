import { computed, signal } from '@angular/core';
import { errorMessage } from './api';

export type ViewState = 'loading' | 'error' | 'empty' | 'ready';

/** Holds one async resource and exposes the four screen states (loading, error, empty, ready). */
export class Loadable<T> {
  readonly data = signal<T | null>(null);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly state = computed<ViewState>(() => {
    if (this.error() !== null) return 'error';
    const d = this.data();
    if (this.loading() && d === null) return 'loading';
    if (d === null || (Array.isArray(d) && d.length === 0)) return 'empty';
    return 'ready';
  });
  private seq = 0;

  constructor(private readonly fetcher: () => Promise<T>) {}

  async load() {
    const mine = ++this.seq;
    this.loading.set(true);
    this.error.set(null);
    try {
      const value = await this.fetcher();
      if (mine === this.seq) this.data.set(value);
    } catch (e) {
      if (mine === this.seq) this.error.set(errorMessage(e, 'Could not load this data'));
    } finally {
      if (mine === this.seq) this.loading.set(false);
    }
  }
}
