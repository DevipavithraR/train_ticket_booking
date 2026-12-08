package com.trainbooking.train;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.trainbooking.common.ApiResponse;
import com.trainbooking.security.CurrentUser;

@RestController
public class TrainController {

    record StopRequest(@NotNull Long stationId, LocalTime arrivalTime, LocalTime departureTime,
                       @Min(0) @Max(10) int dayOffset, @NotNull @PositiveOrZero BigDecimal distanceKm) {
    }

    record CoachRequest(@NotBlank @Size(max = 10) String coachNumber,
                        @NotNull @Pattern(regexp = "SL|3A|2A|1A|CC") String coachType,
                        @Min(1) @Max(120) int totalSeats) {
    }

    record TrainRequest(@NotBlank @Size(max = 10) String trainNumber, @NotBlank @Size(max = 100) String trainName,
                        @Size(max = 50) String trainType,
                        @NotNull @Pattern(regexp = "ACTIVE|INACTIVE") String status,
                        @NotNull @Size(min = 2, message = "needs at least two stations") List<@Valid StopRequest> stops,
                        @NotEmpty List<@Valid CoachRequest> coaches) {
    }

    record ScheduleRequest(@NotNull LocalDate startDate, @NotNull LocalDate endDate,
                           @NotEmpty List<String> operatingDays) {
    }

    private final TrainService service;
    private final TrainRepository trains;

    public TrainController(TrainService service, TrainRepository trains) {
        this.service = service;
        this.trains = trains;
    }

    @GetMapping("/api/trains")
    ApiResponse<List<TrainRepository.Train>> list() {
        return ApiResponse.ok(trains.findAll());
    }

    @GetMapping("/api/trains/{id}")
    ApiResponse<TrainService.TrainDetail> detail(@PathVariable long id) {
        return ApiResponse.ok(service.detail(id));
    }

    @PostMapping("/api/trains")
    @ResponseStatus(HttpStatus.CREATED)
    ApiResponse<Long> create(@Valid @RequestBody TrainRequest request) {
        return ApiResponse.ok("Train created", service.create(request));
    }

    @PutMapping("/api/trains/{id}")
    ApiResponse<Void> update(@PathVariable long id, @Valid @RequestBody TrainRequest request) {
        service.update(id, request);
        return ApiResponse.ok("Train updated", null);
    }

    @DeleteMapping("/api/trains/{id}")
    ApiResponse<Void> deactivate(@PathVariable long id) {
        service.detail(id);
        trains.deactivate(id);
        return ApiResponse.ok("Train deactivated", null);
    }

    @GetMapping("/api/trains/{id}/schedules")
    ApiResponse<List<TrainRepository.Schedule>> schedules(@PathVariable long id) {
        return ApiResponse.ok(trains.schedules(id));
    }

    @PostMapping("/api/trains/{id}/schedules")
    @ResponseStatus(HttpStatus.CREATED)
    ApiResponse<Long> publish(CurrentUser caller, @PathVariable long id, @Valid @RequestBody ScheduleRequest request) {
        return ApiResponse.ok("Schedule published", service.publishSchedule(caller, id, request.startDate(),
                request.endDate(), request.operatingDays()));
    }

    @DeleteMapping("/api/schedules/{id}")
    ApiResponse<Void> withdraw(CurrentUser caller, @PathVariable long id) {
        service.withdrawSchedule(caller, id);
        return ApiResponse.ok("Schedule withdrawn", null);
    }
}
