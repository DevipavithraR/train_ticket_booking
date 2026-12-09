-- Payment is now started through /api/payments/initiate
DELETE FROM api_permissions WHERE endpoint_id IN
    (SELECT endpoint_id FROM api_endpoints WHERE http_method = 'POST' AND url_pattern = '/api/bookings/{id}/pay');
DELETE FROM api_endpoints WHERE http_method = 'POST' AND url_pattern = '/api/bookings/{id}/pay';

CREATE TEMPORARY TABLE seed_api (name TEXT, method TEXT, pattern TEXT, codes TEXT) ON COMMIT DROP;
INSERT INTO seed_api VALUES
('Forgot password', 'POST', '/api/auth/forgot-password', NULL),
('Reset password', 'POST', '/api/auth/reset-password', NULL),
('Search stations', 'GET', '/api/stations/search', 'STATION_READ'),
('Plan journey', 'GET', '/api/journeys/plan', 'TRAIN_READ'),
('Seat map', 'GET', '/api/trains/{id}/seats', 'TRAIN_READ'),
('Train runs', 'GET', '/api/trains/{id}/runs', 'TRAIN_READ'),
('Fare quote', 'POST', '/api/fares/quote', 'TRAIN_READ'),
('Booking tracking', 'GET', '/api/bookings/{id}/tracking', 'BOOKING_READ'),
('Initiate payment', 'POST', '/api/payments/initiate', 'BOOKING_CREATE'),
('Payment webhook', 'POST', '/api/payments/webhook', NULL),
('Own profile', 'GET', '/api/profile', 'PROFILE_MANAGE'),
('Update profile', 'PUT', '/api/profile', 'PROFILE_MANAGE'),
('Saved passengers', 'GET', '/api/profile/passengers', 'PROFILE_MANAGE'),
('Add saved passenger', 'POST', '/api/profile/passengers', 'PROFILE_MANAGE'),
('Remove saved passenger', 'DELETE', '/api/profile/passengers/{id}', 'PROFILE_MANAGE'),
('Notifications', 'GET', '/api/notifications', 'NOTIFICATION_READ'),
('Mark notification read', 'POST', '/api/notifications/{id}/read', 'NOTIFICATION_READ'),
('Mark all notifications read', 'POST', '/api/notifications/read-all', 'NOTIFICATION_READ'),
('Cancel train run', 'POST', '/api/runs/cancel', 'RUN_MANAGE'),
('Delay train run', 'POST', '/api/runs/delay', 'RUN_MANAGE'),
('Dashboard report', 'GET', '/api/reports/dashboard', 'REPORT_READ'),
('Export report', 'GET', '/api/reports/export', 'REPORT_READ'),
('Failed events', 'GET', '/api/outbox', 'OUTBOX_MANAGE'),
('Replay event', 'POST', '/api/outbox/{id}/replay', 'OUTBOX_MANAGE');

INSERT INTO api_endpoints (endpoint_name, http_method, url_pattern, is_public)
SELECT name, method, pattern, codes IS NULL FROM seed_api;

INSERT INTO api_permissions (endpoint_id, permission_id)
SELECT e.endpoint_id, p.permission_id
FROM seed_api s
JOIN api_endpoints e ON e.http_method = s.method AND e.url_pattern = s.pattern
JOIN permissions p ON p.permission_code = ANY (string_to_array(s.codes, ','));
