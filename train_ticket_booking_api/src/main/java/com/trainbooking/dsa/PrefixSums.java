package com.trainbooking.dsa;

import java.math.BigDecimal;
import java.util.List;

/** Cumulative distances along a route, so the distance between any two stops is one subtraction. */
public final class PrefixSums {

    private final BigDecimal[] cumulative;

    /** cumulativeKm.get(i) is the distance of stop i from the origin. */
    public PrefixSums(List<BigDecimal> cumulativeKm) {
        this.cumulative = cumulativeKm.toArray(new BigDecimal[0]);
    }

    /** Distance from stop index i to stop index j (0-based, i before j). */
    public BigDecimal between(int i, int j) {
        return cumulative[j].subtract(cumulative[i]);
    }
}
