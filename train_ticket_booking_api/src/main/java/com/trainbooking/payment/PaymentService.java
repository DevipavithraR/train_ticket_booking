package com.trainbooking.payment;

import java.time.Duration;
import java.time.Instant;
import java.util.Map;

import io.micrometer.core.instrument.MeterRegistry;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import com.trainbooking.booking.BookingRepository;
import com.trainbooking.common.ApiException;
import com.trainbooking.common.CircuitBreaker;
import com.trainbooking.outbox.OutboxService;

/**
 * Two short transactions with the gateway call between them, so no database lock is held while
 * waiting for the payment provider. The outcome is applied by applyEvent, the same code path the
 * webhook uses, and each gateway event id is applied at most once.
 */
@Service
public class PaymentService {

    private final BookingRepository bookings;
    private final PaymentGateway gateway;
    private final OutboxService outbox;
    private final TransactionTemplate transaction;
    private final MeterRegistry metrics;
    private final CircuitBreaker breaker = new CircuitBreaker(5, Duration.ofSeconds(30), 2);

    public PaymentService(BookingRepository bookings, PaymentGateway gateway, OutboxService outbox,
                          TransactionTemplate transaction, MeterRegistry metrics) {
        this.metrics = metrics;
        this.bookings = bookings;
        this.gateway = gateway;
        this.outbox = outbox;
        this.transaction = transaction;
    }

    public String initiate(long userId, long bookingId, String method, boolean simulateFailure) {
        // 1. Claim the payment. Returns null when the booking is already paid (repeat request).
        BookingRepository.Payment payment = transaction.execute(status -> {
            var booking = bookings.lock(bookingId)
                    .filter(b -> b.userId() == userId)
                    .orElseThrow(() -> ApiException.notFound("Booking not found"));
            if (booking.bookingStatus().equals("CONFIRMED")) {
                return null;
            }
            if (!booking.bookingStatus().equals("PENDING")
                    || booking.holdExpiresAt().toInstant().isBefore(Instant.now())) {
                throw ApiException.conflict("This booking can no longer be paid");
            }
            if (bookings.startPayment(bookingId, method) == 0) {
                throw ApiException.conflict("Payment is already in progress");
            }
            return bookings.payment(bookingId);
        });
        if (payment == null) {
            return "Booking is already confirmed";
        }

        // 2. Call the provider outside any transaction, behind a retry and circuit breaker.
        boolean success;
        try {
            success = breaker.call(() ->
                    gateway.charge(payment.transactionReference(), payment.amount(), method, simulateFailure));
        } catch (RuntimeException e) {
            // Provider unreachable: release the claim so the customer can try again within the hold.
            transaction.executeWithoutResult(s -> bookings.setPaymentStatus(payment.paymentId(), "INITIATED"));
            throw ApiException.conflict("The payment provider is unavailable, please try again shortly");
        }

        // 3. Record the outcome (the mock gateway reports it immediately; a real one calls the webhook).
        return applyEvent("sync-" + payment.transactionReference(), payment.transactionReference(), success);
    }

    /** Applies a payment outcome exactly once per event id. */
    public String applyEvent(String eventId, String reference, boolean success) {
        return transaction.execute(status -> {
            long bookingId = bookings.paymentByReference(reference)
                    .flatMap(p -> bookings.bookingOfPayment(p.paymentId()))
                    .orElseThrow(() -> ApiException.notFound("Unknown payment reference"));
            var booking = bookings.lock(bookingId).orElseThrow();
            var payment = bookings.payment(bookingId);   // re-read under the lock
            if (!bookings.recordPaymentEvent(eventId, payment.paymentId(), success ? "SUCCEEDED" : "FAILED")) {
                return "Event already processed";
            }
            if (payment.paymentStatus().equals("SUCCESS") || payment.paymentStatus().equals("REFUNDED")) {
                return "Payment already completed";
            }
            boolean stillHeld = booking.bookingStatus().equals("PENDING");
            metrics.counter("payment.outcome", "result", success ? (stillHeld ? "confirmed" : "late_refund") : "failed").increment();
            if (!success) {
                bookings.setPaymentStatus(payment.paymentId(), "FAILED");
                if (stillHeld) {
                    bookings.transition(bookingId, "PENDING", "FAILED");
                    bookings.setPassengerStatus(bookingId, "RELEASED");
                    bookings.releaseAll(bookingId);
                }
                outbox.publish("PAYMENT_FAILED", "BOOKING", bookingId, booking.userId(),
                        Map.of("bookingId", bookingId, "pnr", booking.pnr()));
                return "Payment failed, the seats were released";
            }
            bookings.setPaymentStatus(payment.paymentId(), "SUCCESS");
            if (!stillHeld) {
                // Charged after the hold was lost: the money must go back.
                bookings.insertRefund(payment.paymentId(), null, payment.amount());
                outbox.publish("REFUND_INITIATED", "BOOKING", bookingId, booking.userId(),
                        Map.of("bookingId", bookingId, "pnr", booking.pnr(), "amount", payment.amount().toPlainString()));
                return "The seat hold expired, a refund has been initiated";
            }
            bookings.transition(bookingId, "PENDING", "CONFIRMED");
            bookings.setPassengerStatus(bookingId, "CONFIRMED");
            outbox.publish("BOOKING_CONFIRMED", "BOOKING", bookingId, booking.userId(),
                    Map.of("bookingId", bookingId, "pnr", booking.pnr()));
            return "Booking confirmed";
        });
    }
}
