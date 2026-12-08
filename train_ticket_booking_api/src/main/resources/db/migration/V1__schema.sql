-- ===================== Identity and RBAC =====================
CREATE TABLE users (
    user_id       BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    full_name     VARCHAR(100) NOT NULL,
    email         VARCHAR(150) NOT NULL UNIQUE,
    phone         VARCHAR(15) UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    status        VARCHAR(10) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE', 'BLOCKED')),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE roles (
    role_id     BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    role_code   VARCHAR(50) NOT NULL UNIQUE,
    role_name   VARCHAR(100) NOT NULL,
    description VARCHAR(255),
    status      BOOLEAN NOT NULL DEFAULT TRUE,
    is_default  BOOLEAN NOT NULL DEFAULT FALSE,  -- granted on self-registration
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE permissions (
    permission_id   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    permission_code VARCHAR(100) NOT NULL UNIQUE,
    permission_name VARCHAR(150) NOT NULL,
    module_name     VARCHAR(100) NOT NULL,
    description     VARCHAR(255),
    status          BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE user_roles (
    user_id     BIGINT NOT NULL REFERENCES users,
    role_id     BIGINT NOT NULL REFERENCES roles,
    assigned_by BIGINT REFERENCES users,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, role_id)
);

CREATE TABLE role_permissions (
    role_id       BIGINT NOT NULL REFERENCES roles,
    permission_id BIGINT NOT NULL REFERENCES permissions,
    assigned_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE api_endpoints (
    endpoint_id   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    endpoint_name VARCHAR(150) NOT NULL,
    http_method   VARCHAR(10) NOT NULL,
    url_pattern   VARCHAR(255) NOT NULL,   -- must equal the Spring mapping pattern
    is_public     BOOLEAN NOT NULL DEFAULT FALSE,
    status        BOOLEAN NOT NULL DEFAULT TRUE,
    UNIQUE (http_method, url_pattern)
);

CREATE TABLE api_permissions (
    endpoint_id   BIGINT NOT NULL REFERENCES api_endpoints,
    permission_id BIGINT NOT NULL REFERENCES permissions,
    PRIMARY KEY (endpoint_id, permission_id)
);

CREATE TABLE security_audit_logs (
    audit_id    BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id     BIGINT REFERENCES users,
    action      VARCHAR(100) NOT NULL,
    entity_type VARCHAR(100),
    entity_id   BIGINT,
    old_value   TEXT,
    new_value   TEXT,
    ip_address  VARCHAR(50),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ===================== Railway master data =====================
CREATE TABLE stations (
    station_id   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    station_code VARCHAR(10) NOT NULL UNIQUE,
    station_name VARCHAR(100) NOT NULL,
    city         VARCHAR(100),
    state        VARCHAR(100),
    active       BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE user_station_assignments (
    user_id     BIGINT NOT NULL REFERENCES users,
    station_id  BIGINT NOT NULL REFERENCES stations,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, station_id)
);

CREATE TABLE trains (
    train_id     BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    train_number VARCHAR(10) NOT NULL UNIQUE,
    train_name   VARCHAR(100) NOT NULL,
    train_type   VARCHAR(50),
    status       VARCHAR(10) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE'))
);

CREATE TABLE train_stops (
    stop_id        BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    train_id       BIGINT NOT NULL REFERENCES trains,
    station_id     BIGINT NOT NULL REFERENCES stations,
    stop_sequence  INT NOT NULL,
    arrival_time   TIME,
    departure_time TIME,
    day_offset     INT NOT NULL DEFAULT 0,  -- days after the train left its origin
    distance_km    NUMERIC(8, 2) NOT NULL,
    UNIQUE (train_id, stop_sequence),
    UNIQUE (train_id, station_id)
);

CREATE TABLE coaches (
    coach_id     BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    train_id     BIGINT NOT NULL REFERENCES trains,
    coach_number VARCHAR(10) NOT NULL,
    coach_type   VARCHAR(4) NOT NULL CHECK (coach_type IN ('SL', '3A', '2A', '1A', 'CC')),
    total_seats  INT NOT NULL CHECK (total_seats BETWEEN 1 AND 120),
    UNIQUE (train_id, coach_number)
);

CREATE TABLE seats (
    seat_id     BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    coach_id    BIGINT NOT NULL REFERENCES coaches ON DELETE CASCADE,
    seat_number INT NOT NULL,
    berth_type  VARCHAR(30),
    UNIQUE (coach_id, seat_number)
);

CREATE TABLE train_schedules (
    schedule_id    BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    train_id       BIGINT NOT NULL REFERENCES trains,
    start_date     DATE NOT NULL,
    end_date       DATE NOT NULL,
    operating_days VARCHAR(30) NOT NULL,   -- e.g. MON,TUE,WED
    status         VARCHAR(10) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE')),
    CHECK (end_date >= start_date)
);

CREATE TABLE train_runs (
    train_run_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    train_id     BIGINT NOT NULL REFERENCES trains,
    journey_date DATE NOT NULL,            -- date the train leaves its origin
    status       VARCHAR(10) NOT NULL DEFAULT 'SCHEDULED' CHECK (status IN ('SCHEDULED', 'CANCELLED', 'COMPLETED')),
    UNIQUE (train_id, journey_date)
);

CREATE TABLE fare_rules (
    coach_type         VARCHAR(4) PRIMARY KEY,
    rate_per_km        NUMERIC(8, 2) NOT NULL,
    minimum_fare       NUMERIC(8, 2) NOT NULL DEFAULT 0,
    reservation_charge NUMERIC(8, 2) NOT NULL,
    other_charge       NUMERIC(8, 2) NOT NULL
);

CREATE TABLE cancellation_rules (
    min_hours_before INT PRIMARY KEY,      -- applies when at least this many hours remain
    charge_percent   NUMERIC(5, 2) NOT NULL CHECK (charge_percent BETWEEN 0 AND 100)
);

-- ===================== Reservations =====================
CREATE TABLE bookings (
    booking_id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    pnr                    VARCHAR(20) NOT NULL UNIQUE,
    user_id                BIGINT NOT NULL REFERENCES users,
    train_run_id           BIGINT NOT NULL REFERENCES train_runs,
    source_station_id      BIGINT NOT NULL REFERENCES stations,
    destination_station_id BIGINT NOT NULL REFERENCES stations,
    travel_class           VARCHAR(4) NOT NULL,
    from_sequence          INT NOT NULL,
    to_sequence            INT NOT NULL,
    departure_at           TIMESTAMPTZ NOT NULL,
    total_fare             NUMERIC(10, 2) NOT NULL,
    booking_status         VARCHAR(10) NOT NULL DEFAULT 'PENDING'
                           CHECK (booking_status IN ('PENDING', 'CONFIRMED', 'CANCELLED', 'FAILED')),
    hold_expires_at        TIMESTAMPTZ NOT NULL,
    idempotency_key        VARCHAR(80) NOT NULL,
    booked_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, idempotency_key),
    CHECK (to_sequence > from_sequence)
);
CREATE INDEX idx_bookings_pending ON bookings (hold_expires_at) WHERE booking_status = 'PENDING';

CREATE TABLE booking_passengers (
    passenger_id     BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    booking_id       BIGINT NOT NULL REFERENCES bookings,
    passenger_name   VARCHAR(100) NOT NULL,
    age              INT NOT NULL CHECK (age BETWEEN 1 AND 120),
    gender           VARCHAR(15) NOT NULL,
    seat_id          BIGINT NOT NULL REFERENCES seats,
    berth_type       VARCHAR(30),
    passenger_status VARCHAR(20) NOT NULL
);

-- The primary key is the final guard against double booking.
CREATE TABLE seat_segment_inventory (
    train_run_id     BIGINT NOT NULL REFERENCES train_runs,
    seat_id          BIGINT NOT NULL REFERENCES seats,
    segment_sequence INT NOT NULL,
    booking_id       BIGINT NOT NULL REFERENCES bookings,
    PRIMARY KEY (train_run_id, seat_id, segment_sequence)
);
CREATE INDEX idx_inventory_booking ON seat_segment_inventory (booking_id);

CREATE TABLE payments (
    payment_id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    booking_id            BIGINT NOT NULL UNIQUE REFERENCES bookings,
    transaction_reference VARCHAR(100) NOT NULL UNIQUE,
    amount                NUMERIC(10, 2) NOT NULL,
    payment_method        VARCHAR(30),
    payment_status        VARCHAR(12) NOT NULL DEFAULT 'INITIATED'
                          CHECK (payment_status IN ('INITIATED', 'PROCESSING', 'SUCCESS', 'FAILED', 'REFUNDED')),
    payment_date          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE cancellations (
    cancellation_id     BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    booking_id          BIGINT NOT NULL UNIQUE REFERENCES bookings,
    cancellation_reason VARCHAR(255),
    cancellation_charge NUMERIC(10, 2) NOT NULL,
    cancelled_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE refunds (
    refund_id     BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    payment_id    BIGINT NOT NULL UNIQUE REFERENCES payments,
    refund_amount NUMERIC(10, 2) NOT NULL,
    refund_status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    refunded_at   TIMESTAMPTZ
);
