package com.trainbooking.outbox;

import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import tools.jackson.databind.json.JsonMapper;

/** Observer of the outbox: turns booking events into in-app notifications and an email (logged). */
@Component
public class NotificationConsumer {

    private static final Logger log = LoggerFactory.getLogger(NotificationConsumer.class);
    static final String NAME = "notifications";

    private final JdbcClient jdbc;
    private final JsonMapper json = new JsonMapper();

    public NotificationConsumer(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** Throws on failure so the processor retries; a repeat delivery is ignored by the caller's guard. */
    @SuppressWarnings("unchecked")
    public void handle(OutboxService.Event event) {
        if (event.recipientId() == null) {
            return;
        }
        Map<String, Object> payload = json.readValue(event.payload(), Map.class);
        String pnr = String.valueOf(payload.getOrDefault("pnr", ""));
        String title;
        String body;
        switch (event.eventType()) {
            case "BOOKING_CONFIRMED" -> { title = "Booking confirmed"; body = "Your booking " + pnr + " is confirmed."; }
            case "BOOKING_CANCELLED" -> { title = "Booking cancelled"; body = "Booking " + pnr + " was cancelled. " + payload.getOrDefault("detail", ""); }
            case "BOOKING_EXPIRED" -> { title = "Seat hold expired"; body = "The hold on booking " + pnr + " expired before payment."; }
            case "BOOKING_WAITLISTED" -> { title = "You are on the waiting list"; body = "Booking " + pnr + " is waitlisted. We will tell you if a seat opens up."; }
            case "WAITLIST_PROMOTED" -> { title = "A seat opened up"; body = "Booking " + pnr + " now has seats held. Pay before the hold ends."; }
            case "PAYMENT_FAILED" -> { title = "Payment failed"; body = "Payment for booking " + pnr + " did not go through."; }
            case "REFUND_INITIATED" -> { title = "Refund initiated"; body = "A refund of " + payload.getOrDefault("amount", "") + " for booking " + pnr + " is on its way."; }
            case "TRAIN_DELAYED" -> { title = "Train delayed"; body = "Train " + payload.getOrDefault("train", "") + " is delayed by " + payload.getOrDefault("minutes", "") + " minutes."; }
            case "TRAIN_CANCELLED" -> { title = "Train cancelled"; body = "Train " + payload.getOrDefault("train", "") + " on " + payload.getOrDefault("date", "") + " is cancelled. A full refund is on its way."; }
            default -> { title = event.eventType(); body = event.payload(); }
        }
        boolean wantsEmail = jdbc.sql("SELECT email_notifications FROM users WHERE user_id = ?")
                .param(event.recipientId()).query(Boolean.class).optional().orElse(false);
        if (wantsEmail) {
            // Logging sink: swap for an SMTP or provider sender without touching the callers.
            log.info("EMAIL to user {}: {} - {}", event.recipientId(), title, body);
        }
        String link = payload.get("bookingId") == null ? null : "/bookings/" + payload.get("bookingId");
        jdbc.sql("""
                INSERT INTO notifications (user_id, event_type, title, body, link, email_status)
                VALUES (?, ?, ?, ?, ?, ?)
                """).params(event.recipientId(), event.eventType(), title, body, link, wantsEmail ? "SENT" : "SKIPPED").update();
    }
}
