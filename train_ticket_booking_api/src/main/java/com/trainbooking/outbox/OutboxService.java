package com.trainbooking.outbox;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

import tools.jackson.databind.json.JsonMapper;

/**
 * Transactional outbox. publish() runs inside the caller's transaction, so an event exists if and
 * only if the change it describes was committed.
 */
@Service
public class OutboxService {

    public record Event(long eventId, String eventType, String aggregateType, long aggregateId, Long recipientId,
                        String payload, String status, int attempts, String lastError, OffsetDateTime createdAt) {
    }

    private static final String COLUMNS = """
            event_id, event_type, aggregate_type, aggregate_id, recipient_id, CAST(payload AS text) AS payload,
            status, attempts, last_error, created_at
            """;

    private final JdbcClient jdbc;
    private final JsonMapper json = new JsonMapper();

    public OutboxService(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public void publish(String type, String aggregateType, long aggregateId, Long recipientId,
                        Map<String, Object> payload) {
        jdbc.sql("""
                INSERT INTO outbox_events (event_type, aggregate_type, aggregate_id, recipient_id, payload)
                VALUES (?, ?, ?, ?, CAST(? AS jsonb))
                """).params(type, aggregateType, aggregateId, recipientId, json.writeValueAsString(payload)).update();
    }

    /** Claims due events; SKIP LOCKED lets several instances poll without handling the same event twice. */
    public List<Event> claimDue(int limit) {
        return jdbc.sql("SELECT " + COLUMNS + """
                FROM outbox_events WHERE status = 'PENDING' AND next_attempt_at <= now()
                ORDER BY event_id LIMIT ? FOR UPDATE SKIP LOCKED
                """).param(limit).query(Event.class).list();
    }

    public void markDone(long eventId) {
        jdbc.sql("UPDATE outbox_events SET status = 'DONE', last_error = NULL WHERE event_id = ?").param(eventId).update();
    }

    /** Exponential backoff (2, 4, 8 ... minutes); after maxAttempts the event goes to the dead-letter state. */
    public void markFailed(long eventId, int attempts, int maxAttempts, String error) {
        int next = attempts + 1;
        String message = error == null ? "error" : error.substring(0, Math.min(error.length(), 500));
        if (next >= maxAttempts) {
            jdbc.sql("UPDATE outbox_events SET status = 'DEAD', attempts = ?, last_error = ? WHERE event_id = ?")
                    .params(next, message, eventId).update();
        } else {
            jdbc.sql("""
                    UPDATE outbox_events SET attempts = ?, last_error = ?,
                        next_attempt_at = now() + make_interval(mins => ?) WHERE event_id = ?
                    """).params(next, message, 1 << next, eventId).update();
        }
    }

    public List<Event> deadOrFailing() {
        return jdbc.sql("SELECT " + COLUMNS + """
                FROM outbox_events WHERE status = 'DEAD' OR (status = 'PENDING' AND attempts > 0)
                ORDER BY event_id DESC LIMIT 200
                """).query(Event.class).list();
    }

    public boolean replay(long eventId) {
        return jdbc.sql("""
                UPDATE outbox_events SET status = 'PENDING', attempts = 0, next_attempt_at = now()
                WHERE event_id = ? AND status = 'DEAD'
                """).param(eventId).update() > 0;
    }

    public Optional<Event> find(long eventId) {
        return jdbc.sql("SELECT " + COLUMNS + " FROM outbox_events WHERE event_id = ?").param(eventId)
                .query(Event.class).optional();
    }

    /** Idempotent-consumer guard: true the first time a consumer sees an event. */
    public boolean firstDelivery(String consumer, long eventId) {
        return jdbc.sql("INSERT INTO processed_events (consumer, event_id) VALUES (?, ?) ON CONFLICT DO NOTHING")
                .params(consumer, eventId).update() > 0;
    }
}
