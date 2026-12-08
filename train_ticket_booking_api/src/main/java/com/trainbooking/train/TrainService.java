package com.trainbooking.train;

import java.math.BigDecimal;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.trainbooking.common.ApiException;
import com.trainbooking.security.CurrentUser;
import com.trainbooking.train.TrainController.CoachRequest;
import com.trainbooking.train.TrainController.StopRequest;
import com.trainbooking.train.TrainController.TrainRequest;

@Service
public class TrainService {

    public record TrainDetail(TrainRepository.Train train, List<TrainRepository.Stop> stops,
                              List<TrainRepository.Coach> coaches) {
    }

    private final TrainRepository trains;

    public TrainService(TrainRepository trains) {
        this.trains = trains;
    }

    public TrainDetail detail(long trainId) {
        var train = trains.find(trainId).orElseThrow(() -> ApiException.notFound("Train not found"));
        return new TrainDetail(train, trains.stops(trainId), trains.coaches(trainId));
    }

    /** Train, route, coaches and seats are saved in one transaction. */
    @Transactional
    public long create(TrainRequest request) {
        validateRoute(request.stops());
        long trainId = trains.insert(request.trainNumber(), request.trainName(), request.trainType(), request.status());
        saveRouteAndCoaches(trainId, request);
        return trainId;
    }

    @Transactional
    public void update(long trainId, TrainRequest request) {
        var current = detail(trainId);
        validateRoute(request.stops());
        trains.update(trainId, request.trainNumber(), request.trainName(), request.trainType(), request.status());
        if (!sameRouteAndCoaches(current, request)) {
            if (trains.hasBookings(trainId)) {
                throw ApiException.conflict("Route and coaches cannot change once the train has bookings");
            }
            trains.deleteRouteAndCoaches(trainId);
            saveRouteAndCoaches(trainId, request);
        }
    }

    @Transactional
    public long publishSchedule(CurrentUser caller, long trainId, LocalDate start, LocalDate end, List<String> days) {
        detail(trainId);
        requireScheduleScope(caller, trainId);
        if (end.isBefore(start)) {
            throw ApiException.badRequest("End date is before start date");
        }
        var valid = Arrays.stream(DayOfWeek.values()).map(d -> d.name().substring(0, 3)).toList();
        if (!valid.containsAll(days)) {
            throw ApiException.badRequest("Operating days must be MON..SUN");
        }
        return trains.insertSchedule(trainId, start, end, days.stream().distinct().collect(Collectors.joining(",")));
    }

    @Transactional
    public void withdrawSchedule(CurrentUser caller, long scheduleId) {
        var schedule = trains.schedule(scheduleId).orElseThrow(() -> ApiException.notFound("Schedule not found"));
        requireScheduleScope(caller, schedule.trainId());
        trains.deactivateSchedule(scheduleId);
    }

    private void requireScheduleScope(CurrentUser caller, long trainId) {
        if (!caller.has("STATION_ACCESS_ALL") && !trains.originAssignedTo(trainId, caller.userId())) {
            throw ApiException.forbidden("This train does not start at a station assigned to you");
        }
    }

    private static void validateRoute(List<StopRequest> stops) {
        var stations = new HashSet<Long>();
        BigDecimal previous = null;
        int previousDay = 0;
        for (int i = 0; i < stops.size(); i++) {
            var stop = stops.get(i);
            if (!stations.add(stop.stationId())) {
                throw ApiException.badRequest("A station appears twice in the route");
            }
            if (previous != null && stop.distanceKm().compareTo(previous) <= 0) {
                throw ApiException.badRequest("Distance must increase along the route");
            }
            if (stop.dayOffset() < previousDay || (i == 0 && stop.dayOffset() != 0)) {
                throw ApiException.badRequest("Day offset must start at 0 and never decrease");
            }
            if (i > 0 && stop.arrivalTime() == null || i < stops.size() - 1 && stop.departureTime() == null) {
                throw ApiException.badRequest("Every stop needs its arrival and departure times");
            }
            previous = stop.distanceKm();
            previousDay = stop.dayOffset();
        }
    }

    private static boolean sameRouteAndCoaches(TrainDetail current, TrainRequest request) {
        var oldStops = current.stops().stream()
                .map(s -> new StopRequest(s.stationId(), s.arrivalTime(), s.departureTime(), s.dayOffset(),
                        s.distanceKm().stripTrailingZeros()))
                .toList();
        var newStops = request.stops().stream()
                .map(s -> new StopRequest(s.stationId(), s.arrivalTime(), s.departureTime(), s.dayOffset(),
                        s.distanceKm().stripTrailingZeros()))
                .toList();
        var oldCoaches = current.coaches().stream()
                .map(c -> new CoachRequest(c.coachNumber(), c.coachType(), c.totalSeats())).toList();
        return oldStops.equals(newStops) && oldCoaches.equals(request.coaches());
    }

    private void saveRouteAndCoaches(long trainId, TrainRequest request) {
        int sequence = 1;
        for (var stop : request.stops()) {
            trains.insertStop(trainId, stop.stationId(), sequence++, stop.arrivalTime(), stop.departureTime(),
                    stop.dayOffset(), stop.distanceKm());
        }
        for (var coach : request.coaches()) {
            long coachId = trains.insertCoach(trainId, coach.coachNumber(), coach.coachType(), coach.totalSeats());
            for (int seat = 1; seat <= coach.totalSeats(); seat++) {
                trains.insertSeat(coachId, seat, berthType(coach.coachType(), seat));
            }
        }
    }

    static String berthType(String coachType, int seatNumber) {
        String[] layout = switch (coachType) {
            case "SL", "3A" -> new String[]{"LOWER", "MIDDLE", "UPPER", "LOWER", "MIDDLE", "UPPER", "SIDE_LOWER", "SIDE_UPPER"};
            case "2A" -> new String[]{"LOWER", "UPPER", "LOWER", "UPPER", "SIDE_LOWER", "SIDE_UPPER"};
            case "1A" -> new String[]{"LOWER", "UPPER"};
            default -> new String[]{"WINDOW", "MIDDLE", "AISLE"};
        };
        return layout[(seatNumber - 1) % layout.length];
    }
}
