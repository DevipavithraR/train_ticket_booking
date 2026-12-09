# Failure scenarios

| Scenario | Behaviour | Evidence |
|---|---|---|
| Two users take the last seat | One 201, one 409 | integration test |
| Client retries a booking request | Same booking returned (idempotency key) | integration test |
| Payment declined | Payment FAILED, booking FAILED, seats released, `PAYMENT_FAILED` event | integration test |
| Payment provider down | Retry once, circuit opens after 5 failures; payment claim is rolled back to INITIATED so the user can retry inside the hold; 409 with a clear message | breaker unit-tested (`CircuitBreakerTest`); the rollback-to-INITIATED path has **no automated test** |
| Webhook replayed or forged | Replay acknowledged without effect; bad/missing signature 401 | integration test |
| Charge arrives after hold expired | Payment recorded, refund created, no seat | code path, **no automated test** |
| Hold expires | Sweep sets EXPIRED, frees seats, promotes waiting bookings, emits event | **no automated test** (expiry SQL runs on every booking creation, so it is exercised, but its outcome is not asserted) |
| Notification consumer throws | Savepoint rollback, event retried with backoff (2, 4, 8, 16 min), DEAD after 5 attempts, replay from `/api/outbox` | design; **no automated test of the retry timing** |
| Process crashes between commit and notification | Event is already in the outbox, delivered on restart | by construction |
| Duplicate event delivery | `processed_events` primary key stops a second notification | by construction |
| Train run cancelled | All active bookings cancelled, full refunds, seats released, run closed to booking | integration test |
| Brute-force login | Rate limit (429) then account lock (429 for 15 min) | integration test (lock) |
| Database unavailable | Health readiness goes DOWN; requests fail with 500; nothing is lost because no state is held in memory except caches and rate-limit buckets | manual reasoning |
| Several API instances | **Not supported as-is:** rate-limit buckets and the station cache are per-instance, sessions are in memory. Needs Redis or sticky sessions (plan phase 15) |
