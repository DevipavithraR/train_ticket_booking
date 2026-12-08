INSERT INTO roles (role_code, role_name, description, is_default) VALUES
('SUPER_ADMIN', 'Super Administrator', 'Full system control', FALSE),
('ADMIN', 'Administrator', 'Railway administration', FALSE),
('STATION_MANAGER', 'Station Manager', 'Assigned station management', FALSE),
('BOOKING_AGENT', 'Booking Agent', 'Booking operations', FALSE),
('CUSTOMER', 'Customer', 'Customer reservation operations', TRUE),
('SUPPORT_AGENT', 'Support Agent', 'Customer support operations', FALSE),
('FINANCE_MANAGER', 'Finance Manager', 'Payments and refunds', FALSE);

INSERT INTO permissions (permission_code, permission_name, module_name) VALUES
('USER_CREATE', 'Create User', 'USER'),
('USER_READ', 'View Users', 'USER'),
('USER_UPDATE', 'Update User', 'USER'),
('USER_ROLE_READ', 'View User Roles', 'USER'),
('USER_ROLE_ASSIGN', 'Assign User Roles', 'USER'),
('ROLE_CREATE', 'Create Role', 'RBAC'),
('ROLE_READ', 'View Roles', 'RBAC'),
('ROLE_UPDATE', 'Update Role', 'RBAC'),
('ROLE_DELETE', 'Delete Role', 'RBAC'),
('PERMISSION_CREATE', 'Create Permission', 'RBAC'),
('PERMISSION_READ', 'View Permissions', 'RBAC'),
('PERMISSION_UPDATE', 'Update Permission', 'RBAC'),
('PERMISSION_DELETE', 'Delete Permission', 'RBAC'),
('PERMISSION_ASSIGN', 'Assign Permissions', 'RBAC'),
('ENDPOINT_READ', 'View API Rules', 'RBAC'),
('ENDPOINT_MANAGE', 'Manage API Rules', 'RBAC'),
('AUDIT_READ', 'View Audit Log', 'RBAC'),
('TRAIN_CREATE', 'Create Train', 'TRAIN'),
('TRAIN_READ', 'View Trains', 'TRAIN'),
('TRAIN_UPDATE', 'Update Train', 'TRAIN'),
('TRAIN_DELETE', 'Delete Train', 'TRAIN'),
('SCHEDULE_MANAGE', 'Manage Schedules', 'SCHEDULE'),
('FARE_MANAGE', 'Manage Fares', 'TRAIN'),
('STATION_CREATE', 'Create Station', 'STATION'),
('STATION_READ', 'View Stations', 'STATION'),
('STATION_UPDATE', 'Update Station', 'STATION'),
('STATION_ACCESS_ALL', 'Manage Every Station', 'STATION'),
('BOOKING_CREATE', 'Create Booking', 'BOOKING'),
('BOOKING_READ', 'View Bookings', 'BOOKING'),
('BOOKING_CANCEL', 'Cancel Booking', 'BOOKING'),
('BOOKING_ACCESS_ALL', 'Access Every Booking', 'BOOKING'),
('BOOKING_ACCESS_STATION', 'Access Bookings of Assigned Stations', 'BOOKING'),
('PAYMENT_READ', 'View Payments', 'PAYMENT'),
('REFUND_PROCESS', 'Process Refund', 'REFUND'),
('REPORT_READ', 'View Reports', 'REPORT');

-- SUPER_ADMIN gets every permission
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.role_id, p.permission_id FROM roles r CROSS JOIN permissions p WHERE r.role_code = 'SUPER_ADMIN';

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.role_id, p.permission_id
FROM (VALUES
    ('ADMIN', ARRAY['USER_CREATE','USER_READ','USER_UPDATE','USER_ROLE_READ','USER_ROLE_ASSIGN',
                    'ROLE_CREATE','ROLE_READ','ROLE_UPDATE','PERMISSION_READ','PERMISSION_ASSIGN',
                    'ENDPOINT_READ','AUDIT_READ',
                    'TRAIN_CREATE','TRAIN_READ','TRAIN_UPDATE','TRAIN_DELETE','SCHEDULE_MANAGE','FARE_MANAGE',
                    'STATION_CREATE','STATION_READ','STATION_UPDATE','STATION_ACCESS_ALL',
                    'BOOKING_CREATE','BOOKING_READ','BOOKING_CANCEL','BOOKING_ACCESS_ALL','BOOKING_ACCESS_STATION',
                    'PAYMENT_READ','REFUND_PROCESS','REPORT_READ']),
    ('STATION_MANAGER', ARRAY['TRAIN_READ','STATION_READ','STATION_UPDATE','SCHEDULE_MANAGE',
                    'BOOKING_CREATE','BOOKING_READ','BOOKING_CANCEL','BOOKING_ACCESS_STATION']),
    ('BOOKING_AGENT', ARRAY['TRAIN_READ','STATION_READ',
                    'BOOKING_CREATE','BOOKING_READ','BOOKING_CANCEL','BOOKING_ACCESS_STATION']),
    ('CUSTOMER', ARRAY['TRAIN_READ','STATION_READ','BOOKING_CREATE','BOOKING_READ','BOOKING_CANCEL']),
    ('SUPPORT_AGENT', ARRAY['TRAIN_READ','STATION_READ',
                    'BOOKING_CREATE','BOOKING_READ','BOOKING_CANCEL','BOOKING_ACCESS_STATION']),
    ('FINANCE_MANAGER', ARRAY['TRAIN_READ','STATION_READ','PAYMENT_READ','REFUND_PROCESS','REPORT_READ'])
) AS m(role_code, codes)
JOIN roles r ON r.role_code = m.role_code
JOIN permissions p ON p.permission_code = ANY (m.codes);

-- API rules. permission_codes NULL = public. Several codes = any one is enough.
CREATE TEMPORARY TABLE seed_api (name TEXT, method TEXT, pattern TEXT, codes TEXT) ON COMMIT DROP;
INSERT INTO seed_api VALUES
('Register', 'POST', '/api/auth/register', NULL),
('Login', 'POST', '/api/auth/login', NULL),
('Logout', 'POST', '/api/auth/logout', NULL),
('Current user', 'GET', '/api/auth/me', NULL),
('List stations', 'GET', '/api/stations', 'STATION_READ'),
('Create station', 'POST', '/api/stations', 'STATION_CREATE'),
('Update station', 'PUT', '/api/stations/{id}', 'STATION_UPDATE'),
('List trains', 'GET', '/api/trains', 'TRAIN_READ'),
('Search trains', 'GET', '/api/trains/search', 'TRAIN_READ'),
('Train details', 'GET', '/api/trains/{id}', 'TRAIN_READ'),
('Create train', 'POST', '/api/trains', 'TRAIN_CREATE'),
('Update train', 'PUT', '/api/trains/{id}', 'TRAIN_UPDATE'),
('Deactivate train', 'DELETE', '/api/trains/{id}', 'TRAIN_DELETE'),
('List schedules', 'GET', '/api/trains/{id}/schedules', 'TRAIN_READ'),
('Publish schedule', 'POST', '/api/trains/{id}/schedules', 'SCHEDULE_MANAGE'),
('Withdraw schedule', 'DELETE', '/api/schedules/{id}', 'SCHEDULE_MANAGE'),
('List fares', 'GET', '/api/fares', 'TRAIN_READ'),
('Update fare', 'PUT', '/api/fares/{coachType}', 'FARE_MANAGE'),
('Create booking', 'POST', '/api/bookings', 'BOOKING_CREATE'),
('My bookings', 'GET', '/api/bookings/my', 'BOOKING_READ'),
('Managed bookings', 'GET', '/api/bookings', 'BOOKING_ACCESS_ALL,BOOKING_ACCESS_STATION'),
('Booking details', 'GET', '/api/bookings/{id}', 'BOOKING_READ'),
('Pay booking', 'POST', '/api/bookings/{id}/pay', 'BOOKING_CREATE'),
('Cancel booking', 'POST', '/api/bookings/{id}/cancel', 'BOOKING_CANCEL'),
('List refunds', 'GET', '/api/refunds', 'PAYMENT_READ'),
('Process refund', 'POST', '/api/refunds/{id}/process', 'REFUND_PROCESS'),
('Summary report', 'GET', '/api/reports/summary', 'REPORT_READ'),
('List users', 'GET', '/api/users', 'USER_READ'),
('Create user', 'POST', '/api/users', 'USER_CREATE'),
('Change user status', 'PUT', '/api/users/{id}/status', 'USER_UPDATE'),
('User roles', 'GET', '/api/users/{id}/roles', 'USER_ROLE_READ'),
('Assign user role', 'POST', '/api/users/{id}/roles', 'USER_ROLE_ASSIGN'),
('Remove user role', 'DELETE', '/api/users/{id}/roles/{roleId}', 'USER_ROLE_ASSIGN'),
('User stations', 'GET', '/api/users/{id}/stations', 'USER_READ'),
('Assign user stations', 'PUT', '/api/users/{id}/stations', 'USER_UPDATE'),
('List roles', 'GET', '/api/roles', 'ROLE_READ'),
('Role details', 'GET', '/api/roles/{id}', 'ROLE_READ'),
('Create role', 'POST', '/api/roles', 'ROLE_CREATE'),
('Update role', 'PUT', '/api/roles/{id}', 'ROLE_UPDATE'),
('Deactivate role', 'DELETE', '/api/roles/{id}', 'ROLE_DELETE'),
('Role permissions', 'GET', '/api/roles/{id}/permissions', 'ROLE_READ'),
('Grant permissions', 'POST', '/api/roles/{id}/permissions', 'PERMISSION_ASSIGN'),
('Revoke permission', 'DELETE', '/api/roles/{id}/permissions/{permissionId}', 'PERMISSION_ASSIGN'),
('List permissions', 'GET', '/api/permissions', 'PERMISSION_READ'),
('Create permission', 'POST', '/api/permissions', 'PERMISSION_CREATE'),
('Update permission', 'PUT', '/api/permissions/{id}', 'PERMISSION_UPDATE'),
('Deactivate permission', 'DELETE', '/api/permissions/{id}', 'PERMISSION_DELETE'),
('List API rules', 'GET', '/api/endpoints', 'ENDPOINT_READ'),
('Update API rule', 'PUT', '/api/endpoints/{id}', 'ENDPOINT_MANAGE'),
('Audit log', 'GET', '/api/audit', 'AUDIT_READ');

INSERT INTO api_endpoints (endpoint_name, http_method, url_pattern, is_public)
SELECT name, method, pattern, codes IS NULL FROM seed_api;

INSERT INTO api_permissions (endpoint_id, permission_id)
SELECT e.endpoint_id, p.permission_id
FROM seed_api s
JOIN api_endpoints e ON e.http_method = s.method AND e.url_pattern = s.pattern
JOIN permissions p ON p.permission_code = ANY (string_to_array(s.codes, ','));

-- Sample fare and cancellation rules (editable data, not code)
INSERT INTO fare_rules (coach_type, rate_per_km, minimum_fare, reservation_charge, other_charge) VALUES
('SL', 0.50, 100, 20, 5),
('3A', 1.30, 300, 40, 15),
('2A', 1.90, 450, 50, 20),
('1A', 3.20, 800, 60, 30),
('CC', 1.10, 200, 40, 10);

INSERT INTO cancellation_rules (min_hours_before, charge_percent) VALUES
(48, 10), (12, 25), (0, 50);
