package com.trainbooking.booking;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.trainbooking.booking.BookingController.BookingRequest;
import com.trainbooking.booking.BookingController.PassengerRequest;
import com.trainbooking.common.ApiException;
import com.trainbooking.search.FareCalculator;
import com.trainbooking.search.SearchRepository;
import com.trainbooking.security.CurrentUser;

@Service
public class BookingService {

    public record BookingDetail(BookingRepository.Summary booking, List<BookingRepository.Passenger> passengers,
                                boolean ownedByCaller) {
    }

    private final BookingRepository bookings;
    private final SearchRepository search;
    private final Clock clock;
    private final int holdMinutes;
    private final int maxPassengers;
    private final SecureRandom random = new SecureRandom();

    public BookingService(BookingRepository bookings, SearchRepository search, Clock clock,
                          @Value("${app.booking.hold-minutes}") int holdMinutes,
                          @Value("${app.booking.max-passengers}") int maxPassengers) {
        this.bookings = bookings;
        this.search = search;
        this.clock = clock;
        this.holdMinutes = holdMinutes;
        this.maxPassengers = maxPassengers;
    }

    /** Creates a PENDING booking holding seats for every passenger, or nothing at all. */
    @Transactional
    public long create(long userId, BookingRequest request, String idempotencyKey) {
        if (request.passengers().size() > maxPassengers) {
            throw ApiException.badRequest("At most " + maxPassengers + " passengers per booking");
        }
        var journey = search.journeys(request.sourceStationId(), request.destinationStationId(),
                        request.journeyDate(), request.trainId()).stream().findFirst()
                .orElseThrow(() -> ApiException.badRequest("This train does not run that journey on that date"));

        OffsetDateTime departureAt = request.journeyDate().atTime(journey.departureTime())
                .atZone(clock.getZone()).toOffsetDateTime();
        if (!departureAt.toInstant().isAfter(clock.instant())) {
            throw ApiException.badRequest("This train has already departed");
        }

        var rule = search.fareRules().stream().filter(r -> r.coachType().equals(request.travelClass())).findFirst()
                .orElseThrow(() -> ApiException.badRequest("Unknown travel class"));

        var run = bookings.lockRun(journey.trainId(), journey.runDate());
        if (!run.status().equals("SCHEDULED")) {
            throw ApiException.conflict("This train run is not open for booking");
        }
        // Checked after the lock, so two copies of one request cannot both get past it.
        var existing = bookings.findByIdempotencyKey(userId, idempotencyKey);
        if (existing.isPresent()) {
            return existing.get();
        }
        bookings.releaseExpiredHolds(run.trainRunId());

        var free = new ArrayList<>(bookings.freeSeats(journey.trainId(), run.trainRunId(), request.travelClass(),
                journey.fromSequence(), journey.toSequence()));
        if (free.size() < request.passengers().size()) {
            throw ApiException.conflict("Not enough seats available");
        }

        BigDecimal total = FareCalculator.calculate(journey.distanceKm(), rule)
                .multiply(BigDecimal.valueOf(request.passengers().size()));
        long bookingId = bookings.insertBooking(newPnr(), userId, run.trainRunId(), request.sourceStationId(),
                request.destinationStationId(), request.travelClass(), journey.fromSequence(), journey.toSequence(),
                departureAt, total, OffsetDateTime.now(clock).plusMinutes(holdMinutes), idempotencyKey);

        for (PassengerRequest passenger : request.passengers()) {
            var seat = takeSeat(free, passenger.berthPreference());
            bookings.reserveSegments(run.trainRunId(), seat.seatId(), bookingId, journey.fromSequence(),
                    journey.toSequence());
            bookings.insertPassenger(bookingId, passenger.name().trim(), passenger.age(), passenger.gender(), seat);
        }
        bookings.insertPayment(bookingId, "TXN-" + UUID.randomUUID(), total);
        return bookingId;
    }

    /** Preferred berth when one is free, otherwise the next free seat. */
    private static BookingRepository.Seat takeSeat(List<BookingRepository.Seat> free, String preference) {
        for (int i = 0; i < free.size(); i++) {
            if (free.get(i).berthType().equals(preference)) {
                return free.remove(i);
            }
        }
        return free.remove(0);
    }

    private String newPnr() {
        String pnr;
        do {
            pnr = String.valueOf(1_000_000_000L + random.nextLong(9_000_000_000L));
        } while (bookings.pnrExists(pnr));
        return pnr;
    }

    @Transactional(readOnly = true)
    public BookingDetail detail(CurrentUser caller, long bookingId) {
        var owner = bookings.owner(bookingId)
                .filter(o -> canAccess(caller, o.userId(), o.sourceStationId(), o.destinationStationId()))
                .orElseThrow(() -> ApiException.notFound("Booking not found"));
        return new BookingDetail(bookings.summary(bookingId).orElseThrow(), bookings.passengers(bookingId),
                owner.userId() == caller.userId());
    }

    /** Resource-level authorisation: own booking, every booking, or bookings of assigned stations. */
    private boolean canAccess(CurrentUser caller, long ownerId, long sourceId, long destinationId) {
        return ownerId == caller.userId()
                || caller.has("BOOKING_ACCESS_ALL")
                || caller.has("BOOKING_ACCESS_STATION")
                && bookings.touchesAssignedStation(caller.userId(), sourceId, destinationId);
    }

    @Transactional
    public void cancel(CurrentUser caller, long bookingId, String reason) {
        var booking = bookings.lock(bookingId)
                .filter(b -> canAccess(caller, b.userId(), b.sourceStationId(), b.destinationStationId()))
                .orElseThrow(() -> ApiException.notFound("Booking not found"));

        boolean confirmed = booking.bookingStatus().equals("CONFIRMED");
        if (!confirmed && !booking.bookingStatus().equals("PENDING")) {
            throw ApiException.conflict("Booking is already " + booking.bookingStatus().toLowerCase());
        }
        if (!booking.departureAt().toInstant().isAfter(clock.instant())) {
            throw ApiException.conflict("The train has already departed");
        }

        var payment = bookings.payment(bookingId);
        BigDecimal charge = BigDecimal.ZERO;
        if (confirmed) {
            long hours = Duration.between(clock.instant(), booking.departureAt().toInstant()).toHours();
            charge = booking.totalFare().multiply(bookings.cancellationPercent(hours))
                    .divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
            BigDecimal refund = payment.amount().subtract(charge);
            if (refund.signum() > 0) {
                bookings.insertRefund(payment.paymentId(), refund);
            }
        } else {
            if (payment.paymentStatus().equals("PROCESSING")) {
                throw ApiException.conflict("Payment is in progress, try again shortly");
            }
            bookings.setPaymentStatus(payment.paymentId(), "FAILED");
        }
        bookings.insertCancellation(bookingId, reason, charge);
        bookings.setStatus(bookingId, "CANCELLED", "CANCELLED");
        bookings.releaseSeats(bookingId);
    }

    @Scheduled(fixedDelay = 60_000)
    @Transactional
    public void expireHolds() {
        bookings.releaseExpiredHolds(null);
    }
}
