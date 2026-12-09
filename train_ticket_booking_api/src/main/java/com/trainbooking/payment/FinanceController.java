package com.trainbooking.payment;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.List;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

import com.trainbooking.common.ApiException;
import com.trainbooking.common.ApiResponse;
import com.trainbooking.common.AuditService;
import com.trainbooking.security.CurrentUser;

/** Refunds and reports: read-mostly SQL, so no separate service layer. */
@RestController
public class FinanceController {

    record Refund(long refundId, String pnr, String transactionReference, BigDecimal amount,
                  BigDecimal refundAmount, String refundStatus, OffsetDateTime refundedAt) {
    }

    record Totals(long confirmedBookings, long cancelledBookings, BigDecimal grossRevenue,
                  BigDecimal refundedAmount, BigDecimal pendingRefunds) {
    }

    record Occupancy(String trainNumber, String trainName, java.time.LocalDate journeyDate,
                     long passengers, long totalSeats) {
    }

    record Report(Totals totals, List<Occupancy> occupancy) {
    }

    private final JdbcClient jdbc;
    private final AuditService audit;

    public FinanceController(JdbcClient jdbc, AuditService audit) {
        this.jdbc = jdbc;
        this.audit = audit;
    }

    @GetMapping("/api/refunds")
    ApiResponse<List<Refund>> refunds() {
        return ApiResponse.ok(jdbc.sql("""
                SELECT rf.refund_id, b.pnr, p.transaction_reference, p.amount, rf.refund_amount,
                       rf.refund_status, rf.refunded_at
                FROM refunds rf
                JOIN payments p ON p.payment_id = rf.payment_id
                JOIN bookings b ON b.booking_id = p.booking_id
                ORDER BY rf.refund_id DESC
                LIMIT 500
                """).query(Refund.class).list());
    }

    @PostMapping("/api/refunds/{id}/process")
    @Transactional
    public ApiResponse<Void> process(CurrentUser caller, @PathVariable long id) {
        // The status condition makes a second attempt a no-op.
        var paymentId = jdbc.sql("""
                UPDATE refunds SET refund_status = 'PROCESSED', refunded_at = now()
                WHERE refund_id = ? AND refund_status = 'PENDING'
                RETURNING payment_id
                """).param(id).query(Long.class).optional()
                .orElseThrow(() -> ApiException.conflict("Refund not found or already processed"));
        // The payment counts as refunded only when everything paid has been given back (partial refunds keep it SUCCESS).
        jdbc.sql("""
                UPDATE payments SET payment_status = 'REFUNDED'
                WHERE payment_id = ? AND (SELECT COALESCE(sum(refund_amount), 0) FROM refunds
                                          WHERE payment_id = ? AND refund_status = 'PROCESSED') >= amount
                """).params(paymentId, paymentId).update();
        audit.record(caller.userId(), "REFUND_PROCESSED", "REFUND", id, "PENDING", "PROCESSED");
        return ApiResponse.ok("Refund processed", null);
    }

    @GetMapping("/api/reports/summary")
    ApiResponse<Report> summary() {
        Totals totals = jdbc.sql("""
                SELECT (SELECT count(*) FROM bookings WHERE booking_status = 'CONFIRMED') AS confirmed_bookings,
                       (SELECT count(*) FROM bookings WHERE booking_status = 'CANCELLED') AS cancelled_bookings,
                       (SELECT COALESCE(sum(amount), 0) FROM payments
                         WHERE payment_status IN ('SUCCESS', 'REFUNDED')) AS gross_revenue,
                       (SELECT COALESCE(sum(refund_amount), 0) FROM refunds
                         WHERE refund_status = 'PROCESSED') AS refunded_amount,
                       (SELECT COALESCE(sum(refund_amount), 0) FROM refunds
                         WHERE refund_status = 'PENDING') AS pending_refunds
                """).query(Totals.class).single();
        List<Occupancy> occupancy = jdbc.sql("""
                SELECT t.train_number, t.train_name, r.journey_date,
                       count(bp.passenger_id) AS passengers,
                       (SELECT count(*) FROM seats s JOIN coaches c ON c.coach_id = s.coach_id
                         WHERE c.train_id = t.train_id) AS total_seats
                FROM train_runs r
                JOIN trains t ON t.train_id = r.train_id
                JOIN bookings b ON b.train_run_id = r.train_run_id AND b.booking_status = 'CONFIRMED'
                JOIN booking_passengers bp ON bp.booking_id = b.booking_id
                GROUP BY t.train_id, r.train_run_id
                ORDER BY r.journey_date DESC
                LIMIT 100
                """).query(Occupancy.class).list();
        return ApiResponse.ok(new Report(totals, occupancy));
    }
}
