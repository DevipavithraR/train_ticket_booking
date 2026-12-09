-- ===================== Seat inventory as one bitmask per seat per run =====================
-- Bit (n - 1) is route segment n (the leg from stop n to stop n + 1).
CREATE TABLE seat_inventory (
    train_run_id      BIGINT NOT NULL REFERENCES train_runs,
    seat_id           BIGINT NOT NULL REFERENCES seats,
    occupied_segments BIGINT NOT NULL DEFAULT 0,
    version           INT NOT NULL DEFAULT 0,
    PRIMARY KEY (train_run_id, seat_id)
);

-- Who holds which segments of which seat
CREATE TABLE seat_allocations (
    allocation_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    booking_id    BIGINT NOT NULL REFERENCES bookings,
    passenger_id  BIGINT NOT NULL REFERENCES booking_passengers,
    train_run_id  BIGINT NOT NULL REFERENCES train_runs,
    seat_id       BIGINT NOT NULL REFERENCES seats,
    segment_mask  BIGINT NOT NULL,
    status        VARCHAR(10) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'RELEASED'))
);
CREATE UNIQUE INDEX idx_allocations_active_passenger ON seat_allocations (passenger_id) WHERE status = 'ACTIVE';
CREATE INDEX idx_allocations_booking ON seat_allocations (booking_id) WHERE status = 'ACTIVE';

-- Carry existing reservations over
INSERT INTO seat_inventory (train_run_id, seat_id, occupied_segments)
SELECT train_run_id, seat_id, bit_or(1::BIGINT << (segment_sequence - 1))
FROM seat_segment_inventory
GROUP BY train_run_id, seat_id;

INSERT INTO seat_allocations (booking_id, passenger_id, train_run_id, seat_id, segment_mask)
SELECT b.booking_id, bp.passenger_id, b.train_run_id, bp.seat_id,
       ((1::BIGINT << (b.to_sequence - b.from_sequence)) - 1) << (b.from_sequence - 1)
FROM booking_passengers bp
JOIN bookings b ON b.booking_id = bp.booking_id
WHERE b.booking_status IN ('PENDING', 'CONFIRMED') AND bp.seat_id IS NOT NULL;

-- The old table is kept for now (renamed) so the data can be compared; a later migration drops it.
ALTER TABLE seat_segment_inventory RENAME TO legacy_seat_segment_inventory;

-- ===================== Bookings =====================
ALTER TABLE bookings ALTER COLUMN booking_status TYPE VARCHAR(20);
ALTER TABLE bookings DROP CONSTRAINT bookings_booking_status_check;
ALTER TABLE bookings ADD CONSTRAINT bookings_booking_status_check CHECK (booking_status IN
    ('PENDING', 'CONFIRMED', 'CANCELLED', 'FAILED', 'EXPIRED', 'PARTIALLY_CANCELLED', 'WAITLISTED'));
ALTER TABLE bookings ALTER COLUMN hold_expires_at DROP NOT NULL;   -- a waitlisted booking holds nothing yet
ALTER TABLE bookings
    ADD COLUMN quota VARCHAR(10) NOT NULL DEFAULT 'GENERAL' CHECK (quota IN ('GENERAL', 'TATKAL', 'LADIES')),
    ADD COLUMN fare_rule_version INT NOT NULL DEFAULT 1,
    ADD COLUMN fare_breakdown JSONB;
DROP INDEX idx_bookings_pending;
CREATE INDEX idx_bookings_pending ON bookings (hold_expires_at) WHERE booking_status = 'PENDING';
CREATE INDEX idx_bookings_user ON bookings (user_id, booking_id DESC);
CREATE INDEX idx_bookings_run ON bookings (train_run_id);

CREATE SEQUENCE pnr_sequence START 100000;

ALTER TABLE booking_passengers ALTER COLUMN seat_id DROP NOT NULL;   -- waitlisted passengers have no seat yet
ALTER TABLE booking_passengers ADD COLUMN fare NUMERIC(10, 2), ADD COLUMN berth_preference VARCHAR(30);
UPDATE booking_passengers bp
SET fare = b.total_fare / (SELECT count(*) FROM booking_passengers x WHERE x.booking_id = bp.booking_id)
FROM bookings b WHERE b.booking_id = bp.booking_id;
ALTER TABLE booking_passengers ALTER COLUMN fare SET NOT NULL;

CREATE TABLE waiting_list (
    waitlist_id  BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    booking_id   BIGINT NOT NULL UNIQUE REFERENCES bookings,
    train_run_id BIGINT NOT NULL REFERENCES train_runs,
    travel_class VARCHAR(4) NOT NULL,
    quota        VARCHAR(10) NOT NULL,
    from_sequence INT NOT NULL,
    to_sequence   INT NOT NULL,
    seats_needed  INT NOT NULL,
    priority      INT NOT NULL DEFAULT 0,
    status        VARCHAR(10) NOT NULL DEFAULT 'WAITING' CHECK (status IN ('WAITING', 'PROMOTED', 'CANCELLED')),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_waiting_run ON waiting_list (train_run_id, travel_class) WHERE status = 'WAITING';

-- ===================== Fares =====================
ALTER TABLE fare_rules ADD COLUMN version INT NOT NULL DEFAULT 1;

-- ===================== Payments =====================
CREATE TABLE payment_events (
    event_id     VARCHAR(80) PRIMARY KEY,     -- the gateway's event id: a repeat is ignored
    payment_id   BIGINT NOT NULL REFERENCES payments,
    event_type   VARCHAR(30) NOT NULL,
    processed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ===================== Cancellations and refunds (several per booking now) =====================
ALTER TABLE cancellations DROP CONSTRAINT cancellations_booking_id_key;
ALTER TABLE cancellations
    ADD COLUMN passengers_cancelled INT NOT NULL DEFAULT 0,
    ADD COLUMN refund_amount NUMERIC(10, 2) NOT NULL DEFAULT 0;
ALTER TABLE refunds DROP CONSTRAINT refunds_payment_id_key;
ALTER TABLE refunds ADD COLUMN cancellation_id BIGINT REFERENCES cancellations;
CREATE INDEX idx_refunds_payment ON refunds (payment_id);

-- ===================== Train runs: delay and cancellation =====================
ALTER TABLE train_runs
    ADD COLUMN delay_minutes INT NOT NULL DEFAULT 0 CHECK (delay_minutes >= 0),
    ADD COLUMN status_note VARCHAR(255);
