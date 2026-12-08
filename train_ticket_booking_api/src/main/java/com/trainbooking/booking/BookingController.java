package com.trainbooking.booking;

import java.time.LocalDate;
import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.trainbooking.common.ApiException;
import com.trainbooking.common.ApiResponse;
import com.trainbooking.payment.PaymentService;
import com.trainbooking.security.CurrentUser;

@RestController
public class BookingController {

    record PassengerRequest(@NotBlank @Size(max = 100) String name, @Min(1) @Max(120) int age,
                            @NotNull @Pattern(regexp = "MALE|FEMALE|OTHER") String gender,
                            @Size(max = 30) String berthPreference) {
    }

    record BookingRequest(@NotNull Long trainId, @NotNull Long sourceStationId, @NotNull Long destinationStationId,
                          @NotNull LocalDate journeyDate, @NotBlank String travelClass,
                          @NotEmpty List<@Valid PassengerRequest> passengers) {
    }

    record PayRequest(@NotNull @Pattern(regexp = "UPI|CARD|NETBANKING") String method, Boolean simulateFailure) {
    }

    record CancelRequest(@Size(max = 255) String reason) {
    }

    private final BookingService service;
    private final BookingRepository bookings;
    private final PaymentService payments;

    public BookingController(BookingService service, BookingRepository bookings, PaymentService payments) {
        this.service = service;
        this.bookings = bookings;
        this.payments = payments;
    }

    @PostMapping("/api/bookings")
    @ResponseStatus(HttpStatus.CREATED)
    ApiResponse<BookingService.BookingDetail> create(CurrentUser caller,
                                                     @RequestHeader("Idempotency-Key") String idempotencyKey,
                                                     @Valid @RequestBody BookingRequest request) {
        if (idempotencyKey.isBlank() || idempotencyKey.length() > 80) {
            throw ApiException.badRequest("Invalid Idempotency-Key");
        }
        long bookingId = service.create(caller.userId(), request, idempotencyKey);
        return ApiResponse.ok("Seats held, complete payment to confirm", service.detail(caller, bookingId));
    }

    @GetMapping("/api/bookings/my")
    ApiResponse<List<BookingRepository.Summary>> mine(CurrentUser caller) {
        return ApiResponse.ok(bookings.byUser(caller.userId()));
    }

    @GetMapping("/api/bookings")
    ApiResponse<List<BookingRepository.Summary>> managed(CurrentUser caller) {
        return ApiResponse.ok(bookings.managed(caller.userId(), caller.has("BOOKING_ACCESS_ALL")));
    }

    @GetMapping("/api/bookings/{id}")
    ApiResponse<BookingService.BookingDetail> detail(CurrentUser caller, @PathVariable long id) {
        return ApiResponse.ok(service.detail(caller, id));
    }

    @PostMapping("/api/bookings/{id}/pay")
    ApiResponse<BookingService.BookingDetail> pay(CurrentUser caller, @PathVariable long id,
                                                  @Valid @RequestBody PayRequest request) {
        String message = payments.pay(caller.userId(), id, request.method(),
                Boolean.TRUE.equals(request.simulateFailure()));
        return ApiResponse.ok(message, service.detail(caller, id));
    }

    @PostMapping("/api/bookings/{id}/cancel")
    ApiResponse<BookingService.BookingDetail> cancel(CurrentUser caller, @PathVariable long id,
                                                     @Valid @RequestBody CancelRequest request) {
        service.cancel(caller, id, request.reason());
        return ApiResponse.ok("Booking cancelled", service.detail(caller, id));
    }
}
