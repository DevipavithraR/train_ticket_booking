import http from 'k6/http';
import { check } from 'k6';

export const BASE = __ENV.BASE_URL || 'http://localhost:8080';

/** Registers a user, logs in and returns the cookie jar + CSRF header for later requests. */
export function session(email, password) {
  const jar = http.cookieJar();
  http.get(`${BASE}/api/auth/me`);
  const csrf = () => (jar.cookiesForURL(BASE)['XSRF-TOKEN'] || [])[0];
  const headers = () => ({ 'Content-Type': 'application/json', 'X-XSRF-TOKEN': csrf() });
  http.post(`${BASE}/api/auth/register`,
    JSON.stringify({ fullName: 'Load', email, password }), { headers: headers() });
  const res = http.post(`${BASE}/api/auth/login`, JSON.stringify({ email, password }), { headers: headers() });
  check(res, { 'login ok': (r) => r.status === 200 });
  return headers;
}

export function isoDate(daysAhead) {
  const d = new Date(Date.now() + daysAhead * 86400000);
  return d.toISOString().slice(0, 10);
}
