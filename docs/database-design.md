# Database design

Schema is created by Flyway: `V1` schema, `V2` RBAC seed, `V3` platform permissions, `V4` booking model (bitmask inventory, waiting list, payment events, multi-refund), `V5` outbox / notifications / saved passengers, `V6` API rules and indexes. `R__sample_data.sql` loads demo stations and trains (repeatable).

## Entities (core)
```
users --< user_roles >-- roles --< role_permissions >-- permissions --< api_permissions >-- api_endpoints
users --< bookings >-- train_runs >-- trains --< train_stops >-- stations
bookings --< booking_passengers --< seat_allocations >-- seats >-- coaches >-- trains
train_runs --< seat_inventory (run, seat, occupied_segments bigint)
bookings -- payments --< refunds ; bookings --< cancellations --< refunds
bookings -- waiting_list ; payments --< payment_events
outbox_events --< processed_events ; users --< notifications ; users --< saved_passengers
```

## Key constraints
- `seat_inventory (train_run_id, seat_id)` primary key; allocation uses a conditional upsert that refuses to overlap bits.
- `seat_allocations`: partial unique index on `passenger_id WHERE status = 'ACTIVE'`.
- `bookings (user_id, idempotency_key)` unique; `pnr` unique (sequence-derived).
- `payment_events.event_id` primary key = webhook idempotency.
- `processed_events (consumer, event_id)` primary key = idempotent consumers.

## Indexes
`idx_stops_station_train`, `idx_trips_train_date`, `idx_schedules_train` (search path); `idx_bookings_pending` (partial, hold sweep), `idx_bookings_user`, `idx_bookings_run`; `idx_allocations_booking`; `idx_waiting_run`; `idx_outbox_due` (partial); `idx_notifications_user`.

## Upgrade path
V4 converts existing `seat_segment_inventory` rows to bitmasks and active allocations and keeps the old table renamed `legacy_seat_segment_inventory` (a later migration can drop it). Verified on a copy of a database that held an old-model confirmed booking: segments 1-2 became mask 3 with one ACTIVE allocation.

## Query plans
`EXPLAIN ANALYZE` was **not** run as a formal exercise. Single-user search measured 5 ms median on the demo data set, which is too small for plans to be informative; repeat on a generated data set before trusting the indexes.
