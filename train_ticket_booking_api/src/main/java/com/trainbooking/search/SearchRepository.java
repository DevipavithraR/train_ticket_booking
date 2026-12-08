package com.trainbooking.search;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class SearchRepository {

    /** One train that serves source then destination on the requested boarding date. */
    public record Journey(long trainId, String trainNumber, String trainName, int fromSequence, int toSequence,
                          LocalTime departureTime, LocalTime arrivalTime, int departureDayOffset,
                          int arrivalDayOffset, BigDecimal distanceKm, LocalDate runDate) {
    }

    public record ClassSeats(String coachType, int availableSeats) {
    }

    public record FareRule(String coachType, BigDecimal ratePerKm, BigDecimal minimumFare,
                           BigDecimal reservationCharge, BigDecimal otherCharge) {
    }

    private final JdbcClient jdbc;

    public SearchRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * The journey date is the date at the boarding station, so the run date is that date minus
     * the days the train has already travelled.
     */
    public List<Journey> journeys(long sourceId, long destinationId, LocalDate date, Long trainId) {
        return jdbc.sql("""
                SELECT t.train_id, t.train_number, t.train_name,
                       src.stop_sequence AS from_sequence, dst.stop_sequence AS to_sequence,
                       src.departure_time, dst.arrival_time,
                       src.day_offset AS departure_day_offset, dst.day_offset AS arrival_day_offset,
                       dst.distance_km - src.distance_km AS distance_km,
                       CAST(:date AS date) - src.day_offset AS run_date
                FROM trains t
                JOIN train_stops src ON src.train_id = t.train_id AND src.station_id = :source
                JOIN train_stops dst ON dst.train_id = t.train_id AND dst.station_id = :destination
                JOIN stations ss ON ss.station_id = src.station_id AND ss.active
                JOIN stations ds ON ds.station_id = dst.station_id AND ds.active
                WHERE t.status = 'ACTIVE'
                  AND src.stop_sequence < dst.stop_sequence
                  AND (CAST(:train AS bigint) IS NULL OR t.train_id = :train)
                  AND EXISTS (
                      SELECT 1 FROM train_schedules sch
                      WHERE sch.train_id = t.train_id AND sch.status = 'ACTIVE'
                        AND CAST(:date AS date) - src.day_offset BETWEEN sch.start_date AND sch.end_date
                        AND position(upper(to_char(CAST(:date AS date) - src.day_offset, 'Dy')) IN sch.operating_days) > 0)
                  AND NOT EXISTS (
                      SELECT 1 FROM train_runs r
                      WHERE r.train_id = t.train_id AND r.journey_date = CAST(:date AS date) - src.day_offset
                        AND r.status <> 'SCHEDULED')
                ORDER BY src.departure_time
                """)
                .param("source", sourceId)
                .param("destination", destinationId)
                .param("date", date)
                .param("train", trainId)
                .query(Journey.class)
                .list();
    }

    /** A seat is free only if no segment of the requested journey is taken (expired holds ignored). */
    public List<ClassSeats> availability(long trainId, LocalDate runDate, int fromSequence, int toSequence) {
        return jdbc.sql("""
                SELECT c.coach_type, count(*) FILTER (WHERE NOT EXISTS (
                           SELECT 1
                           FROM seat_segment_inventory inv
                           JOIN train_runs r ON r.train_run_id = inv.train_run_id
                           JOIN bookings b ON b.booking_id = inv.booking_id
                           WHERE r.train_id = c.train_id AND r.journey_date = :runDate
                             AND inv.seat_id = s.seat_id
                             AND inv.segment_sequence >= :from AND inv.segment_sequence < :to
                             AND NOT (b.booking_status = 'PENDING' AND b.hold_expires_at < now())
                       )) AS available_seats
                FROM coaches c JOIN seats s ON s.coach_id = c.coach_id
                WHERE c.train_id = :train
                GROUP BY c.coach_type
                ORDER BY c.coach_type
                """)
                .param("train", trainId)
                .param("runDate", runDate)
                .param("from", fromSequence)
                .param("to", toSequence)
                .query(ClassSeats.class)
                .list();
    }

    public List<FareRule> fareRules() {
        return jdbc.sql("SELECT coach_type, rate_per_km, minimum_fare, reservation_charge, other_charge FROM fare_rules ORDER BY coach_type")
                .query(FareRule.class).list();
    }

    public int updateFare(FareRule rule) {
        return jdbc.sql("""
                UPDATE fare_rules SET rate_per_km = ?, minimum_fare = ?, reservation_charge = ?, other_charge = ?
                WHERE coach_type = ?
                """).params(rule.ratePerKm(), rule.minimumFare(), rule.reservationCharge(), rule.otherCharge(),
                rule.coachType()).update();
    }
}
