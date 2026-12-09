# Concurrency design

**Goal: never two ACTIVE allocations with overlapping segments on one seat of one run.**

## Layers (defence in depth)
1. **Run lock.** `SELECT ... FOR UPDATE` on the `train_runs` row serialises allocation per run (different runs never block each other). Idempotency is checked *after* taking it, so two copies of one request cannot both pass.
2. **Allocator** (`SeatAllocator`) picks seats from a snapshot read under that lock.
3. **Conditional upsert** on `seat_inventory`: `... ON CONFLICT DO UPDATE SET occupied = occupied | :mask WHERE (occupied & :mask) = 0`. Zero rows updated means someone got there first -> the whole transaction rolls back with 409. This holds even if layer 1 or 2 had a bug.
4. **Partial unique index** on active allocations per passenger.

## Lock order
run -> booking -> seat_inventory rows. Cancellation, expiry sweep, train cancellation and waitlist promotion lock the run first. Payment locks only the booking, then touches inventory (a subsequence of the same order), so a cycle is impossible.

## Payment
Claim (booking lock, `INITIATED -> PROCESSING`) -> gateway call with no database transaction open -> apply outcome under the booking lock, guarded by `payment_events(event_id)` so a webhook replay is acknowledged but not re-applied. A charge that succeeds after the hold was lost creates a refund instead of a seat.

## Hold expiry
A scheduled sweep (60 s) and every booking creation expire overdue holds per run; holds whose payment is `PROCESSING` are skipped.

## Verification (what exists)
- `hundredConcurrentRequestsNeverOversellAndInventoryStaysConsistent`: 100 requests from 20 users, 32 threads, 10 seats -> exactly 10 x 201 and 90 x 409; active allocations = 10 on 10 distinct seats; stored bitmask equals the OR of active allocation masks for every seat.
- `onlyOneCustomerGetsTheLastSeatAndSegmentsAreReused`: two racing requests for the last seat, then non-overlapping and overlapping segments.
- Waitlist promotion after cancellation, partial cancellation, webhook replay: covered in `ApiIntegrationTest`.
- **Not covered by an automated test:** hold expiry racing a payment, and cancellation racing a promotion at the same instant (designed for by the lock order, not stress-tested).

## Consistency check you can run on any database
```sql
SELECT count(*) FROM seat_inventory i
WHERE i.occupied_segments <> COALESCE((SELECT bit_or(a.segment_mask) FROM seat_allocations a
      WHERE a.train_run_id = i.train_run_id AND a.seat_id = i.seat_id AND a.status = 'ACTIVE'), 0);   -- expect 0
```
