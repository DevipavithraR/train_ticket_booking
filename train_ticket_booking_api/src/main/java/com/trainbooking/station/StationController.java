package com.trainbooking.station;

import java.util.List;
import java.util.Locale;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.trainbooking.common.ApiException;
import com.trainbooking.common.ApiResponse;
import com.trainbooking.security.CurrentUser;

@RestController
public class StationController {

    record StationRequest(@NotBlank @Size(max = 10) String stationCode,
                          @NotBlank @Size(max = 100) String stationName,
                          @Size(max = 100) String city, @Size(max = 100) String state, boolean active) {
    }

    private final StationRepository stations;
    private final StationIndex index;

    public StationController(StationRepository stations, StationIndex index) {
        this.stations = stations;
        this.index = index;
    }

    @GetMapping("/api/stations/search")
    ApiResponse<List<StationRepository.Station>> search(@org.springframework.web.bind.annotation.RequestParam String q,
                                                        @org.springframework.web.bind.annotation.RequestParam(defaultValue = "8") int limit) {
        return ApiResponse.ok(index.search(q, Math.max(1, Math.min(limit, 20))));
    }

    @GetMapping("/api/stations")
    ApiResponse<List<StationRepository.Station>> list() {
        return ApiResponse.ok(stations.findAll());
    }

    @PostMapping("/api/stations")
    @ResponseStatus(HttpStatus.CREATED)
    ApiResponse<Long> create(@Valid @RequestBody StationRequest r) {
        long id = stations.insert(r.stationCode().toUpperCase(Locale.ROOT), r.stationName(), r.city(), r.state(),
                r.active());
        index.invalidate();
        return ApiResponse.ok("Station created", id);
    }

    @PutMapping("/api/stations/{id}")
    ApiResponse<Void> update(CurrentUser caller, @PathVariable long id, @Valid @RequestBody StationRequest r) {
        // Data-level authorisation: without access to every station, it must be assigned to the caller.
        if (!caller.has("STATION_ACCESS_ALL") && !stations.isAssigned(caller.userId(), id)) {
            throw ApiException.forbidden("This station is not assigned to you");
        }
        if (stations.update(id, r.stationCode().toUpperCase(Locale.ROOT), r.stationName(), r.city(), r.state(),
                r.active()) == 0) {
            throw ApiException.notFound("Station not found");
        }
        index.invalidate();
        return ApiResponse.ok("Station updated", null);
    }
}
