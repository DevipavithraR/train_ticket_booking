package com.trainbooking.booking;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import io.micrometer.core.instrument.MeterRegistry;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import com.trainbooking.booking.BookingController.BookingRequest;
import com.trainbooking.booking.BookingController.PassengerRequest;
import com.trainbooking.common.ApiException;
import com.trainbooking.dsa.SeatAllocator;
import com.trainbooking.dsa.SegmentMask;
import com.trainbooking.outbox.OutboxService;
import com.trainbooking.search.FareCalculator;
import com.trainbooking.search.SearchRepository;
import com.trainbooking.security.CurrentUser;

import tools.jackson.databind.json.JsonMapper;

@Service
public class BookingService {

    private static final Logger log = LoggerFactory.getLogger(BookingService.class);

    public record BookingDetail(BookingRepository.Summary booking, List<BookingRepository.Passenger> passengers,
                                boolean ownedByCaller) {
    }

    private final BookingRepository bookings;
    private final SearchRepository search;
    private final OutboxService outbox;
    private final TransactionTemplate transaction;
    private final Clock clock;
    private final int holdMinutes;
    private final int maxPassengers;
    private final JsonMapper json = new JsonMapper();
    private final MeterRegistry metrics;

    public BookingService(BookingRepository bookings, SearchRepository search, OutboxService outbox,
                          TransactionTemplate transaction, Clock clock, MeterRegistry metrics,
                          @Value("${app.booking.hold-minutes}") int holdMinutes,
                          @Value("${app.booking.max-passengers}") int maxPassengers) {
        this.bookings = bookings;
        this.search = search;
        this.outbox = outbox;
        this.transaction = transaction;
        this.clock = clock;
        this.metrics = metrics;
        this.holdMinutes = holdMinutes;
        this.maxPassengers = maxPassengers;
    }

    /**
     * Creates a PENDING booking holding seats for every passenger, or nothing at all. When the class is
     * full and the caller allows it, the booking joins the waiting list instead.
     */
    @Transactional
    public long create(long userId, BookingRequest request, String idempotencyKey) {
        if (request.passengers().size() > maxPassengers) {
            throw ApiException.badRequest("At most " + maxPassengers + " passengers per booking");
        }
        var quota = parseQuota(request.quota());
        if (quota == FareCalculator.Quota.LADIES && request.passengers().stream()
                .anyMatch(p -> !p.gender().equals("FEMALE") && p.age() >= 12)) {
            throw ApiException.badRequest("The ladies quota is for female passengers and children under 12");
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

        // Lock order everywhere: train run, then booking, then seat rows.
        var run = bookings.lockRun(journey.trainId(), journey.runDate());
        if (!run.status().equals("SCHEDULED")) {
            throw ApiException.conflict("This train run is not open for booking");
        }
        // Checked after the lock, so two copies of one request cannot both get past it.
        var existing = bookings.findByIdempotencyKey(userId, idempotencyKey);
        if (existing.isPresent()) {
            return existing.get();
        }
        expireRun(run.trainRunId());

        long mask = SegmentMask.of(journey.fromSequence(), journey.toSequence());
        List<String> preferences = request.passengers().stream().map(PassengerRequest::berthPreference).toList();
        List<Long> seatIds = SeatAllocator.allocate(
                bookings.candidates(journey.trainId(), run.trainRunId(), request.travelClass()), mask, preferences);
        boolean waitlisted = seatIds.isEmpty();
        if (waitlisted && !Boolean.TRUE.equals(request.allowWaitlist())) {
            metrics.counter("booking.attempts", "result", "sold_out").increment();
            throw ApiException.conflict("Not enough seats available");
        }
        metrics.counter("booking.attempts", "result", waitlisted ? "waitlisted" : "held").increment();

        var fare = FareCalculator.breakdown(journey.distanceKm(), rule, quota);
        BigDecimal total = fare.total().multiply(BigDecimal.valueOf(request.passengers().size()));
        String pnr = String.valueOf(1_000_000_000L + bookings.nextPnrNumber() * 7919L % 8_999_999_999L);
        long bookingId = bookings.insertBooking(pnr, userId, run.trainRunId(), request.sourceStationId(),
                request.destinationStationId(), request.travelClass(), quota.name(), journey.fromSequence(),
                journey.toSequence(), departureAt, total, waitlisted ? "WAITLISTED" : "PENDING",
                waitlisted ? null : OffsetDateTime.now(clock).plusMinutes(holdMinutes), idempotencyKey,
                json.writeValueAsString(fare));

        var seatInfo = new LinkedHashMap<Long, String>();
        bookings.candidates(journey.trainId(), run.trainRunId(), request.travelClass())
                .forEach(c -> seatInfo.put(c.seatId(), c.berthType()));
        for (int i = 0; i < request.passengers().size(); i++) {
            var passenger = request.passengers().get(i);
            Long seatId = waitlisted ? null : seatIds.get(i);
            long passengerId = bookings.insertPassenger(bookingId, passenger.name().trim(), passenger.age(),
                    passenger.gender(), seatId, seatId == null ? null : seatInfo.get(seatId),
                    passenger.berthPreference(), fare.total(), waitlisted ? "WAITLISTED" : "HELD");
            if (!waitlisted) {
                if (!bookings.reserve(run.trainRunId(), seatId, mask)) {
                    throw ApiException.conflict("A seat was taken at the same moment, please retry");
                }
                bookings.insertAllocation(bookingId, passengerId, run.trainRunId(), seatId, mask);
            }
        }
        if (waitlisted) {
            bookings.addWaiting(bookingId, run.trainRunId(), request.travelClass(), quota.name(),
                    journey.fromSequence(), journey.toSequence(), request.passengers().size());
            event("BOOKING_WAITLISTED", bookingId, userId, pnr, Map.of());
        }
        bookings.insertPayment(bookingId, "TXN-" + UUID.randomUUID(), total);
        return bookingId;
    }

    private static FareCalculator.Quota parseQuota(String quota) {
        try {
            return quota == null || quota.isBlank() ? FareCalculator.Quota.GENERAL
                    : FareCalculator.Quota.valueOf(quota);
        } catch (IllegalArgumentException e) {
            throw ApiException.badRequest("Unknown quota");
        }
    }

    private void event(String type, long bookingId, long userId, String pnr, Map<String, Object> extra) {
        var payload = new LinkedHashMap<String, Object>(extra);
        payload.put("bookingId", bookingId);
        payload.put("pnr", pnr);
        outbox.publish(type, "BOOKING", bookingId, userId, payload);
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
    boolean canAccess(CurrentUser caller, long ownerId, long sourceId, long destinationId) {
        return ownerId == caller.userId()
                || caller.has("BOOKING_ACCESS_ALL")
                || caller.has("BOOKING_ACCESS_STATION")
                && bookings.touchesAssignedStation(caller.userId(), sourceId, destinationId);
    }

    /** Cancels the whole booking, or only the listed passengers of a confirmed booking. */
    @Transactional
    public void cancel(CurrentUser caller, long bookingId, List<Long> passengerIds, String reason) {
        long runId = bookings.runIdOf(bookingId).orElseThrow(() -> ApiException.notFound("Booking not found"));
        bookings.lockRunById(runId);
        var booking = bookings.lock(bookingId)
                .filter(b -> canAccess(caller, b.userId(), b.sourceStationId(), b.destinationStationId()))
                .orElseThrow(() -> ApiException.notFound("Booking not found"));

        String status = booking.bookingStatus();
        if (!List.of("PENDING", "CONFIRMED", "PARTIALLY_CANCELLED", "WAITLISTED").contains(status)) {
            throw ApiException.conflict("Booking is already " + status.toLowerCase().replace('_', ' '));
        }
        if (!booking.departureAt().toInstant().isAfter(clock.instant())) {
            throw ApiException.conflict("The train has already departed");
        }
        var payment = bookings.payment(bookingId);
        var active = bookings.passengers(bookingId).stream()
                .filter(p -> List.of("HELD", "CONFIRMED", "WAITLISTED").contains(p.passengerStatus())).toList();
        boolean paid = status.equals("CONFIRMED") || status.equals("PARTIALLY_CANCELLED");

        if (!paid) {
            if (payment.paymentStatus().equals("PROCESSING")) {
                throw ApiException.conflict("Payment is in progress, try again shortly");
            }
            bookings.setPaymentStatus(payment.paymentId(), "FAILED");
            bookings.closeWaiting(bookingId, "CANCELLED");
            bookings.insertCancellation(bookingId, reason, BigDecimal.ZERO, active.size(), BigDecimal.ZERO);
            bookings.transition(bookingId, status, "CANCELLED");
            bookings.setPassengerStatus(bookingId, "CANCELLED");
            bookings.releaseAll(bookingId);
            event("BOOKING_CANCELLED", bookingId, booking.userId(), booking.pnr(), Map.of("detail", ""));
        } else {
            List<BookingRepository.Passenger> selected = passengerIds == null || passengerIds.isEmpty() ? active
                    : active.stream().filter(p -> passengerIds.contains(p.passengerId())).toList();
            if (selected.isEmpty() || passengerIds != null && !passengerIds.isEmpty()
                    && selected.size() != passengerIds.stream().distinct().count()) {
                throw ApiException.badRequest("Choose passengers who are still travelling on this booking");
            }
            long hours = Duration.between(clock.instant(), booking.departureAt().toInstant()).toHours();
            BigDecimal fare = selected.stream().map(BookingRepository.Passenger::fare).reduce(BigDecimal.ZERO, BigDecimal::add);
            BigDecimal charge = fare.multiply(bookings.cancellationPercent(hours))
                    .divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
            BigDecimal refund = fare.subtract(charge).max(BigDecimal.ZERO);
            long cancellationId = bookings.insertCancellation(bookingId, reason, charge, selected.size(), refund);
            if (refund.signum() > 0) {
                bookings.insertRefund(payment.paymentId(), cancellationId, refund);
                event("REFUND_INITIATED", bookingId, booking.userId(), booking.pnr(), Map.of("amount", refund.toPlainString()));
            }
            var ids = selected.stream().map(BookingRepository.Passenger::passengerId).toList();
            bookings.releasePassengers(bookingId, ids);
            bookings.setPassengerStatus(ids, "CANCELLED");
            boolean everyone = selected.size() == active.size();
            bookings.transition(bookingId, status, everyone ? "CANCELLED" : "PARTIALLY_CANCELLED");
            event("BOOKING_CANCELLED", bookingId, booking.userId(), booking.pnr(),
                    Map.of("detail", "Charge " + charge.toPlainString() + ", refund " + refund.toPlainString()));
        }
        promoteWaitlist(runId);
    }

    /** Expires overdue holds of a locked run and gives the freed seats to the waiting list. */
    void expireRun(long runId) {
        for (var expired : bookings.expireHolds(runId)) {
            event("BOOKING_EXPIRED", expired.bookingId(), expired.userId(), expired.pnr(), Map.of());
            metrics.counter("booking.holds.expired").increment();
        }
        promoteWaitlist(runId);
    }

    /** Priority queue (priority, then arrival order): the first waiting booking that now fits gets its seats. */
    void promoteWaitlist(long runId) {
        long trainId = bookings.trainIdOfRun(runId);
        for (var waiting : bookings.waiting(runId)) {
            var booking = bookings.lock(waiting.bookingId()).orElseThrow();
            long mask = SegmentMask.of(waiting.fromSequence(), waiting.toSequence());
            var passengers = bookings.waitingPassengers(waiting.bookingId());
            var candidates = bookings.candidates(trainId, runId, booking.travelClass());
            var seatIds = SeatAllocator.allocate(candidates, mask,
                    passengers.stream().map(BookingRepository.WaitingPassenger::berthPreference).toList());
            if (seatIds.isEmpty()) {
                continue;
            }
            var berth = new LinkedHashMap<Long, String>();
            candidates.forEach(c -> berth.put(c.seatId(), c.berthType()));
            for (int i = 0; i < passengers.size(); i++) {
                long seatId = seatIds.get(i);
                if (!bookings.reserve(runId, seatId, mask)) {
                    throw new IllegalStateException("Seat taken during waitlist promotion");
                }
                bookings.insertAllocation(waiting.bookingId(), passengers.get(i).passengerId(), runId, seatId, mask);
                bookings.assignSeat(passengers.get(i).passengerId(), seatId, berth.get(seatId));
            }
            bookings.transition(waiting.bookingId(), "WAITLISTED", "PENDING");
            bookings.setHold(waiting.bookingId(), OffsetDateTime.now(clock).plusMinutes(holdMinutes));
            bookings.closeWaiting(waiting.bookingId(), "PROMOTED");
            event("WAITLIST_PROMOTED", waiting.bookingId(), booking.userId(), booking.pnr(), Map.of());
            metrics.counter("booking.waitlist.promoted").increment();
        }
    }

    /** Background sweep. Each run is handled in its own transaction, locking the run first. */
    @Scheduled(fixedDelay = 60_000)
    public void expireHolds() {
        var runs = new java.util.TreeSet<>(bookings.runsWithExpiredHolds());
        runs.addAll(bookings.runsWithWaiting());   // seats freed by failed payments may fit a waiting booking
        for (long runId : runs) {
            try {
                transaction.executeWithoutResult(status -> {
                    bookings.lockRunById(runId);
                    expireRun(runId);
                });
            } catch (RuntimeException e) {
                log.warn("Could not expire holds of run {}: {}", runId, e.getMessage());
            }
        }
    }

    /** Same sweep, callable on demand (admin tools and tests). */
    public void sweepNow() {
        expireHolds();
    }
}
