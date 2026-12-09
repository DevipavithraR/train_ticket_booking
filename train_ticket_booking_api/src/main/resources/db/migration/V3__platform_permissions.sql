-- Indexes for the hot search path (station -> trains serving it)
CREATE INDEX idx_stops_station_train ON train_stops (station_id, train_id);
CREATE INDEX idx_trips_train_date ON train_runs (train_id, journey_date);
CREATE INDEX idx_schedules_train ON train_schedules (train_id, status);

-- Account protection and preferences
ALTER TABLE users
    ADD COLUMN email_notifications BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN failed_logins INT NOT NULL DEFAULT 0,
    ADD COLUMN locked_until TIMESTAMPTZ;

CREATE TABLE password_reset_tokens (
    token_hash CHAR(64) PRIMARY KEY,          -- SHA-256 of the emailed token; the token itself is never stored
    user_id    BIGINT NOT NULL REFERENCES users,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at    TIMESTAMPTZ
);

-- New permissions
INSERT INTO permissions (permission_code, permission_name, module_name) VALUES
('PROFILE_MANAGE', 'Manage Own Profile and Saved Passengers', 'USER'),
('NOTIFICATION_READ', 'Read Own Notifications', 'USER'),
('RUN_MANAGE', 'Manage Train Runs (delays, cancellation)', 'TRAIN'),
('OUTBOX_MANAGE', 'Inspect and Replay Failed Events', 'RBAC');

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.role_id, p.permission_id
FROM (VALUES
    ('SUPER_ADMIN', ARRAY['PROFILE_MANAGE','NOTIFICATION_READ','RUN_MANAGE','OUTBOX_MANAGE']),
    ('ADMIN', ARRAY['PROFILE_MANAGE','NOTIFICATION_READ','RUN_MANAGE','OUTBOX_MANAGE']),
    ('STATION_MANAGER', ARRAY['PROFILE_MANAGE','NOTIFICATION_READ']),
    ('BOOKING_AGENT', ARRAY['PROFILE_MANAGE','NOTIFICATION_READ']),
    ('CUSTOMER', ARRAY['PROFILE_MANAGE','NOTIFICATION_READ']),
    ('SUPPORT_AGENT', ARRAY['PROFILE_MANAGE','NOTIFICATION_READ']),
    ('FINANCE_MANAGER', ARRAY['PROFILE_MANAGE','NOTIFICATION_READ'])
) AS m(role_code, codes)
JOIN roles r ON r.role_code = m.role_code
JOIN permissions p ON p.permission_code = ANY (m.codes);
