package com.trainbooking.search;

import java.math.BigDecimal;
import java.math.RoundingMode;

public final class FareCalculator {

    private FareCalculator() {
    }

    /** Per passenger: max(distance x rate, minimum fare) + reservation charge + other charges. */
    public static BigDecimal calculate(BigDecimal distanceKm, SearchRepository.FareRule rule) {
        return distanceKm.multiply(rule.ratePerKm())
                .max(rule.minimumFare())
                .add(rule.reservationCharge())
                .add(rule.otherCharge())
                .setScale(2, RoundingMode.HALF_UP);
    }
}
