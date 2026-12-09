package com.trainbooking.run;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.trainbooking.booking.BookingRepository;
import com.trainbooking.common.ApiException;
import com.trainbooking.common.AuditService;
import com.trainbooking.outbox.OutboxService;
import com.trainbooking.security.CurrentUser;

/** Operational changes to a single dated run of a train: delay it or cancel it. */
@Service
public class RunService {

    private final BookingRepository bookings;
    private final OutboxService outbox;
    private final AuditService audit;
    private final JdbcClient jdbc;

    public RunService(BookingRepository bookings, OutboxService outbox, AuditService audit, JdbcClient jdbc) {
        this.bookings = bookings;
        this.outbox = outbox;
        this.audit = audit;
        this.jdbc = jdbc;
    }

    private record Affected(long bookingId, long userId, String pnr, String status) {
    }

    private String trainNumber(long trainId) {
        return jdbc.sql("SELECT train_number FROM trains WHERE train_id = ?").param(trainId).query(String.class)
                .optional().orElseThrow(() -> ApiException.notFound("Train not found"));
    }

    private List<Affected> activeBookings(long runId) {
        return jdbc.sql("""
                SELECT booking_id, user_id, pnr, booking_status AS status FROM bookings
                WHERE train_run_id = ? AND booking_status IN ('PENDING', 'CONFIRMED', 'PARTIALLY_CANCELLED', 'WAITLISTED')
                ORDER BY booking_id
                """).param(runId).query(Affected.class).list();
    }

    /** Cancels the run, frees every seat and refunds every paid passenger in full (no cancellation charge). */
    @Transactional
    public int cancel(CurrentUser caller, long trainId, LocalDate date, String reason) {
        String number = trainNumber(trainId);
        var run = bookings.lockRun(trainId, date);
        if (run.status().equals("CANCELLED")) {
            throw ApiException.conflict("This run is already cancelled");
        }
        jdbc.sql("UPDATE train_runs SET status = 'CANCELLED', status_note = ? WHERE train_run_id = ?")
                .params(reason, run.trainRunId()).update();
        var affected = activeBookings(run.trainRunId());
        for (var a : affected) {
            bookings.lock(a.bookingId());
            var payment = bookings.payment(a.bookingId());
            boolean paid = a.status().equals("CONFIRMED") || a.status().equals("PARTIALLY_CANCELLED");
            if (paid) {
                BigDecimal refund = bookings.passengers(a.bookingId()).stream()
                        .filter(p -> List.of("CONFIRMED", "HELD").contains(p.passengerStatus()))
                        .map(BookingRepository.Passenger::fare).reduce(BigDecimal.ZERO, BigDecimal::add);
                long cancellationId = bookings.insertCancellation(a.bookingId(), "Train cancelled", BigDecimal.ZERO,
                        0, refund);
                if (refund.signum() > 0) {
                    bookings.insertRefund(payment.paymentId(), cancellationId, refund);
                }
            } else if (!payment.paymentStatus().equals("SUCCESS")) {
                bookings.setPaymentStatus(payment.paymentId(), "FAILED");
            }
            bookings.closeWaiting(a.bookingId(), "CANCELLED");
            bookings.transition(a.bookingId(), a.status(), "CANCELLED");
            bookings.setPassengerStatus(a.bookingId(), "CANCELLED");
            bookings.releaseAll(a.bookingId());
            outbox.publish("TRAIN_CANCELLED", "BOOKING", a.bookingId(), a.userId(),
                    Map.of("bookingId", a.bookingId(), "pnr", a.pnr(), "train", number, "date", date.toString()));
        }
        audit.record(caller.userId(), "RUN_CANCELLED", "TRAIN_RUN", run.trainRunId(), "SCHEDULED", "CANCELLED");
        return affected.size();
    }

    @Transactional
    public int delay(CurrentUser caller, long trainId, LocalDate date, int minutes, String note) {
        String number = trainNumber(trainId);
        var run = bookings.lockRun(trainId, date);
        if (!run.status().equals("SCHEDULED")) {
            throw ApiException.conflict("Only a scheduled run can be delayed");
        }
        jdbc.sql("UPDATE train_runs SET delay_minutes = ?, status_note = ? WHERE train_run_id = ?")
                .params(minutes, note, run.trainRunId()).update();
        var affected = activeBookings(run.trainRunId());
        for (var a : affected) {
            outbox.publish("TRAIN_DELAYED", "BOOKING", a.bookingId(), a.userId(),
                    Map.of("bookingId", a.bookingId(), "pnr", a.pnr(), "train", number, "minutes", minutes));
        }
        audit.record(caller.userId(), "RUN_DELAYED", "TRAIN_RUN", run.trainRunId(),
                String.valueOf(run.delayMinutes()), String.valueOf(minutes));
        return affected.size();
    }
}
