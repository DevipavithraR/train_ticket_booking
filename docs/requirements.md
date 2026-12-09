# Requirements

## Functional (implemented)
| Module | Requirements |
|---|---|
| Identity | Register, sign in (session cookie), sign out, forgot/reset password with single-use expiring hashed tokens, lockout after 5 failures (15 min), profile and email-notification preference |
| RBAC | Database-driven roles, permissions and API rules; deny by default; anti-privilege-escalation guard; every privileged change audited; data-scope permissions (own bookings, assigned stations, all) |
| Catalogue | Stations (CRUD, autocomplete with typo tolerance), trains with ordered stops and coaches, schedules, per-date runs, fares per class |
| Search | Direct trains by date with seats left and fare per class; journey planner with one change (30 min to 12 h layover); seat map for a journey |
| Booking | Up to 6 passengers, quotas GENERAL / TATKAL (+30 % of base) / LADIES, berth preference, seat hold with expiry, idempotent creation, waiting list with automatic promotion |
| Payment | Initiate through a gateway adapter, signed webhook (HMAC-SHA256), exactly-once application per gateway event id, refund when a charge arrives after the hold was lost |
| Cancellation | Whole or per-passenger, charge by hours before departure, refund records, waiting-list promotion on release |
| Operations | Delay or cancel a dated run: affected passengers notified, cancelled runs refunded in full |
| Notifications | Transactional outbox, idempotent consumer, in-app notifications, logged email sink, retry with backoff, dead-letter list and replay |
| Reporting | Dashboard (14-day trend, top routes, funnel), CSV export (formula-safe), refunds list |

## Non-functional targets (proposed; measurement status in `performance-report.md`)
| Target | Value | Status |
|---|---|---|
| Search latency p95 | <= 300 ms | single-user warm measurement 6.9 ms; load test not run |
| Concurrent users | 10,000 | **not demonstrated** |
| Overlapping bookings | 0 | verified by the 100-request race test and a consistency query |
| Availability | 99.9 % | not measurable on a single machine |
