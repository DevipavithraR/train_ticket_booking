# Capacity estimation (assumptions shown, not measured)

Assumptions: 1,000,000 registered users, 10 % active per day, 20 requests per active user per day, 70 % of traffic is search.

- Daily requests = 1,000,000 x 10 % x 20 = **2,000,000 / day**.
- Average rate = 2,000,000 / 86,400 = **~23 req/s**. Peak factor 10 (morning booking window) -> **~230 req/s**.
- Search share 70 % -> ~160 req/s at peak; bookings are ~2 % of requests -> ~4 write req/s at peak (bursts of ~100/s for a Tatkal-style opening).
- Bookings per day = 100,000 active users x 5 % book = **5,000 / day**; each ~1.8 passengers.
- Storage per booking: booking row (~250 B) + passengers (~200 B x 1.8) + allocations (~80 B x 1.8) + payment (~150 B) + events/notifications (~1 KB) -> **~2 KB**. 5,000 x 365 x 2 KB = **~3.7 GB / year**. Fits one PostgreSQL instance for years; partitioning by journey date is only needed beyond roughly 100 GB.
- Seat inventory: one row per (run, seat) that has ever been booked, 8 bytes of bitmask. 300 trains x 500 seats x 365 days = 55 M possible rows -> **~2.5 GB worst case**, but only booked seats are materialised.
- Connection pool: 20 connections serve ~230 req/s when the median query takes 5 ms (20 / 0.005 = 4,000 queries/s capacity).

These numbers justify the design choices: one relational database, a modular monolith, and a cache only where measurements ask for one.
