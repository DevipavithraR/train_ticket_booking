package com.trainbooking.payment;

import java.math.BigDecimal;

import org.springframework.stereotype.Component;

@Component
public class MockPaymentGateway implements PaymentGateway {

    @Override
    public boolean charge(String transactionReference, BigDecimal amount, String method, boolean simulateFailure) {
        return !simulateFailure;
    }
}
