// Tatkal-style spike: traffic jumps tenfold in a few seconds. Watch 429s (rate limit), latency recovery and errors.
import http from 'k6/http';
import { check } from 'k6';
import { BASE, isoDate } from './common.js';

export const options = {
  stages: [{ duration: '20s', target: 20 }, { duration: '10s', target: 400 }, { duration: '30s', target: 400 }, { duration: '20s', target: 20 }],
  thresholds: { http_req_failed: ['rate<0.05'] },
};

export default function () {
  const res = http.get(`${BASE}/api/auth/me`);
  check(res, { 'answered': (r) => r.status === 200 || r.status === 429 });
}
