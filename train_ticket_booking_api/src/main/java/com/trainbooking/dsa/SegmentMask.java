package com.trainbooking.dsa;

/**
 * One bit per route segment. A journey from stop a to stop b (1-based sequences) covers segments
 * a..b-1, stored in bits a-1..b-2, so a conflict check is a single AND.
 * A 64-bit long covers routes of up to 64 stops.
 */
public final class SegmentMask {

    public static final int MAX_STOPS = 64;

    private SegmentMask() {
    }

    public static long of(int fromSequence, int toSequence) {
        if (fromSequence < 1 || toSequence <= fromSequence || toSequence > MAX_STOPS) {
            throw new IllegalArgumentException("Invalid journey " + fromSequence + " to " + toSequence);
        }
        int segments = toSequence - fromSequence;
        long ones = segments == 64 ? -1L : (1L << segments) - 1;
        return ones << (fromSequence - 1);
    }

    public static boolean conflicts(long occupied, long requested) {
        return (occupied & requested) != 0;
    }

    public static long reserve(long occupied, long requested) {
        if (conflicts(occupied, requested)) {
            throw new IllegalStateException("Segments already occupied");
        }
        return occupied | requested;
    }

    public static long release(long occupied, long requested) {
        return occupied & ~requested;
    }
}
