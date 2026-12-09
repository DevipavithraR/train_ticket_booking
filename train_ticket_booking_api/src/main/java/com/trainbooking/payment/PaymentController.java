package com.trainbooking.payment;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

import com.trainbooking.booking.BookingService;
import com.trainbooking.common.ApiException;
import com.trainbooking.common.ApiResponse;
import com.trainbooking.security.CurrentUser;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@RestController
public class PaymentController {

    record InitiateRequest(@NotNull Long bookingId, @NotNull @Pattern(regexp = "UPI|CARD|NETBANKING") String method,
                           Boolean simulateFailure) {
    }

    private final PaymentService payments;
    private final BookingService bookings;
    private final byte[] webhookSecret;
    private final JsonMapper json = new JsonMapper();

    public PaymentController(PaymentService payments, BookingService bookings,
                             @Value("${app.payments.webhook-secret}") String webhookSecret) {
        this.payments = payments;
        this.bookings = bookings;
        this.webhookSecret = webhookSecret.getBytes(StandardCharsets.UTF_8);
    }

    @PostMapping("/api/payments/initiate")
    ApiResponse<BookingService.BookingDetail> initiate(CurrentUser caller, @Valid @RequestBody InitiateRequest request) {
        String message = payments.initiate(caller.userId(), request.bookingId(), request.method(),
                Boolean.TRUE.equals(request.simulateFailure()));
        return ApiResponse.ok(message, bookings.detail(caller, request.bookingId()));
    }

    /**
     * Gateway callback. Public, so it is authenticated by an HMAC-SHA256 signature over the raw body,
     * compared in constant time. A repeated event id is acknowledged but has no further effect.
     */
    @PostMapping("/api/payments/webhook")
    ApiResponse<String> webhook(@RequestHeader(value = "X-Signature", required = false) String signature,
                                @RequestBody String rawBody) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(webhookSecret, "HmacSHA256"));
        byte[] expected = mac.doFinal(rawBody.getBytes(StandardCharsets.UTF_8));
        if (signature == null || !MessageDigest.isEqual(expected, decode(signature))) {
            throw ApiException.unauthorized("Invalid signature");
        }
        JsonNode body = json.readTree(rawBody);
        String eventId = text(body, "eventId");
        String reference = text(body, "reference");
        boolean success = "SUCCEEDED".equals(text(body, "status"));
        return ApiResponse.ok(payments.applyEvent(eventId, reference, success));
    }

    private static byte[] decode(String hex) {
        try {
            return HexFormat.of().parseHex(hex);
        } catch (IllegalArgumentException e) {
            return new byte[0];
        }
    }

    private static String text(JsonNode body, String field) {
        JsonNode node = body.get(field);
        if (node == null || node.asString().isBlank()) {
            throw ApiException.badRequest("Missing " + field);
        }
        return node.asString();
    }
}
