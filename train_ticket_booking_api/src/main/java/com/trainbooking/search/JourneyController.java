package com.trainbooking.search;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.trainbooking.common.ApiException;
import com.trainbooking.common.ApiResponse;
import com.trainbooking.dsa.Graph;
import com.trainbooking.dsa.SegmentMask;
import com.trainbooking.station.StationRepository;

/** Journey planning, fare quotes and the seat map. */
@RestController
public class JourneyController {

    public record Leg(String trainNumber, String trainName, long trainId, String from, String to,
                      LocalDateTime departure, LocalDateTime arrival) {
    }

    public record Itinerary(List<Leg> legs, int transfers, long totalMinutes, long layoverMinutes) {
    }

    public record SeatView(long seatId, String coachNumber, String coachType, int seatNumber, String berthType,
                           boolean available) {
    }

    record QuoteRequest(@NotNull Long trainId, @NotNull Long sourceStationId, @NotNull Long destinationStationId,
                        @NotNull LocalDate journeyDate, @NotBlank String travelClass,
                        @Pattern(regexp = "GENERAL|TATKAL|LADIES") String quota, @Min(1) @Max(6) int passengers) {
    }

    record Quote(FareCalculator.Breakdown perPassenger, int passengers, BigDecimal total, String quota) {
    }

    private static final Duration MIN_LAYOVER = Duration.ofMinutes(30);
    private static final Duration MAX_LAYOVER = Duration.ofHours(12);

    private final SearchRepository search;
    private final StationRepository stations;
    private final JdbcClient jdbc;
    private final Clock clock;

    public JourneyController(SearchRepository search, StationRepository stations, JdbcClient jdbc, Clock clock) {
        this.search = search;
        this.stations = stations;
        this.jdbc = jdbc;
        this.clock = clock;
    }

    @PostMapping("/api/fares/quote")
    ApiResponse<Quote> quote(@Valid @RequestBody QuoteRequest request) {
        var journey = search.journeys(request.sourceStationId(), request.destinationStationId(), request.journeyDate(),
                request.trainId()).stream().findFirst()
                .orElseThrow(() -> ApiException.badRequest("This train does not run that journey on that date"));
        var rule = search.fareRules().stream().filter(r -> r.coachType().equals(request.travelClass())).findFirst()
                .orElseThrow(() -> ApiException.badRequest("Unknown travel class"));
        var quota = FareCalculator.Quota.valueOf(request.quota() == null ? "GENERAL" : request.quota());
        var breakdown = FareCalculator.breakdown(journey.distanceKm(), rule, quota);
        return ApiResponse.ok(new Quote(breakdown, request.passengers(),
                breakdown.total().multiply(BigDecimal.valueOf(request.passengers())), quota.name()));
    }

    @GetMapping("/api/trains/{id}/seats")
    ApiResponse<List<SeatView>> seats(@PathVariable long id, @RequestParam long source, @RequestParam long destination,
                                      @RequestParam LocalDate date, @RequestParam String travelClass) {
        var journey = search.journeys(source, destination, date, id).stream().findFirst()
                .orElseThrow(() -> ApiException.badRequest("This train does not run that journey on that date"));
        long mask = SegmentMask.of(journey.fromSequence(), journey.toSequence());
        return ApiResponse.ok(jdbc.sql("""
                SELECT s.seat_id, c.coach_number, c.coach_type, s.seat_number, s.berth_type,
                       (COALESCE(inv.occupied_segments, 0) & CAST(:mask AS bigint)) = 0 AS available
                FROM seats s
                JOIN coaches c ON c.coach_id = s.coach_id
                LEFT JOIN train_runs r ON r.train_id = c.train_id AND r.journey_date = :runDate
                LEFT JOIN seat_inventory inv ON inv.train_run_id = r.train_run_id AND inv.seat_id = s.seat_id
                WHERE c.train_id = :train AND c.coach_type = :class
                ORDER BY c.coach_number, s.seat_number
                """).param("mask", mask).param("runDate", journey.runDate()).param("train", id)
                .param("class", travelClass).query(SeatView.class).list());
    }

    /** Direct trains plus one-change itineraries, best (earliest arrival) first. */
    @GetMapping("/api/journeys/plan")
    ApiResponse<List<Itinerary>> plan(@RequestParam long source, @RequestParam long destination,
                                      @RequestParam LocalDate date) {
        if (source == destination) {
            throw ApiException.badRequest("Source and destination must differ");
        }
        if (date.isBefore(LocalDate.now(clock))) {
            throw ApiException.badRequest("Journey date is in the past");
        }
        Map<Long, String> names = stations.findAll().stream()
                .collect(Collectors.toMap(StationRepository.Station::stationId, StationRepository.Station::stationName));

        // Cheap reachability check on the station graph before any per-date querying.
        if (network().minHops(source, destination).isEmpty()) {
            return ApiResponse.ok(List.of());
        }
        LocalDateTime now = LocalDateTime.now(clock);
        List<Itinerary> out = new ArrayList<>();
        for (var d : search.journeys(source, destination, date, null)) {
            var leg = leg(d, names, source, destination);
            if (leg.departure().isAfter(now)) {
                out.add(new Itinerary(List.of(leg), 0, minutes(leg.departure(), leg.arrival()), 0));
            }
        }
        for (long hub : hubs(source, destination)) {
            for (var first : search.journeys(source, hub, date, null)) {
                var a = leg(first, names, source, hub);
                if (!a.departure().isAfter(now)) {
                    continue;
                }
                // The second train may leave the same day or the next one.
                for (LocalDate day = a.arrival().toLocalDate(); !day.isAfter(a.arrival().toLocalDate().plusDays(1)); day = day.plusDays(1)) {
                    for (var second : search.journeys(hub, destination, day, null)) {
                        if (second.trainId() == first.trainId()) {
                            continue;
                        }
                        var b = leg(second, names, hub, destination);
                        Duration layover = Duration.between(a.arrival(), b.departure());
                        if (layover.compareTo(MIN_LAYOVER) >= 0 && layover.compareTo(MAX_LAYOVER) <= 0) {
                            out.add(new Itinerary(List.of(a, b), 1, minutes(a.departure(), b.arrival()), layover.toMinutes()));
                        }
                    }
                }
            }
        }
        return ApiResponse.ok(out.stream()
                .sorted(Comparator.comparing((Itinerary i) -> i.legs().get(i.legs().size() - 1).arrival())
                        .thenComparingInt(Itinerary::transfers))
                .limit(15).toList());
    }

    private static long minutes(LocalDateTime from, LocalDateTime to) {
        return Duration.between(from, to).toMinutes();
    }

    private Leg leg(SearchRepository.Journey j, Map<Long, String> names, long from, long to) {
        return new Leg(j.trainNumber(), j.trainName(), j.trainId(), names.get(from), names.get(to),
                j.runDate().plusDays(j.departureDayOffset()).atTime(j.departureTime()),
                j.runDate().plusDays(j.arrivalDayOffset()).atTime(j.arrivalTime()));
    }

    /** Stations reachable from the source on one train that also reach the destination on another. */
    private List<Long> hubs(long source, long destination) {
        return jdbc.sql("""
                SELECT h.station_id FROM train_stops a
                JOIN train_stops h ON h.train_id = a.train_id AND h.stop_sequence > a.stop_sequence
                WHERE a.station_id = :src AND h.station_id <> :dst
                INTERSECT
                SELECT h.station_id FROM train_stops b
                JOIN train_stops h ON h.train_id = b.train_id AND h.stop_sequence < b.stop_sequence
                WHERE b.station_id = :dst AND h.station_id <> :src
                LIMIT 10
                """).param("src", source).param("dst", destination).query(Long.class).list();
    }

    private record Hop(long fromStation, long toStation) {
    }

    /** Station graph: one edge per pair of consecutive stops of any train. */
    private Graph<Long> network() {
        var graph = new Graph<Long>();
        jdbc.sql("""
                SELECT a.station_id AS from_station, b.station_id AS to_station
                FROM train_stops a JOIN train_stops b ON b.train_id = a.train_id AND b.stop_sequence = a.stop_sequence + 1
                """).query(Hop.class).list().forEach(h -> graph.addEdge(h.fromStation(), h.toStation(), 1));
        return graph;
    }
}
