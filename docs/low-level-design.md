# Low-level design

## Packages
`auth`, `user`, `rbac`, `security`, `common` (envelope, errors, filters, circuit breaker, audit), `station`, `train`, `search` (search, fares, journey planner), `booking`, `payment`, `run`, `report`, `profile`, `notification`, `outbox`, `dsa` (pure algorithms, no Spring).

## Patterns in use
| Pattern | Where |
|---|---|
| Strategy | `FareCalculator.Quota` (per-quota surcharge) |
| Adapter | `PaymentGateway` interface, `MockPaymentGateway` |
| Facade | `BookingService` hides allocation, fare, waitlist and events behind `create/cancel` |
| Observer / event-driven | outbox events consumed by `NotificationConsumer` |
| State machine | conditional `UPDATE ... WHERE booking_status = ?` in `BookingRepository.transition` |
| Transactional outbox + idempotent consumer | `OutboxService`, `processed_events` |
| Circuit breaker + retry | `common/CircuitBreaker` around the gateway call |
| Cache-aside | `StationIndex` (trie + `LruCache`, invalidated on station change) |
| Chain of responsibility (validation) | Bean Validation on requests, then service rules (quota, passenger count, journey exists, not departed), then the DB conditional upsert as last guard |

## Booking state machine
```
            create                       pay ok
 (none) --------------> PENDING -------------------> CONFIRMED --partial--> PARTIALLY_CANCELLED
    |                     |   \ pay fails               |  \ cancel all / run cancelled      |
    | no seats            |    -> FAILED                 v                                    v
    +--> WAITLISTED ------+ (seat frees: promoted)    CANCELLED <----------------------------+
                          +-- hold expires --> EXPIRED
```

## Lock order (prevents deadlocks)
train run row  ->  booking row  ->  seat_inventory rows. Payment code locks only booking -> inventory, which is consistent with the order. See `concurrency-design.md`.
