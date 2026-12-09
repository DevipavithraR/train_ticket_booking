-- Illustrative values only, not a real railway timetable.
INSERT INTO stations (station_code, station_name, city, state) VALUES
('MS', 'Chennai Egmore', 'Chennai', 'Tamil Nadu'),
('TBM', 'Tambaram', 'Chennai', 'Tamil Nadu'),
('VM', 'Villupuram', 'Villupuram', 'Tamil Nadu'),
('TPJ', 'Tiruchirappalli', 'Tiruchirappalli', 'Tamil Nadu'),
('MDU', 'Madurai', 'Madurai', 'Tamil Nadu'),
('TEN', 'Tirunelveli', 'Tirunelveli', 'Tamil Nadu'),
('KRR', 'Karur Junction', 'Karur', 'Tamil Nadu'),
('CBE', 'Coimbatore Junction', 'Coimbatore', 'Tamil Nadu')
ON CONFLICT DO NOTHING;

INSERT INTO trains (train_number, train_name, train_type) VALUES
('12631', 'Nellai Express', 'Express'),
('12635', 'Vaigai Express', 'Superfast'),
('12677', 'Kovai Link', 'Intercity')
ON CONFLICT DO NOTHING;

INSERT INTO train_stops (train_id, station_id, stop_sequence, arrival_time, departure_time, day_offset, distance_km)
SELECT t.train_id, s.station_id, v.seq, v.arr::time, v.dep::time, v.day_offset, v.km
FROM (VALUES
    ('12631', 'MS', 1, NULL, '20:40', 0, 0),
    ('12631', 'TBM', 2, '21:03', '21:05', 0, 25),
    ('12631', 'VM', 3, '23:00', '23:05', 0, 158),
    ('12631', 'TPJ', 4, '01:25', '01:30', 1, 336),
    ('12631', 'MDU', 5, '04:10', '04:15', 1, 493),
    ('12631', 'TEN', 6, '06:15', NULL, 1, 650),
    ('12635', 'MS', 1, NULL, '13:50', 0, 0),
    ('12635', 'VM', 2, '15:45', '15:50', 0, 158),
    ('12635', 'TPJ', 3, '18:10', '18:15', 0, 336),
    ('12635', 'MDU', 4, '21:15', NULL, 0, 493),
    ('12677', 'TPJ', 1, NULL, '19:30', 0, 0),
    ('12677', 'KRR', 2, '21:00', '21:02', 0, 80),
    ('12677', 'CBE', 3, '23:10', NULL, 0, 220)
) AS v(train_number, code, seq, arr, dep, day_offset, km)
JOIN trains t ON t.train_number = v.train_number
JOIN stations s ON s.station_code = v.code
ON CONFLICT DO NOTHING;

INSERT INTO coaches (train_id, coach_number, coach_type, total_seats)
SELECT t.train_id, v.coach_number, v.coach_type, v.total_seats
FROM (VALUES
    ('12631', 'S1', 'SL', 72),
    ('12631', 'B1', '3A', 64),
    ('12631', 'A1', '2A', 46),
    ('12635', 'C1', 'CC', 73),
    ('12677', 'C1', 'CC', 78),
    ('12677', 'S1', 'SL', 72)
) AS v(train_number, coach_number, coach_type, total_seats)
JOIN trains t ON t.train_number = v.train_number
ON CONFLICT DO NOTHING;

INSERT INTO seats (coach_id, seat_number, berth_type)
SELECT c.coach_id, n,
       CASE
           WHEN c.coach_type IN ('SL', '3A')
               THEN (ARRAY['LOWER','MIDDLE','UPPER','LOWER','MIDDLE','UPPER','SIDE_LOWER','SIDE_UPPER'])[(n - 1) % 8 + 1]
           WHEN c.coach_type = '2A'
               THEN (ARRAY['LOWER','UPPER','LOWER','UPPER','SIDE_LOWER','SIDE_UPPER'])[(n - 1) % 6 + 1]
           WHEN c.coach_type = '1A' THEN (ARRAY['LOWER','UPPER'])[(n - 1) % 2 + 1]
           ELSE (ARRAY['WINDOW','MIDDLE','AISLE'])[(n - 1) % 3 + 1]
       END
FROM coaches c
CROSS JOIN LATERAL generate_series(1, c.total_seats) AS n
ON CONFLICT DO NOTHING;

INSERT INTO train_schedules (train_id, start_date, end_date, operating_days)
SELECT t.train_id, CURRENT_DATE, CURRENT_DATE + 365, 'MON,TUE,WED,THU,FRI,SAT,SUN'
FROM trains t
WHERE t.train_number IN ('12631', '12635', '12677')
  AND NOT EXISTS (SELECT 1 FROM train_schedules s WHERE s.train_id = t.train_id);
