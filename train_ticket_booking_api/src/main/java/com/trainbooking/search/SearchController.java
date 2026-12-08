package com.trainbooking.search;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.trainbooking.common.ApiException;
import com.trainbooking.common.ApiResponse;

@RestController
public class SearchController {

    record ClassOption(String coachType, int availableSeats, BigDecimal fare) {
    }

    record SearchResult(long trainId, String trainNumber, String trainName, LocalDateTime departure,
                        LocalDateTime arrival, BigDecimal distanceKm, List<ClassOption> classes) {
    }

    record FareRequest(@NotNull @PositiveOrZero BigDecimal ratePerKm, @NotNull @PositiveOrZero BigDecimal minimumFare,
                       @NotNull @PositiveOrZero BigDecimal reservationCharge,
                       @NotNull @PositiveOrZero BigDecimal otherCharge) {
    }

    private final SearchRepository search;
    private final Clock clock;

    public SearchController(SearchRepository search, Clock clock) {
        this.search = search;
        this.clock = clock;
    }

    @GetMapping("/api/trains/search")
    ApiResponse<List<SearchResult>> search(@RequestParam long source, @RequestParam long destination,
                                           @RequestParam LocalDate date) {
        if (source == destination) {
            throw ApiException.badRequest("Source and destination must differ");
        }
        if (date.isBefore(LocalDate.now(clock))) {
            throw ApiException.badRequest("Journey date is in the past");
        }
        Map<String, SearchRepository.FareRule> fares = search.fareRules().stream()
                .collect(Collectors.toMap(SearchRepository.FareRule::coachType, Function.identity()));
        var now = LocalDateTime.now(clock);

        return ApiResponse.ok(search.journeys(source, destination, date, null).stream()
                .filter(j -> date.atTime(j.departureTime()).isAfter(now))
                .map(j -> new SearchResult(j.trainId(), j.trainNumber(), j.trainName(),
                        date.atTime(j.departureTime()),
                        j.runDate().plusDays(j.arrivalDayOffset()).atTime(j.arrivalTime()),
                        j.distanceKm(),
                        search.availability(j.trainId(), j.runDate(), j.fromSequence(), j.toSequence()).stream()
                                .filter(c -> fares.containsKey(c.coachType()))
                                .map(c -> new ClassOption(c.coachType(), c.availableSeats(),
                                        FareCalculator.calculate(j.distanceKm(), fares.get(c.coachType()))))
                                .toList()))
                .toList());
    }

    @GetMapping("/api/fares")
    ApiResponse<List<SearchRepository.FareRule>> fares() {
        return ApiResponse.ok(search.fareRules());
    }

    @PutMapping("/api/fares/{coachType}")
    ApiResponse<Void> updateFare(@PathVariable String coachType, @Valid @RequestBody FareRequest r) {
        if (search.updateFare(new SearchRepository.FareRule(coachType, r.ratePerKm(), r.minimumFare(),
                r.reservationCharge(), r.otherCharge())) == 0) {
            throw ApiException.notFound("Unknown class");
        }
        return ApiResponse.ok("Fare updated", null);
    }
}
