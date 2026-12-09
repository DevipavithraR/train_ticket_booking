# Problems hit and how they were solved

1. **Jackson 3 and primitive booleans** - a missing `simulateFailure` field produced a 400. Fixed by using the wrapper type for optional flags.
2. **`PARTIALLY_CANCELLED` did not fit `VARCHAR(10)`** - found by the partial-cancel integration test as a 409 "constraint violation"; V4 now widens the column.
3. **Journey planner query returned 500** - record component names (`from`, `to`) did not match the SQL aliases; renamed.
4. **Outbox failure handling deadlock** - the first design recorded a failed event in a `REQUIRES_NEW` transaction while the polling transaction still held the row lock. Replaced by a savepoint (`PROPAGATION_NESTED`) per event inside one transaction.
5. **Port conflicts on a developer machine** - tests and scratch runs use separate ports (18080/18081, Postgres 55432) so a running dev server is never disturbed.
6. **Windows command-length and path quirks** - files written individually; `/tmp` in Git Bash is not the same directory as Python's `/tmp`.
7. **Data migration risk** - a database holding old-model bookings was cloned and migrated to prove V4 converts segments to bitmasks (mask 3, one ACTIVE allocation).
