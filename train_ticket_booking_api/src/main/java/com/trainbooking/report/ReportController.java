package com.trainbooking.report;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.Comparator;
import java.util.List;

import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import com.trainbooking.common.ApiResponse;
import com.trainbooking.dsa.Searching;

@RestController
public class ReportController {

    record DayPoint(LocalDate day, long bookings, BigDecimal revenue) {
    }

    record RoutePoint(String route, long passengers) {
    }

    record Funnel(long created, long confirmed, long cancelled, long expiredOrFailed, long waitlisted) {
    }

    record Dashboard(List<DayPoint> daily, List<RoutePoint> topRoutes, Funnel funnel, long openWaitlist,
                     long deadEvents) {
    }

    private final JdbcClient jdbc;

    public ReportController(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @GetMapping("/api/reports/dashboard")
    ApiResponse<Dashboard> dashboard() {
        List<DayPoint> daily = jdbc.sql("""
                SELECT d::date AS day,
                       count(b.booking_id) FILTER (WHERE b.booking_status IN ('CONFIRMED', 'PARTIALLY_CANCELLED')) AS bookings,
                       COALESCE(sum(b.total_fare) FILTER (WHERE b.booking_status IN ('CONFIRMED', 'PARTIALLY_CANCELLED')), 0) AS revenue
                FROM generate_series(CURRENT_DATE - 13, CURRENT_DATE, interval '1 day') d
                LEFT JOIN bookings b ON b.booked_at::date = d::date
                GROUP BY d ORDER BY d
                """).query(DayPoint.class).list();

        // Aggregate in SQL, then keep the K busiest routes with a bounded heap (O(n log k)).
        List<RoutePoint> routes = jdbc.sql("""
                SELECT s.station_code || ' - ' || d.station_code AS route, count(bp.passenger_id) AS passengers
                FROM bookings b
                JOIN stations s ON s.station_id = b.source_station_id
                JOIN stations d ON d.station_id = b.destination_station_id
                JOIN booking_passengers bp ON bp.booking_id = b.booking_id
                WHERE b.booking_status IN ('CONFIRMED', 'PARTIALLY_CANCELLED')
                GROUP BY 1
                """).query(RoutePoint.class).list();
        List<RoutePoint> top = Searching.topK(routes, 5, Comparator.comparingLong(RoutePoint::passengers).reversed());

        Funnel funnel = jdbc.sql("""
                SELECT count(*) AS created,
                       count(*) FILTER (WHERE booking_status IN ('CONFIRMED', 'PARTIALLY_CANCELLED')) AS confirmed,
                       count(*) FILTER (WHERE booking_status = 'CANCELLED') AS cancelled,
                       count(*) FILTER (WHERE booking_status IN ('EXPIRED', 'FAILED')) AS expired_or_failed,
                       count(*) FILTER (WHERE booking_status = 'WAITLISTED') AS waitlisted
                FROM bookings
                """).query(Funnel.class).single();
        long waiting = jdbc.sql("SELECT count(*) FROM waiting_list WHERE status = 'WAITING'").query(Long.class).single();
        long dead = jdbc.sql("SELECT count(*) FROM outbox_events WHERE status = 'DEAD'").query(Long.class).single();
        return ApiResponse.ok(new Dashboard(daily, top, funnel, waiting, dead));
    }

    @GetMapping("/api/reports/export")
    ResponseEntity<byte[]> export() {
        var rows = jdbc.sql("""
                SELECT b.pnr, b.booking_status, t.train_number, s.station_code AS source, d.station_code AS destination,
                       b.travel_class, b.quota, b.total_fare, b.booked_at
                FROM bookings b
                JOIN train_runs r ON r.train_run_id = b.train_run_id
                JOIN trains t ON t.train_id = r.train_id
                JOIN stations s ON s.station_id = b.source_station_id
                JOIN stations d ON d.station_id = b.destination_station_id
                ORDER BY b.booking_id DESC LIMIT 5000
                """).query((rs, i) -> String.join(",", csv(rs.getString(1)), csv(rs.getString(2)), csv(rs.getString(3)),
                csv(rs.getString(4)), csv(rs.getString(5)), csv(rs.getString(6)), csv(rs.getString(7)),
                csv(rs.getString(8)), csv(rs.getString(9)))).list();
        String body = "pnr,status,train,from,to,class,quota,fare,booked_at\n" + String.join("\n", rows) + "\n";
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"bookings.csv\"")
                .contentType(MediaType.parseMediaType("text/csv"))
                .body(body.getBytes(StandardCharsets.UTF_8));
    }

    /** Quotes every field and defuses spreadsheet formulas (CSV injection). */
    private static String csv(String value) {
        String v = value == null ? "" : value;
        if (!v.isEmpty() && "=+-@".indexOf(v.charAt(0)) >= 0) {
            v = "'" + v;
        }
        return "\"" + v.replace("\"", "\"\"") + "\"";
    }
}
