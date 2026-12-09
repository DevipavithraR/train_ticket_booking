# Load tests (k6)

Install k6 (https://grafana.com/docs/k6/), start the system (`docker compose up`, or API + UI locally), then:

| Script | What it proves |
|---|---|
| `search.js` | Search latency under 50 concurrent users (target p95 < 300 ms) |
| `booking-contention.js` | 100 users race for a few seats: only the available number succeed, others get 409, no 5xx |
| `spike.js` | A sudden tenfold surge: rate limiting and recovery |

Use a throw-away database: these scripts create users and bookings. Record results in `docs/performance-report.md`.
The scripts were written but **not executed** in the build environment (k6 was not installed there).
