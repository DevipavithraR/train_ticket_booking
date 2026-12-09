package com.trainbooking;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;

import org.junit.jupiter.api.Test;

import com.trainbooking.common.CircuitBreaker;

class CircuitBreakerTest {

    @Test
    void retriesThenOpensAfterRepeatedFailuresAndClosesAfterTheCoolDown() {
        var clock = new AtomicLong();
        var breaker = new CircuitBreaker(2, Duration.ofSeconds(10), 2, clock::get);
        var calls = new AtomicInteger();

        assertThat(breaker.call(() -> "ok")).isEqualTo("ok");
        for (int i = 0; i < 2; i++) {
            assertThatThrownBy(() -> breaker.call(() -> {
                calls.incrementAndGet();
                throw new IllegalStateException("down");
            })).isInstanceOf(IllegalStateException.class);
        }
        assertThat(calls.get()).isEqualTo(4);          // two attempts per call
        assertThat(breaker.isOpen()).isTrue();

        int before = calls.get();
        assertThatThrownBy(() -> breaker.call(() -> "never")).hasMessageContaining("Circuit open");
        assertThat(calls.get()).isEqualTo(before);       // failed fast, the provider was not called

        clock.addAndGet(Duration.ofSeconds(11).toNanos());
        assertThat(breaker.call(() -> "recovered")).isEqualTo("recovered");
        assertThat(breaker.isOpen()).isFalse();
    }
}
