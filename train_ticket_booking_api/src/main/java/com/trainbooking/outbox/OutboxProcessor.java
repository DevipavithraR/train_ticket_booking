package com.trainbooking.outbox;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/** Polls the outbox. Each batch runs in one transaction holding row locks, so instances never overlap. */
@Component
public class OutboxProcessor {

    private static final Logger log = LoggerFactory.getLogger(OutboxProcessor.class);
    private static final int MAX_ATTEMPTS = 5;

    private final OutboxService outbox;
    private final NotificationConsumer consumer;
    private final TransactionTemplate transaction;

    public OutboxProcessor(OutboxService outbox, NotificationConsumer consumer, TransactionTemplate transaction,
                           io.micrometer.core.instrument.MeterRegistry metrics, org.springframework.jdbc.core.simple.JdbcClient jdbc) {
        metrics.gauge("outbox.pending", jdbc, j -> j.sql("SELECT count(*) FROM outbox_events WHERE status = 'PENDING'")
                .query(Long.class).single());
        metrics.gauge("outbox.dead", jdbc, j -> j.sql("SELECT count(*) FROM outbox_events WHERE status = 'DEAD'")
                .query(Long.class).single());
        this.outbox = outbox;
        this.consumer = consumer;
        this.transaction = transaction;
    }

    @Scheduled(fixedDelay = 2_000)
    public void poll() {
        process();
    }

    /** Public so tests can drive it without waiting for the scheduler. */
    public int process() {
        var nested = new TransactionTemplate(transaction.getTransactionManager());
        nested.setPropagationBehavior(TransactionDefinition.PROPAGATION_NESTED);
        Integer handled = transaction.execute(status -> {
            var due = outbox.claimDue(50);
            for (var event : due) {
                try {
                    // A savepoint: a failing consumer undoes only its own writes, not the whole batch.
                    nested.executeWithoutResult(s -> {
                        if (outbox.firstDelivery(NotificationConsumer.NAME, event.eventId())) {
                            consumer.handle(event);
                        }
                    });
                    outbox.markDone(event.eventId());
                } catch (RuntimeException e) {
                    log.warn("Event {} failed (attempt {}): {}", event.eventId(), event.attempts() + 1, e.getMessage());
                    outbox.markFailed(event.eventId(), event.attempts(), MAX_ATTEMPTS, e.getMessage());
                }
            }
            return due.size();
        });
        return handled == null ? 0 : handled;
    }
}
