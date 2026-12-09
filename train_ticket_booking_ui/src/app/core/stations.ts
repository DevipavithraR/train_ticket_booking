import { Injectable, inject } from '@angular/core';
import { Api } from './api';
import { Station } from './models';

@Injectable({ providedIn: 'root' })
export class StationDirectory {
  private readonly api = inject(Api);
  private all: Promise<Station[]> | null = null;

  /** Active stations, loaded once per session. */
  list(): Promise<Station[]> {
    this.all ??= this.api
      .get<Station[]>('/api/stations')
      .then((l) => l.filter((s) => s.active))
      .catch((e) => {
        this.all = null;
        throw e;
      });
    return this.all;
  }

  /** Autocomplete (also fuzzy "did you mean" matches from the server). */
  search = (q: string, signal: AbortSignal): Promise<Station[]> =>
    this.api.get<Station[]>(`/api/stations/search?q=${encodeURIComponent(q)}&limit=8`, { signal, quiet: true });
}

export const stationLabel = (s: Station) => `${s.stationName} (${s.stationCode})`;
export const stationDetail = (s: Station) => [s.city, s.state].filter(Boolean).join(', ');

export const todayIso = () => new Date().toLocaleDateString('en-CA'); // yyyy-MM-dd in local time

export function formatDuration(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  const h = Math.floor(m / 60);
  return h ? `${h}h ${String(m % 60).padStart(2, '0')}m` : `${m}m`;
}

export function minutesBetween(from: string, to: string): number {
  return Math.round((new Date(to).getTime() - new Date(from).getTime()) / 60000);
}
