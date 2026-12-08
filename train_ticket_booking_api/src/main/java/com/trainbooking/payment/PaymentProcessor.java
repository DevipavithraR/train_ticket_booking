package com.trainbooking.payment;

import java.math.BigDecimal;

/** Replace the mock with a real gateway (e.g. Razorpay) by implementing this interface. */
public interface PaymentProcessor {

    boolean charge(String transactionReference, BigDecimal amount, String method, boolean simulateFailure);
}
