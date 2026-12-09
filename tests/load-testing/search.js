// Search under load. Target (docs/performance-report.md): p95 < 300 ms, errors < 1 %.
// Run: k6 run -e BASE_URL=http://localhost:8080 tests/load-testing/search.js
import http from 'k6/http';
import { check, sleep } from 'k6';
import { BASE, session, isoDate } from './common.js';

export const options = {
  stages: [{ duration: '30s', target: 50 }, { duration: '1m', target: 50 }, { duration: '10s', target: 0 }],
  thresholds: { http_req_duration: ['p(95)<300'], http_req_failed: ['rate<0.01'] },
};

let ready = false;
let stationIds = [];

export default function () {
  if (!ready) {                                   // one login per virtual user
    session(`k6-search-${__VU}-${Date.now()}@load.test`, 'load-test-pass-1');
    const stations = http.get(`${BASE}/api/stations`).json('data');
    stationIds = stations.map((s) => s.stationId);
    ready = true;
  }
  const from = stationIds[Math.floor(Math.random() * stationIds.length)];
  let to = stationIds[Math.floor(Math.random() * stationIds.length)];
  if (to === from) to = stationIds[(stationIds.indexOf(from) + 1) % stationIds.length];
  const res = http.get(`${BASE}/api/trains/search?source=${from}&destination=${to}&date=${isoDate(3)}`);
  check(res, { 'search 200': (r) => r.status === 200 });
  http.get(`${BASE}/api/stations/search?q=ma`);
  sleep(1);
}
