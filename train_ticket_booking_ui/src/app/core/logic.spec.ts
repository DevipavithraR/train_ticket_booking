import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { pseudoQr } from '../design-system/pseudo-qr';
import { groupPermissions } from '../pages/access.pages';
import { safeReturnUrl } from '../pages/auth.pages';
import { bookingTab } from '../pages/bookings.pages';
import { berthOptions } from '../pages/book.page';
import { rateLimitMessage } from './http';
import { formatDuration } from './stations';

describe('bookingTab', () => {
  const now = Date.parse('2026-06-10T12:00:00');
  it('sorts bookings into the filter tabs', () => {
    expect(bookingTab({ bookingStatus: 'CONFIRMED', departureAt: '2026-06-11T08:00:00' }, now)).toBe('upcoming');
    expect(bookingTab({ bookingStatus: 'PENDING', departureAt: '2026-06-11T08:00:00' }, now)).toBe('upcoming');
    expect(bookingTab({ bookingStatus: 'CONFIRMED', departureAt: '2026-06-01T08:00:00' }, now)).toBe('past');
    expect(bookingTab({ bookingStatus: 'CANCELLED', departureAt: '2026-06-11T08:00:00' }, now)).toBe('cancelled');
    expect(bookingTab({ bookingStatus: 'EXPIRED', departureAt: '2026-06-11T08:00:00' }, now)).toBe('cancelled');
    expect(bookingTab({ bookingStatus: 'WAITLISTED', departureAt: '2026-06-11T08:00:00' }, now)).toBe('waitlisted');
  });
});

describe('pseudoQr', () => {
  it('is deterministic per PNR and differs between PNRs', () => {
    expect(pseudoQr('PNR1234567')).toEqual(pseudoQr('PNR1234567'));
    expect(pseudoQr('PNR1234567')).not.toEqual(pseudoQr('PNR7654321'));
    expect(pseudoQr('X')).toHaveLength(25);
  });
  it('draws the three finder squares', () => {
    const g = pseudoQr('ABC');
    expect(g[0][0] && g[0][6] && g[6][0] && g[0][18] && g[18][0]).toBe(true);
    expect(g[1][1]).toBe(false);
    expect(g[3][3]).toBe(true);
  });
});

describe('helpers', () => {
  it('only accepts same-site return URLs', () => {
    expect(safeReturnUrl('/bookings/12')).toBe('/bookings/12');
    expect(safeReturnUrl('//evil.example')).toBe('/');
    expect(safeReturnUrl('https://evil.example')).toBe('/');
    expect(safeReturnUrl(undefined)).toBe('/');
  });

  it('builds the 429 message from Retry-After', () => {
    const err = new HttpErrorResponse({ status: 429, headers: new HttpHeaders({ 'Retry-After': '42' }), error: { message: 'Too many attempts.' } });
    expect(rateLimitMessage(err)).toBe('Too many attempts. Try again in 42 seconds.');
    expect(rateLimitMessage(new HttpErrorResponse({ status: 429 }))).toContain('try again shortly');
    const long = new HttpErrorResponse({ status: 429, headers: new HttpHeaders({ 'Retry-After': '900' }) });
    expect(rateLimitMessage(long)).toContain('15 minutes');
  });

  it('groups and filters permissions by module', () => {
    const p = (id: number, code: string, moduleName: string) => ({ permissionId: id, permissionCode: code, permissionName: code, moduleName, description: '', status: true });
    const list = [p(1, 'TRAIN_READ', 'Train'), p(2, 'TRAIN_CREATE', 'Train'), p(3, 'BOOKING_READ', 'Booking')];
    expect(groupPermissions(list, '').map((g) => g.module)).toEqual(['Booking', 'Train']);
    expect(groupPermissions(list, 'create')).toEqual([{ module: 'Train', items: [list[1]] }]);
  });

  it('formats durations and berth options', () => {
    expect(formatDuration(95)).toBe('1h 35m');
    expect(formatDuration(45)).toBe('45m');
    expect(berthOptions('CC')).toContain('WINDOW');
    expect(berthOptions('SL')).toContain('LOWER');
  });
});
