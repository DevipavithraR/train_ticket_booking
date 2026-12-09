-- Transactional outbox: written in the same transaction as the change it describes.
CREATE TABLE outbox_events (
    event_id        BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    event_type      VARCHAR(50) NOT NULL,
    aggregate_type  VARCHAR(30) NOT NULL,
    aggregate_id    BIGINT NOT NULL,
    recipient_id    BIGINT REFERENCES users,
    payload         JSONB NOT NULL,
    status          VARCHAR(8) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'DONE', 'DEAD')),
    attempts        INT NOT NULL DEFAULT 0,
    next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_error      TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_outbox_due ON outbox_events (next_attempt_at) WHERE status = 'PENDING';

-- A consumer records each event it has handled, so a repeat delivery has no second effect.
CREATE TABLE processed_events (
    consumer     VARCHAR(50) NOT NULL,
    event_id     BIGINT NOT NULL REFERENCES outbox_events,
    processed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (consumer, event_id)
);

CREATE TABLE notifications (
    notification_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id         BIGINT NOT NULL REFERENCES users,
    event_type      VARCHAR(50) NOT NULL,
    title           VARCHAR(150) NOT NULL,
    body            VARCHAR(500) NOT NULL,
    link            VARCHAR(200),
    read_at         TIMESTAMPTZ,
    email_status    VARCHAR(10) NOT NULL DEFAULT 'SKIPPED' CHECK (email_status IN ('SENT', 'FAILED', 'SKIPPED')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_notifications_user ON notifications (user_id, notification_id DESC);

CREATE TABLE saved_passengers (
    saved_passenger_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id            BIGINT NOT NULL REFERENCES users,
    name               VARCHAR(100) NOT NULL,
    age                INT NOT NULL CHECK (age BETWEEN 1 AND 120),
    gender             VARCHAR(15) NOT NULL,
    berth_preference   VARCHAR(30)
);
CREATE INDEX idx_saved_passengers_user ON saved_passengers (user_id);
