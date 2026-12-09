# High-level design

```
Browser (Angular, zoneless)
   |  HTTPS, session cookie + XSRF header
   v
nginx (serves UI, proxies /api)  -->  Spring Boot API (modular monolith)
                                         |-- security: Spring Security (CSRF, headers) + RbacInterceptor (DB rules)
                                         |-- auth / user / rbac / audit
                                         |-- station (trie index + LRU cache) / train / search / journey planner
                                         |-- booking (bitmask seat allocation, waitlist) / payment (gateway adapter, webhook)
                                         |-- run (delay/cancel) / report / profile / notification
                                         |-- outbox (poller -> consumers)         <- scheduled jobs: hold expiry sweep, outbox poll
                                         v
                                   PostgreSQL 16 (Flyway migrations)

Actuator on a separate port (8081): health probes, Prometheus metrics  -->  Prometheus --> Grafana
```

## Data flow: booking
1. `POST /api/bookings` (Idempotency-Key) -> lock the train run row -> idempotency check -> expire overdue holds -> allocate seats -> insert booking, passengers, allocations -> `PENDING` with a hold (or `WAITLISTED`).
2. `POST /api/payments/initiate` -> short transaction claims the payment -> gateway call **outside** any transaction -> second short transaction applies the outcome (same code path as the webhook) and writes outbox events.
3. Outbox poller (every 2 s) -> notification consumer -> in-app notification (+ logged email).

## Future service boundaries (not built)
Payment and notification are the natural first extractions: both are already behind an adapter / outbox. Kafka would replace the outbox poller's in-process call. See `architecture-decisions.md`.
