package com.trainbooking.train;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.Optional;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class TrainRepository {

    public record Train(long trainId, String trainNumber, String trainName, String trainType, String status) {
    }

    public record Stop(long stationId, String stationName, int stopSequence, LocalTime arrivalTime,
                       LocalTime departureTime, int dayOffset, BigDecimal distanceKm) {
    }

    public record Coach(String coachNumber, String coachType, int totalSeats) {
    }

    public record Schedule(long scheduleId, long trainId, LocalDate startDate, LocalDate endDate,
                           String operatingDays, String status) {
    }

    private static final String SELECT_TRAIN =
            "SELECT train_id, train_number, train_name, train_type, status FROM trains ";
    private static final String SELECT_SCHEDULE =
            "SELECT schedule_id, train_id, start_date, end_date, operating_days, status FROM train_schedules ";

    private final JdbcClient jdbc;

    public TrainRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public List<Train> findAll() {
        return jdbc.sql(SELECT_TRAIN + "ORDER BY train_number").query(Train.class).list();
    }

    public Optional<Train> find(long trainId) {
        return jdbc.sql(SELECT_TRAIN + "WHERE train_id = ?").param(trainId).query(Train.class).optional();
    }

    public List<Stop> stops(long trainId) {
        return jdbc.sql("""
                SELECT ts.station_id, s.station_name, ts.stop_sequence, ts.arrival_time, ts.departure_time,
                       ts.day_offset, ts.distance_km
                FROM train_stops ts JOIN stations s ON s.station_id = ts.station_id
                WHERE ts.train_id = ?
                ORDER BY ts.stop_sequence
                """).param(trainId).query(Stop.class).list();
    }

    public List<Coach> coaches(long trainId) {
        return jdbc.sql("SELECT coach_number, coach_type, total_seats FROM coaches WHERE train_id = ? ORDER BY coach_id")
                .param(trainId).query(Coach.class).list();
    }

    public long insert(String number, String name, String type, String status) {
        return jdbc.sql("""
                INSERT INTO trains (train_number, train_name, train_type, status)
                VALUES (?, ?, ?, ?) RETURNING train_id
                """).params(number, name, type, status).query(Long.class).single();
    }

    public void update(long trainId, String number, String name, String type, String status) {
        jdbc.sql("UPDATE trains SET train_number = ?, train_name = ?, train_type = ?, status = ? WHERE train_id = ?")
                .params(number, name, type, status, trainId).update();
    }

    public void deactivate(long trainId) {
        jdbc.sql("UPDATE trains SET status = 'INACTIVE' WHERE train_id = ?").param(trainId).update();
    }

    public void insertStop(long trainId, long stationId, int sequence, LocalTime arrival, LocalTime departure,
                           int dayOffset, BigDecimal distanceKm) {
        jdbc.sql("""
                INSERT INTO train_stops (train_id, station_id, stop_sequence, arrival_time, departure_time, day_offset, distance_km)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """).params(trainId, stationId, sequence, arrival, departure, dayOffset, distanceKm).update();
    }

    public long insertCoach(long trainId, String number, String type, int totalSeats) {
        return jdbc.sql("""
                INSERT INTO coaches (train_id, coach_number, coach_type, total_seats)
                VALUES (?, ?, ?, ?) RETURNING coach_id
                """).params(trainId, number, type, totalSeats).query(Long.class).single();
    }

    public void insertSeat(long coachId, int seatNumber, String berthType) {
        jdbc.sql("INSERT INTO seats (coach_id, seat_number, berth_type) VALUES (?, ?, ?)")
                .params(coachId, seatNumber, berthType).update();
    }

    public void deleteRouteAndCoaches(long trainId) {
        jdbc.sql("DELETE FROM train_stops WHERE train_id = ?").param(trainId).update();
        jdbc.sql("DELETE FROM coaches WHERE train_id = ?").param(trainId).update(); // seats cascade
    }

    public boolean hasBookings(long trainId) {
        return jdbc.sql("""
                SELECT EXISTS (SELECT 1 FROM bookings b JOIN train_runs r ON r.train_run_id = b.train_run_id
                               WHERE r.train_id = ?)
                """).param(trainId).query(Boolean.class).single();
    }

    public List<Schedule> schedules(long trainId) {
        return jdbc.sql(SELECT_SCHEDULE + "WHERE train_id = ? ORDER BY start_date").param(trainId)
                .query(Schedule.class).list();
    }

    public Optional<Schedule> schedule(long scheduleId) {
        return jdbc.sql(SELECT_SCHEDULE + "WHERE schedule_id = ?").param(scheduleId).query(Schedule.class).optional();
    }

    public long insertSchedule(long trainId, LocalDate start, LocalDate end, String days) {
        return jdbc.sql("""
                INSERT INTO train_schedules (train_id, start_date, end_date, operating_days)
                VALUES (?, ?, ?, ?) RETURNING schedule_id
                """).params(trainId, start, end, days).query(Long.class).single();
    }

    public void deactivateSchedule(long scheduleId) {
        jdbc.sql("UPDATE train_schedules SET status = 'INACTIVE' WHERE schedule_id = ?").param(scheduleId).update();
    }

    /** True when the train's first stop is one of the user's assigned stations. */
    public boolean originAssignedTo(long trainId, long userId) {
        return jdbc.sql("""
                SELECT EXISTS (SELECT 1 FROM train_stops ts
                               JOIN user_station_assignments a ON a.station_id = ts.station_id
                               WHERE ts.train_id = ? AND ts.stop_sequence = 1 AND a.user_id = ?)
                """).params(trainId, userId).query(Boolean.class).single();
    }
}
