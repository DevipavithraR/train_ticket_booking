package com.trainbooking.search;

import java.math.BigDecimal;
import java.math.RoundingMode;

/** Fare strategy per quota: the base fare is the same, the quota decides the surcharge. */
public final class FareCalculator {

    public record Breakdown(BigDecimal base, BigDecimal reservation, BigDecimal other, BigDecimal quotaSurcharge,
                            BigDecimal total) {
    }

    public enum Quota {
        GENERAL(0), LADIES(0), TATKAL(30);

        private final int surchargePercent;

        Quota(int surchargePercent) {
            this.surchargePercent = surchargePercent;
        }

        BigDecimal surcharge(BigDecimal base) {
            return base.multiply(BigDecimal.valueOf(surchargePercent)).divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
        }
    }

    private FareCalculator() {
    }

    /** Per passenger: max(distance x rate, minimum fare) + quota surcharge + reservation + other charges. */
    public static Breakdown breakdown(BigDecimal distanceKm, SearchRepository.FareRule rule, Quota quota) {
        BigDecimal base = distanceKm.multiply(rule.ratePerKm()).max(rule.minimumFare()).setScale(2, RoundingMode.HALF_UP);
        BigDecimal surcharge = quota.surcharge(base);
        BigDecimal total = base.add(surcharge).add(rule.reservationCharge()).add(rule.otherCharge())
                .setScale(2, RoundingMode.HALF_UP);
        return new Breakdown(base, rule.reservationCharge(), rule.otherCharge(), surcharge, total);
    }

    public static BigDecimal calculate(BigDecimal distanceKm, SearchRepository.FareRule rule) {
        return breakdown(distanceKm, rule, Quota.GENERAL).total();
    }
}
