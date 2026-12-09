package com.trainbooking.common;

import java.time.Duration;
import java.util.function.LongSupplier;
import java.util.function.Supplier;

/**
 * Small hand-written circuit breaker with retry. CLOSED passes calls through; after N consecutive
 * failures it OPENs and fails fast; after the cool-down one trial call (HALF-OPEN) decides.
 */
public final class CircuitBreaker {

    private final int failureThreshold;
    private final long openNanos;
    private final int attempts;
    private final LongSupplier nanoClock;
    private int consecutiveFailures;
    private long openedAt;
    private boolean open;

    public CircuitBreaker(int failureThreshold, Duration openFor, int attempts) {
        this(failureThreshold, openFor, attempts, System::nanoTime);
    }

    public CircuitBreaker(int failureThreshold, Duration openFor, int attempts, LongSupplier nanoClock) {
        this.failureThreshold = failureThreshold;
        this.openNanos = openFor.toNanos();
        this.attempts = attempts;
        this.nanoClock = nanoClock;
    }

    public <T> T call(Supplier<T> action) {
        synchronized (this) {
            if (open && nanoClock.getAsLong() - openedAt < openNanos) {
                throw new IllegalStateException("Circuit open: the provider is temporarily unavailable");
            }
        }
        RuntimeException last = null;
        for (int i = 0; i < attempts; i++) {
            try {
                T result = action.get();
                synchronized (this) {
                    consecutiveFailures = 0;
                    open = false;
                }
                return result;
            } catch (RuntimeException e) {
                last = e;
            }
        }
        synchronized (this) {
            consecutiveFailures++;
            if (consecutiveFailures >= failureThreshold || open) {
                open = true;
                openedAt = nanoClock.getAsLong();
            }
        }
        throw last;
    }

    public synchronized boolean isOpen() {
        return open && nanoClock.getAsLong() - openedAt < openNanos;
    }
}
