package com.trainbooking.booking;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class BookingRepository {

    public record Run(long trainRunId, String status) {
    }

    public record Seat(long seatId, String berthType) {
    }

    /** Booking row used by the business rules. */
    public record LockedBooking(long bookingId, long userId, long sourceStationId, long destinationStationId,
                                String bookingStatus, BigDecimal totalFare, OffsetDateTime departureAt,
                                OffsetDateTime holdExpiresAt) {
    }

    public record Summary(long bookingId, String pnr, String bookingStatus, String trainNumber, String trainName,
                          String sourceStation, String destinationStation, String travelClass,
                          OffsetDateTime departureAt, BigDecimal totalFare, OffsetDateTime holdExpiresAt,
                          OffsetDateTime bookedAt, String paymentStatus, String refundStatus,
                          BigDecimal refundAmount) {
    }

    public record Passenger(String passengerName, int age, String gender, String coachNumber, int seatNumber,
                            String berthType, String passengerStatus) {
    }

    public record Payment(long paymentId, String transactionReference, BigDecimal amount, String paymentStatus) {
    }

    private static final String SELECT_SUMMARY = """
            SELECT b.booking_id, b.pnr, b.booking_status, t.train_number, t.train_name,
                   s.station_name AS source_station, d.station_name AS destination_station, b.travel_class,
                   b.departure_at, b.total_fare, b.hold_expires_at, b.booked_at, p.payment_status,
                   rf.refund_status, rf.refund_amount
            FROM bookings b
            JOIN train_runs r ON r.train_run_id = b.train_run_id
            JOIN trains t ON t.train_id = r.train_id
            JOIN stations s ON s.station_id = b.source_station_id
            JOIN stations d ON d.station_id = b.destination_station_id
            JOIN payments p ON p.booking_id = b.booking_id
            LEFT JOIN refunds rf ON rf.payment_id = p.payment_id
            """;

    private final JdbcClient jdbc;

    public BookingRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** Creates the run for this date if needed and locks it, serialising seat allocation per run. */
    public Run lockRun(long trainId, LocalDate runDate) {
        jdbc.sql("INSERT INTO train_runs (train_id, journey_date) VALUES (?, ?) ON CONFLICT (train_id, journey_date) DO NOTHING")
                .params(trainId, runDate).update();
        return jdbc.sql("SELECT train_run_id, status FROM train_runs WHERE train_id = ? AND journey_date = ? FOR UPDATE")
                .params(trainId, runDate).query(Run.class).single();
    }

    public Optional<Long> findByIdempotencyKey(long userId, String key) {
        return jdbc.sql("SELECT booking_id FROM bookings WHERE user_id = ? AND idempotency_key = ?")
                .params(userId, key).query(Long.class).optional();
    }

    public List<Seat> freeSeats(long trainId, long trainRunId, String coachType, int from, int to) {
        return jdbc.sql("""
                SELECT s.seat_id, s.berth_type
                FROM seats s JOIN coaches c ON c.coach_id = s.coach_id
                WHERE c.train_id = ? AND c.coach_type = ?
                  AND NOT EXISTS (SELECT 1 FROM seat_segment_inventory inv
                                  WHERE inv.train_run_id = ? AND inv.seat_id = s.seat_id
                                    AND inv.segment_sequence >= ? AND inv.segment_sequence < ?)
                ORDER BY c.coach_number, s.seat_number
                """).params(trainId, coachType, trainRunId, from, to).query(Seat.class).list();
    }

    public boolean pnrExists(String pnr) {
        return jdbc.sql("SELECT EXISTS (SELECT 1 FROM bookings WHERE pnr = ?)").param(pnr).query(Boolean.class).single();
    }

    public long insertBooking(String pnr, long userId, long runId, long sourceId, long destinationId,
                              String travelClass, int from, int to, OffsetDateTime departureAt, BigDecimal totalFare,
                              OffsetDateTime holdExpiresAt, String idempotencyKey) {
        return jdbc.sql("""
                INSERT INTO bookings (pnr, user_id, train_run_id, source_station_id, destination_station_id,
                    travel_class, from_sequence, to_sequence, departure_at, total_fare, hold_expires_at, idempotency_key)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING booking_id
                """)
                .params(pnr, userId, runId, sourceId, destinationId, travelClass, from, to, departureAt, totalFare,
                        holdExpiresAt, idempotencyKey)
                .query(Long.class).single();
    }

    public void insertPassenger(long bookingId, String name, int age, String gender, Seat seat) {
        jdbc.sql("""
                INSERT INTO booking_passengers (booking_id, passenger_name, age, gender, seat_id, berth_type, passenger_status)
                VALUES (?, ?, ?, ?, ?, ?, 'HELD')
                """).params(bookingId, name, age, gender, seat.seatId(), seat.berthType()).update();
    }

    public void reserveSegments(long runId, long seatId, long bookingId, int from, int to) {
        jdbc.sql("""
                INSERT INTO seat_segment_inventory (train_run_id, seat_id, segment_sequence, booking_id)
                SELECT ?, ?, segment, ? FROM generate_series(CAST(? AS int), CAST(? AS int)) AS segment
                """).params(runId, seatId, bookingId, from, to - 1).update();
    }

    public void insertPayment(long bookingId, String reference, BigDecimal amount) {
        jdbc.sql("INSERT INTO payments (booking_id, transaction_reference, amount) VALUES (?, ?, ?)")
                .params(bookingId, reference, amount).update();
    }

    public Optional<LockedBooking> lock(long bookingId) {
        return jdbc.sql("""
                SELECT booking_id, user_id, source_station_id, destination_station_id, booking_status, total_fare,
                       departure_at, hold_expires_at
                FROM bookings WHERE booking_id = ? FOR UPDATE
                """).param(bookingId).query(LockedBooking.class).optional();
    }

    public void setStatus(long bookingId, String bookingStatus, String passengerStatus) {
        jdbc.sql("UPDATE bookings SET booking_status = ? WHERE booking_id = ?").params(bookingStatus, bookingId).update();
        jdbc.sql("UPDATE booking_passengers SET passenger_status = ? WHERE booking_id = ?")
                .params(passengerStatus, bookingId).update();
    }

    public void releaseSeats(long bookingId) {
        jdbc.sql("DELETE FROM seat_segment_inventory WHERE booking_id = ?").param(bookingId).update();
    }

    /** Fails expired holds and frees their seats. Pass null to sweep every run. */
    public int releaseExpiredHolds(Long trainRunId) {
        return jdbc.sql("""
                WITH expired AS (
                    UPDATE bookings SET booking_status = 'FAILED'
                    WHERE booking_status = 'PENDING' AND hold_expires_at < now()
                      AND (CAST(:run AS bigint) IS NULL OR train_run_id = :run)
                    RETURNING booking_id
                ), seats_released AS (
                    DELETE FROM seat_segment_inventory WHERE booking_id IN (SELECT booking_id FROM expired)
                ), passengers_released AS (
                    UPDATE booking_passengers SET passenger_status = 'RELEASED'
                    WHERE booking_id IN (SELECT booking_id FROM expired)
                ), payments_failed AS (
                    UPDATE payments SET payment_status = 'FAILED'
                    WHERE booking_id IN (SELECT booking_id FROM expired) AND payment_status = 'INITIATED'
                )
                SELECT count(*) FROM expired
                """).param("run", trainRunId).query(Integer.class).single();
    }

    public Payment payment(long bookingId) {
        return jdbc.sql("SELECT payment_id, transaction_reference, amount, payment_status FROM payments WHERE booking_id = ?")
                .param(bookingId).query(Payment.class).single();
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

    public BigDecimal cancellationPercent(long hoursBeforeDeparture) {
        return jdbc.sql("""
                SELECT charge_percent FROM cancellation_rules WHERE min_hours_before <= ?
                ORDER BY min_hours_before DESC LIMIT 1
                """).param(hoursBeforeDeparture).query(BigDecimal.class).optional().orElse(BigDecimal.valueOf(100));
    }

    public void insertCancellation(long bookingId, String reason, BigDecimal charge) {
        jdbc.sql("INSERT INTO cancellations (booking_id, cancellation_reason, cancellation_charge) VALUES (?, ?, ?)")
                .params(bookingId, reason, charge).update();
    }

    public void insertRefund(long paymentId, BigDecimal amount) {
        jdbc.sql("INSERT INTO refunds (payment_id, refund_amount) VALUES (?, ?)").params(paymentId, amount).update();
    }

    public record Owner(long userId, long sourceStationId, long destinationStationId) {
    }

    public Optional<Owner> owner(long bookingId) {
        return jdbc.sql("SELECT user_id, source_station_id, destination_station_id FROM bookings WHERE booking_id = ?")
                .param(bookingId).query(Owner.class).optional();
    }

    public Optional<Summary> summary(long bookingId) {
        return jdbc.sql(SELECT_SUMMARY + "WHERE b.booking_id = ?").param(bookingId).query(Summary.class).optional();
    }

    public List<Summary> byUser(long userId) {
        return jdbc.sql(SELECT_SUMMARY + "WHERE b.user_id = ? ORDER BY b.booking_id DESC")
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
                SELECT bp.passenger_name, bp.age, bp.gender, c.coach_number, s.seat_number, bp.berth_type,
                       bp.passenger_status
                FROM booking_passengers bp
                JOIN seats s ON s.seat_id = bp.seat_id
                JOIN coaches c ON c.coach_id = s.coach_id
                WHERE bp.booking_id = ?
                ORDER BY bp.passenger_id
                """).param(bookingId).query(Passenger.class).list();
    }
}
