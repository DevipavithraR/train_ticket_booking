package com.trainbooking.common;

import java.io.IOException;
import java.util.concurrent.TimeUnit;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import com.trainbooking.dsa.LruCache;
import com.trainbooking.dsa.TokenBucket;

/**
 * Token-bucket limits per client address: a tight bucket for credential endpoints (brute force,
 * reset-email spam) and a roomier one for booking writes. Buckets live in a bounded LRU cache.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 10)
public class RateLimitFilter extends OncePerRequestFilter {

    private final LruCache<String, TokenBucket> buckets = new LruCache<>(20_000);
    private final int authCapacity;
    private final int writeCapacity;

    public RateLimitFilter(@Value("${app.rate-limit.auth-capacity:20}") int authCapacity,
                           @Value("${app.rate-limit.write-capacity:120}") int writeCapacity) {
        this.authCapacity = authCapacity;
        this.writeCapacity = writeCapacity;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String path = request.getRequestURI();
        boolean post = request.getMethod().equals("POST");
        String scope = null;
        int capacity = 0;
        if (post && (path.equals("/api/auth/login") || path.equals("/api/auth/register")
                || path.equals("/api/auth/forgot-password") || path.equals("/api/auth/reset-password"))) {
            scope = "auth";
            capacity = authCapacity;
        } else if (post && (path.equals("/api/bookings") || path.equals("/api/payments/initiate"))) {
            scope = "write";
            capacity = writeCapacity;
        }
        if (scope != null) {
            String key = scope + "|" + request.getRemoteAddr();
            TokenBucket bucket;
            synchronized (buckets) {
                bucket = buckets.get(key).orElse(null);
                if (bucket == null) {
                    bucket = new TokenBucket(capacity, capacity / 60.0);   // refills fully in a minute
                    buckets.put(key, bucket, TimeUnit.HOURS.toNanos(1));
                }
            }
            if (!bucket.tryAcquire()) {
                response.setStatus(429);
                response.setHeader("Retry-After", String.valueOf(Math.max(1, bucket.retryAfterSeconds())));
                response.setContentType("application/json");
                response.getWriter().write("{\"success\":false,\"message\":\"Too many requests, slow down\"}");
                return;
            }
        }
        chain.doFilter(request, response);
    }
}
