package com.trainbooking.booking;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

import com.trainbooking.dsa.SeatAllocator;

@Repository
public class BookingRepository {

    public record Run(long trainRunId, String status, int delayMinutes) {
    }

    /** Booking row used by the business rules. */
    public record LockedBooking(long bookingId, long userId, long trainRunId, long sourceStationId,
                                long destinationStationId, String travelClass, int fromSequence, int toSequence,
                                String bookingStatus, String pnr, String quota, BigDecimal totalFare,
                                OffsetDateTime departureAt, OffsetDateTime holdExpiresAt) {
    }

    public record Summary(long bookingId, String pnr, String bookingStatus, String trainNumber, String trainName,
                          String sourceStation, String destinationStation, String travelClass, String quota,
                          OffsetDateTime departureAt, BigDecimal totalFare, OffsetDateTime holdExpiresAt,
                          OffsetDateTime bookedAt, String paymentStatus, String refundStatus,
                          BigDecimal refundAmount, Integer waitlistPosition) {
    }

    public record Passenger(long passengerId, String passengerName, int age, String gender, String coachNumber,
                            Integer seatNumber, String berthType, String passengerStatus, BigDecimal fare) {
    }

    public record Payment(long paymentId, String transactionReference, BigDecimal amount, String paymentStatus) {
    }

    public record Owner(long userId, long sourceStationId, long destinationStationId) {
    }

    public record Expired(long bookingId, long userId, String pnr) {
    }

    public record Waiting(long waitlistId, long bookingId, int fromSequence, int toSequence, int seatsNeeded) {
    }

    private static final String SELECT_SUMMARY = """
            SELECT b.booking_id, b.pnr, b.booking_status, t.train_number, t.train_name,
                   s.station_name AS source_station, d.station_name AS destination_station, b.travel_class, b.quota,
                   b.departure_at, b.total_fare, b.hold_expires_at, b.booked_at, p.payment_status,
                   (SELECT CASE WHEN count(*) = 0 THEN NULL
                                WHEN count(*) FILTER (WHERE rf.refund_status = 'PENDING') > 0 THEN 'PENDING'
                                ELSE 'PROCESSED' END
                      FROM refunds rf WHERE rf.payment_id = p.payment_id) AS refund_status,
                   (SELECT sum(rf.refund_amount) FROM refunds rf WHERE rf.payment_id = p.payment_id) AS refund_amount,
                   (SELECT CASE WHEN b.booking_status <> 'WAITLISTED' THEN NULL ELSE count(*) + 1 END FROM waiting_list w2 JOIN waiting_list w ON w.booking_id = b.booking_id
                     WHERE w2.status = 'WAITING' AND w2.train_run_id = w.train_run_id
                       AND w2.travel_class = w.travel_class AND w2.waitlist_id < w.waitlist_id
                       AND w.status = 'WAITING')::int AS waitlist_position
            FROM bookings b
            JOIN train_runs r ON r.train_run_id = b.train_run_id
            JOIN trains t ON t.train_id = r.train_id
            JOIN stations s ON s.station_id = b.source_station_id
            JOIN stations d ON d.station_id = b.destination_station_id
            JOIN payments p ON p.booking_id = b.booking_id
            """;

    private final JdbcClient jdbc;

    public BookingRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    // ---------------------------------------------------------------- runs

    /** Creates the run for this date if needed and locks it, serialising seat allocation per run. */
    public Run lockRun(long trainId, LocalDate runDate) {
        jdbc.sql("INSERT INTO train_runs (train_id, journey_date) VALUES (?, ?) ON CONFLICT (train_id, journey_date) DO NOTHING")
                .params(trainId, runDate).update();
        return jdbc.sql("SELECT train_run_id, status, delay_minutes FROM train_runs WHERE train_id = ? AND journey_date = ? FOR UPDATE")
                .params(trainId, runDate).query(Run.class).single();
    }

    public Run lockRunById(long runId) {
        return jdbc.sql("SELECT train_run_id, status, delay_minutes FROM train_runs WHERE train_run_id = ? FOR UPDATE")
                .param(runId).query(Run.class).single();
    }

    public Optional<Long> runIdOf(long bookingId) {
        return jdbc.sql("SELECT train_run_id FROM bookings WHERE booking_id = ?").param(bookingId)
                .query(Long.class).optional();
    }

    public Optional<Long> findByIdempotencyKey(long userId, String key) {
        return jdbc.sql("SELECT booking_id FROM bookings WHERE user_id = ? AND idempotency_key = ?")
                .params(userId, key).query(Long.class).optional();
    }

    // ---------------------------------------------------------------- seat inventory

    public List<SeatAllocator.Candidate> candidates(long trainId, long trainRunId, String coachType) {
        return jdbc.sql("""
                SELECT s.seat_id, s.coach_id, s.berth_type, COALESCE(inv.occupied_segments, 0) AS occupied_segments
                FROM seats s
                JOIN coaches c ON c.coach_id = s.coach_id
                LEFT JOIN seat_inventory inv ON inv.train_run_id = ? AND inv.seat_id = s.seat_id
                WHERE c.train_id = ? AND c.coach_type = ?
                ORDER BY c.coach_number, s.seat_number
                """).params(trainRunId, trainId, coachType).query(SeatAllocator.Candidate.class).list();
    }

    /**
     * Conditional upsert: only succeeds when none of the requested segment bits are taken, so even
     * a bug in the allocator above cannot double-book a seat.
     */
    public boolean reserve(long runId, long seatId, long mask) {
        return jdbc.sql("""
                INSERT INTO seat_inventory (train_run_id, seat_id, occupied_segments) VALUES (?, ?, ?)
                ON CONFLICT (train_run_id, seat_id) DO UPDATE
                SET occupied_segments = seat_inventory.occupied_segments | EXCLUDED.occupied_segments,
                    version = seat_inventory.version + 1
                WHERE (seat_inventory.occupied_segments & EXCLUDED.occupied_segments) = 0
                """).params(runId, seatId, mask).update() == 1;
    }

    public void insertAllocation(long bookingId, long passengerId, long runId, long seatId, long mask) {
        jdbc.sql("""
                INSERT INTO seat_allocations (booking_id, passenger_id, train_run_id, seat_id, segment_mask)
                VALUES (?, ?, ?, ?, ?)
                """).params(bookingId, passengerId, runId, seatId, mask).update();
    }

    /** Frees every seat of a booking. */
    public void releaseAll(long bookingId) {
        jdbc.sql("""
                WITH rel AS (UPDATE seat_allocations SET status = 'RELEASED'
                             WHERE booking_id = :booking AND status = 'ACTIVE'
                             RETURNING train_run_id, seat_id, segment_mask)
                UPDATE seat_inventory i
                SET occupied_segments = i.occupied_segments & ~rel.segment_mask, version = i.version + 1
                FROM rel WHERE i.train_run_id = rel.train_run_id AND i.seat_id = rel.seat_id
                """).param("booking", bookingId).update();
    }

    public void releasePassengers(long bookingId, List<Long> passengerIds) {
        jdbc.sql("""
                WITH rel AS (UPDATE seat_allocations SET status = 'RELEASED'
                             WHERE booking_id = :booking AND status = 'ACTIVE' AND passenger_id IN (:ids)
                             RETURNING train_run_id, seat_id, segment_mask)
                UPDATE seat_inventory i
                SET occupied_segments = i.occupied_segments & ~rel.segment_mask, version = i.version + 1
                FROM rel WHERE i.train_run_id = rel.train_run_id AND i.seat_id = rel.seat_id
                """).param("booking", bookingId).param("ids", passengerIds).update();
    }

    // ---------------------------------------------------------------- bookings

    public boolean pnrExists(String pnr) {
        return jdbc.sql("SELECT EXISTS (SELECT 1 FROM bookings WHERE pnr = ?)").param(pnr).query(Boolean.class).single();
    }

    public long nextPnrNumber() {
        return jdbc.sql("SELECT nextval('pnr_sequence')").query(Long.class).single();
    }

    public long insertBooking(String pnr, long userId, long runId, long sourceId, long destinationId,
                              String travelClass, String quota, int from, int to, OffsetDateTime departureAt,
                              BigDecimal totalFare, String status, OffsetDateTime holdExpiresAt,
                              String idempotencyKey, String fareBreakdownJson) {
        return jdbc.sql("""
                INSERT INTO bookings (pnr, user_id, train_run_id, source_station_id, destination_station_id,
                    travel_class, quota, from_sequence, to_sequence, departure_at, total_fare, booking_status,
                    hold_expires_at, idempotency_key, fare_breakdown)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CAST(? AS jsonb)) RETURNING booking_id
                """)
                .params(pnr, userId, runId, sourceId, destinationId, travelClass, quota, from, to, departureAt,
                        totalFare, status, holdExpiresAt, idempotencyKey, fareBreakdownJson)
                .query(Long.class).single();
    }

    public long insertPassenger(long bookingId, String name, int age, String gender, Long seatId, String berthType,
                                String berthPreference, BigDecimal fare, String status) {
        return jdbc.sql("""
                INSERT INTO booking_passengers (booking_id, passenger_name, age, gender, seat_id, berth_type,
                    berth_preference, fare, passenger_status)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING passenger_id
                """).params(bookingId, name, age, gender, seatId, berthType, berthPreference, fare, status)
                .query(Long.class).single();
    }

    public void assignSeat(long passengerId, long seatId, String berthType) {
        jdbc.sql("UPDATE booking_passengers SET seat_id = ?, berth_type = ?, passenger_status = 'HELD' WHERE passenger_id = ?")
                .params(seatId, berthType, passengerId).update();
    }

    public void insertPayment(long bookingId, String reference, BigDecimal amount) {
        jdbc.sql("INSERT INTO payments (booking_id, transaction_reference, amount) VALUES (?, ?, ?)")
                .params(bookingId, reference, amount).update();
    }

    public Optional<LockedBooking> lock(long bookingId) {
        return jdbc.sql("""
                SELECT booking_id, user_id, train_run_id, source_station_id, destination_station_id, travel_class,
                       from_sequence, to_sequence, booking_status, pnr, quota, total_fare, departure_at, hold_expires_at
                FROM bookings WHERE booking_id = ? FOR UPDATE
                """).param(bookingId).query(LockedBooking.class).optional();
    }

    /** State machine step: only moves a booking that is still in the expected state. */
    public boolean transition(long bookingId, String from, String to) {
        return jdbc.sql("UPDATE bookings SET booking_status = ? WHERE booking_id = ? AND booking_status = ?")
                .params(to, bookingId, from).update() == 1;
    }

    public void setPassengerStatus(long bookingId, String status) {
        jdbc.sql("UPDATE booking_passengers SET passenger_status = ? WHERE booking_id = ? AND passenger_status NOT IN ('CANCELLED')")
                .params(status, bookingId).update();
    }

    public void setPassengerStatus(List<Long> passengerIds, String status) {
        jdbc.sql("UPDATE booking_passengers SET passenger_status = :status WHERE passenger_id IN (:ids)")
                .param("status", status).param("ids", passengerIds).update();
    }

    public void setHold(long bookingId, OffsetDateTime holdExpiresAt) {
        jdbc.sql("UPDATE bookings SET hold_expires_at = ? WHERE booking_id = ?").params(holdExpiresAt, bookingId).update();
    }

    public void reduceFare(long bookingId, BigDecimal amount) {
        jdbc.sql("UPDATE bookings SET total_fare = total_fare - ? WHERE booking_id = ?").params(amount, bookingId).update();
    }

    public List<Long> runsWithExpiredHolds() {
        return jdbc.sql("SELECT DISTINCT train_run_id FROM bookings WHERE booking_status = 'PENDING' AND hold_expires_at < now()")
                .query(Long.class).list();
    }

    /** Expires holds of one (already locked) run and frees their seats. */
    public List<Expired> expireHolds(long runId) {
        return jdbc.sql("""
                WITH expired AS (
                    UPDATE bookings SET booking_status = 'EXPIRED'
                    WHERE booking_status = 'PENDING' AND hold_expires_at < now() AND train_run_id = :run
                      AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.booking_id = bookings.booking_id
                                      AND p.payment_status = 'PROCESSING')
                    RETURNING booking_id, user_id, pnr
                ), rel AS (
                    UPDATE seat_allocations SET status = 'RELEASED'
                    WHERE status = 'ACTIVE' AND booking_id IN (SELECT booking_id FROM expired)
                    RETURNING train_run_id, seat_id, segment_mask
                ), inv AS (
                    UPDATE seat_inventory i
                    SET occupied_segments = i.occupied_segments & ~rel.segment_mask, version = i.version + 1
                    FROM rel WHERE i.train_run_id = rel.train_run_id AND i.seat_id = rel.seat_id
                ), passengers AS (
                    UPDATE booking_passengers SET passenger_status = 'RELEASED'
                    WHERE booking_id IN (SELECT booking_id FROM expired)
                ), payments_failed AS (
                    UPDATE payments SET payment_status = 'FAILED'
                    WHERE booking_id IN (SELECT booking_id FROM expired) AND payment_status = 'INITIATED'
                )
                SELECT booking_id, user_id, pnr FROM expired
                """).param("run", runId).query(Expired.class).list();
    }

    // ---------------------------------------------------------------- waiting list

    public void addWaiting(long bookingId, long runId, String travelClass, String quota, int from, int to, int seats) {
        jdbc.sql("""
                INSERT INTO waiting_list (booking_id, train_run_id, travel_class, quota, from_sequence, to_sequence, seats_needed)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """).params(bookingId, runId, travelClass, quota, from, to, seats).update();
    }

    /** Priority queue order: higher priority first, then first come first served. */
    public List<Waiting> waiting(long runId) {
        return jdbc.sql("""
                SELECT w.waitlist_id, w.booking_id, w.from_sequence, w.to_sequence, w.seats_needed
                FROM waiting_list w WHERE w.train_run_id = ? AND w.status = 'WAITING'
                ORDER BY w.priority DESC, w.waitlist_id
                """).param(runId).query(Waiting.class).list();
    }

    public record WaitingPassenger(long passengerId, String berthPreference) {
    }

    public List<WaitingPassenger> waitingPassengers(long bookingId) {
        return jdbc.sql("SELECT passenger_id, berth_preference FROM booking_passengers WHERE booking_id = ? ORDER BY passenger_id")
                .param(bookingId).query(WaitingPassenger.class).list();
    }

    public long trainIdOfRun(long runId) {
        return jdbc.sql("SELECT train_id FROM train_runs WHERE train_run_id = ?").param(runId).query(Long.class).single();
    }

    public String waitingClass(long waitlistId) {
        return jdbc.sql("SELECT travel_class FROM waiting_list WHERE waitlist_id = ?").param(waitlistId)
                .query(String.class).single();
    }

    public void closeWaiting(long bookingId, String status) {
        jdbc.sql("UPDATE waiting_list SET status = ? WHERE booking_id = ? AND status = 'WAITING'")
                .params(status, bookingId).update();
    }

    // ---------------------------------------------------------------- payments / refunds / cancellations

    public Payment payment(long bookingId) {
        return jdbc.sql("SELECT payment_id, transaction_reference, amount, payment_status FROM payments WHERE booking_id = ?")
                .param(bookingId).query(Payment.class).single();
    }

    public Optional<Payment> paymentByReference(String reference) {
        return jdbc.sql("SELECT payment_id, transaction_reference, amount, payment_status FROM payments WHERE transaction_reference = ?")
                .param(reference).query(Payment.class).optional();
    }

    public Optional<Long> bookingOfPayment(long paymentId) {
        return jdbc.sql("SELECT booking_id FROM payments WHERE payment_id = ?").param(paymentId).query(Long.class).optional();
    }

    public int startPayment(long bookingId, String method) {
        return jdbc.sql("""
                UPDATE payments SET payment_status = 'PROCESSING', payment_method = ?
                WHERE booking_id = ? AND payment_status = 'INITIATED'
                """).params(method, bookingId).update();
    }

    public void setPaymentStatus(long paymentId, String status) {
        jdbc.sql("UPDATE payments SET payment_status = ?, payment_date = now() WHERE payment_id = ?")
                .params(status, paymentId).update();
    }

    /** Records a gateway event; false when this event id was already processed. */
    public boolean recordPaymentEvent(String eventId, long paymentId, String type) {
        return jdbc.sql("INSERT INTO payment_events (event_id, payment_id, event_type) VALUES (?, ?, ?) ON CONFLICT DO NOTHING")
                .params(eventId, paymentId, type).update() == 1;
    }

    public BigDecimal cancellationPercent(long hoursBeforeDeparture) {
        return jdbc.sql("""
                SELECT charge_percent FROM cancellation_rules WHERE min_hours_before <= ?
                ORDER BY min_hours_before DESC LIMIT 1
                """).param(hoursBeforeDeparture).query(BigDecimal.class).optional().orElse(BigDecimal.valueOf(100));
    }

    public long insertCancellation(long bookingId, String reason, BigDecimal charge, int passengers, BigDecimal refund) {
        return jdbc.sql("""
                INSERT INTO cancellations (booking_id, cancellation_reason, cancellation_charge, passengers_cancelled, refund_amount)
                VALUES (?, ?, ?, ?, ?) RETURNING cancellation_id
                """).params(bookingId, reason, charge, passengers, refund).query(Long.class).single();
    }

    public void insertRefund(long paymentId, Long cancellationId, BigDecimal amount) {
        jdbc.sql("INSERT INTO refunds (payment_id, cancellation_id, refund_amount) VALUES (?, ?, ?)")
                .params(paymentId, cancellationId, amount).update();
    }

    // ---------------------------------------------------------------- reads

    public List<BookingController.TrackingEvent> tracking(long bookingId) {
        return jdbc.sql("""
                SELECT 'BOOKING_CREATED' AS event_type, booked_at AS at, 'Booking ' || pnr || ' created' AS detail
                  FROM bookings WHERE booking_id = :id
                UNION ALL
                SELECT e.event_type, e.created_at, e.event_type
                  FROM outbox_events e WHERE e.aggregate_type = 'BOOKING' AND e.aggregate_id = :id
                UNION ALL
                SELECT 'CANCELLATION', c.cancelled_at,
                       c.passengers_cancelled || ' passenger(s) cancelled, charge ' || c.cancellation_charge
                  FROM cancellations c WHERE c.booking_id = :id
                ORDER BY at
                """).param("id", bookingId).query(BookingController.TrackingEvent.class).list();
    }

    public List<Long> runsWithWaiting() {
        return jdbc.sql("SELECT DISTINCT train_run_id FROM waiting_list WHERE status = 'WAITING'")
                .query(Long.class).list();
    }

    public Optional<Owner> owner(long bookingId) {
        return jdbc.sql("SELECT user_id, source_station_id, destination_station_id FROM bookings WHERE booking_id = ?")
                .param(bookingId).query(Owner.class).optional();
    }

    public Optional<Summary> summary(long bookingId) {
        return jdbc.sql(SELECT_SUMMARY + "WHERE b.booking_id = ?").param(bookingId).query(Summary.class).optional();
    }

    public List<Summary> byUser(long userId) {
        return jdbc.sql(SELECT_SUMMARY + "WHERE b.user_id = ? ORDER BY b.booking_id DESC LIMIT 200")
                .param(userId).query(Summary.class).list();
    }

    public List<Summary> managed(long userId, boolean allBookings) {
        return jdbc.sql(SELECT_SUMMARY + """
                WHERE :all OR EXISTS (SELECT 1 FROM user_station_assignments a
                              WHERE a.user_id = :user
                                AND a.station_id IN (b.source_station_id, b.destination_station_id))
                ORDER BY b.booking_id DESC
                LIMIT 500
                """).param("all", allBookings).param("user", userId).query(Summary.class).list();
    }

    public boolean touchesAssignedStation(long userId, long sourceId, long destinationId) {
        return jdbc.sql("""
                SELECT EXISTS (SELECT 1 FROM user_station_assignments
                               WHERE user_id = ? AND station_id IN (?, ?))
                """).params(userId, sourceId, destinationId).query(Boolean.class).single();
    }

    public List<Passenger> passengers(long bookingId) {
        return jdbc.sql("""
                SELECT bp.passenger_id, bp.passenger_name, bp.age, bp.gender, c.coach_number, s.seat_number,
                       bp.berth_type, bp.passenger_status, bp.fare
                FROM booking_passengers bp
                LEFT JOIN seats s ON s.seat_id = bp.seat_id
                LEFT JOIN coaches c ON c.coach_id = s.coach_id
                WHERE bp.booking_id = ?
                ORDER BY bp.passenger_id
                """).param(bookingId).query(Passenger.class).list();
    }
}
