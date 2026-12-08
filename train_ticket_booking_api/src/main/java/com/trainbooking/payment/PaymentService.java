package com.trainbooking.payment;

import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import com.trainbooking.booking.BookingRepository;
import com.trainbooking.common.ApiException;

/**
 * Two short transactions with the gateway call between them, so no database lock is held while
 * waiting for the payment provider.
 */
@Service
public class PaymentService {

    private final BookingRepository bookings;
    private final PaymentProcessor processor;
    private final TransactionTemplate transaction;

    public PaymentService(BookingRepository bookings, PaymentProcessor processor, TransactionTemplate transaction) {
        this.bookings = bookings;
        this.processor = processor;
        this.transaction = transaction;
    }

    public String pay(long userId, long bookingId, String method, boolean simulateFailure) {
        // 1. Claim the payment. Returns null when the booking is already paid (repeat request).
        BookingRepository.Payment payment = transaction.execute(status -> {
            var booking = bookings.lock(bookingId)
                    .filter(b -> b.userId() == userId)
                    .orElseThrow(() -> ApiException.notFound("Booking not found"));
            if (booking.bookingStatus().equals("CONFIRMED")) {
                return null;
            }
            if (!booking.bookingStatus().equals("PENDING")
                    || booking.holdExpiresAt().toInstant().isBefore(java.time.Instant.now())) {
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

        // 2. Call the provider outside any transaction.
        boolean success = processor.charge(payment.transactionReference(), payment.amount(), method, simulateFailure);

        // 3. Record the outcome.
        return transaction.execute(status -> {
            var booking = bookings.lock(bookingId).orElseThrow();
            boolean stillHeld = booking.bookingStatus().equals("PENDING");
            if (!success) {
                bookings.setPaymentStatus(payment.paymentId(), "FAILED");
                if (stillHeld) {
                    bookings.setStatus(bookingId, "FAILED", "RELEASED");
                    bookings.releaseSeats(bookingId);
                }
                return "Payment failed, the seats were released";
            }
            bookings.setPaymentStatus(payment.paymentId(), "SUCCESS");
            if (!stillHeld) {
                // Charged after the hold was lost: the money must go back.
                bookings.insertRefund(payment.paymentId(), payment.amount());
                return "The seat hold expired, a refund has been initiated";
            }
            bookings.setStatus(bookingId, "CONFIRMED", "CONFIRMED");
            return "Booking confirmed";
        });
    }
}
