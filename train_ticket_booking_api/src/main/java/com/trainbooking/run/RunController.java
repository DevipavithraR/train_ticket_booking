package com.trainbooking.run;

import java.time.LocalDate;
import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import com.trainbooking.common.ApiResponse;
import com.trainbooking.security.CurrentUser;

@RestController
public class RunController {

    public record RunInfo(long trainRunId, LocalDate journeyDate, String status, int delayMinutes, String statusNote,
                          long passengers) {
    }

    record CancelRunRequest(@NotNull Long trainId, @NotNull LocalDate journeyDate, @Size(max = 255) String reason) {
    }

    record DelayRunRequest(@NotNull Long trainId, @NotNull LocalDate journeyDate, @Min(1) @Max(1440) int minutes,
                           @Size(max = 255) String note) {
    }

    private final RunService runs;
    private final JdbcClient jdbc;

    public RunController(RunService runs, JdbcClient jdbc) {
        this.runs = runs;
        this.jdbc = jdbc;
    }

    @GetMapping("/api/trains/{id}/runs")
    ApiResponse<List<RunInfo>> list(@PathVariable long id) {
        return ApiResponse.ok(jdbc.sql("""
                SELECT r.train_run_id, r.journey_date, r.status, r.delay_minutes, r.status_note,
                       (SELECT count(*) FROM booking_passengers bp JOIN bookings b ON b.booking_id = bp.booking_id
                         WHERE b.train_run_id = r.train_run_id AND bp.passenger_status IN ('CONFIRMED', 'HELD')) AS passengers
                FROM train_runs r WHERE r.train_id = ? AND r.journey_date >= CURRENT_DATE - 1
                ORDER BY r.journey_date LIMIT 60
                """).param(id).query(RunInfo.class).list());
    }

    @PostMapping("/api/runs/cancel")
    ApiResponse<Integer> cancel(CurrentUser caller, @Valid @RequestBody CancelRunRequest request) {
        int affected = runs.cancel(caller, request.trainId(), request.journeyDate(),
                request.reason() == null || request.reason().isBlank() ? "Cancelled by operations" : request.reason());
        return ApiResponse.ok("Run cancelled, " + affected + " booking(s) refunded", affected);
    }

    @PostMapping("/api/runs/delay")
    ApiResponse<Integer> delay(CurrentUser caller, @Valid @RequestBody DelayRunRequest request) {
        int affected = runs.delay(caller, request.trainId(), request.journeyDate(), request.minutes(), request.note());
        return ApiResponse.ok("Delay recorded, " + affected + " passenger(s) notified", affected);
    }
}
