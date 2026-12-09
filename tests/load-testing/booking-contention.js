// Many users, few seats. Passing means: exactly `SEATS` bookings succeed (201), every other request is a clean 409,
// and no 5xx. Afterwards run the SQL check in docs/concurrency-design.md to prove there is no overlap.
// Run: k6 run -e BASE_URL=http://localhost:8080 -e TRAIN_ID=1 -e FROM=1 -e TO=3 tests/load-testing/booking-contention.js
import http from 'k6/http';
import { check } from 'k6';
import { Counter } from 'k6/metrics';
import { BASE, session, isoDate } from './common.js';

const created = new Counter('bookings_created');
const refused = new Counter('bookings_refused');

export const options = {
  scenarios: { rush: { executor: 'per-vu-iterations', vus: 100, iterations: 1, maxDuration: '2m' } },
  thresholds: { 'http_req_failed{expected_response:true}': ['rate<0.01'], checks: ['rate>0.99'] },
};

export default function () {
  const headers = session(`k6-rush-${__VU}-${Date.now()}@load.test`, 'load-test-pass-1');
  const body = JSON.stringify({
    trainId: Number(__ENV.TRAIN_ID || 1), sourceStationId: Number(__ENV.FROM || 1),
    destinationStationId: Number(__ENV.TO || 3), journeyDate: isoDate(Number(__ENV.DAYS || 10)),
    travelClass: __ENV.CLASS || 'CC', passengers: [{ name: 'Rush', age: 30, gender: 'MALE' }],
  });
  const res = http.post(`${BASE}/api/bookings`, body, {
    headers: Object.assign(headers(), { 'Idempotency-Key': `${__VU}-${Date.now()}-${Math.random()}` }),
  });
  check(res, { 'created or cleanly refused': (r) => r.status === 201 || r.status === 409 });
  if (res.status === 201) created.add(1); else refused.add(1);
}
