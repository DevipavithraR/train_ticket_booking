package com.trainbooking.payment;

import java.math.BigDecimal;

/** Adapter port for a payment provider. Replace the mock with a real gateway by implementing this. */
public interface PaymentGateway {

    /** Starts a charge; the final outcome arrives as a signed webhook event (or synchronously for the mock). */
    boolean charge(String transactionReference, BigDecimal amount, String method, boolean simulateFailure);
}
