# Architecture decisions

| # | Decision | Reason | Trade-off |
|---|---|---|---|
| 1 | Modular monolith | One deployable, one transaction boundary for bookings; capacity numbers show no need for services | Scaling is all-or-nothing |
| 2 | PostgreSQL only | ACID for money and seats; row locks and partial indexes | Cache and queue features are hand-built |
| 3 | Server sessions, not JWT | Instant revocation (permissions are read from the database on every request), HttpOnly cookie, CSRF protection via Spring Security | Needs sticky sessions or a shared store when scaled out |
| 4 | Database-driven RBAC with deny by default | Matches the RBAC guide; changes apply on the next request | One extra lookup per request (small tables; cache is a future option) |
| 5 | Bitmask seat inventory | One row per seat per run, conflict test is a single AND, atomic conditional upsert | Limited to 64 stops per route (enforced) |
| 6 | Pessimistic run lock + conditional upsert | Simple, provably correct, per-run contention only | Hot trains serialise; sharding by run is future work |
| 7 | Transactional outbox, not Kafka | Same guarantees (no lost event) without new infrastructure; the single publish point makes a Kafka swap small | Polling latency (2 s), single consumer set |
| 8 | JdbcClient, not JPA | Explicit SQL for locks, upserts and bit operations | More boilerplate |
| 9 | Unversioned `/api` | No external consumers yet; a `/api/v2` prefix would be added only for a breaking change | |
| 10 | Waiting list stored as a table, not a seat-hold table | Plan called for `seat_holds`; bookings already carry `hold_expires_at` and allocations carry seats, so a third table would duplicate state | Deviation from the plan, noted deliberately |
| 11 | Mock payment gateway behind an adapter | No real provider chosen | Demo only |
| 12 | Email is a logging sink | No provider chosen | Real SMTP needs a sender implementation |
