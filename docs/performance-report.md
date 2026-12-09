# Performance report

**Status: partial. The load tests were written but not run; only the measurements below exist.**

## What was measured
| Measurement | Method | Result |
|---|---|---|
| Search latency, single user, warm | 300 sequential `GET /api/trains/search` through curl with a signed-in session, API and PostgreSQL 16 on the same Windows 11 laptop, demo data set (8 stations, 3 trains) | p50 5.2 ms, p95 6.9 ms, p99 9.6 ms, max 14.8 ms |
| Concurrency correctness | 100 requests / 32 threads / 10 seats (integration test) | 10 created, 90 refused, 0 overlap, bitmask consistent |
| Full backend test suite | `./mvnw test` | 24 tests, about 25 s |

## What was NOT measured
- Any run of the k6 scripts in `tests/load-testing` (k6 not installed in the build environment).
- 10,000 concurrent users, p95 under load, soak behaviour, spike behaviour, connection-pool saturation, `EXPLAIN ANALYZE` on a realistic data volume.
- Docker image sizes and start-up time (Docker daemon was not running).

## Honest reading
The 5 ms figure is a best case: one user, no contention, tiny tables, same-host database. It says the search query is not obviously broken; it says nothing about 300 ms p95 at 160 req/s. Run `tests/load-testing/search.js` against a database with generated data and record the result here, including any miss.

## Back-pressure that exists
Bounded Hikari pool (20, 5 s wait), bounded Tomcat threads (100) and accept queue, per-address token buckets (429 + Retry-After). **Not built:** the virtual waiting room.
