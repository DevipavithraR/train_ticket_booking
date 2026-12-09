package com.trainbooking.profile;

import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.DeleteMapping;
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

/** The signed-in user's own profile and saved passengers. Every query is scoped to the caller. */
@RestController
public class ProfileController {

    public record Profile(long userId, String fullName, String email, String phone, boolean emailNotifications) {
    }

    public record SavedPassenger(long savedPassengerId, String name, int age, String gender, String berthPreference) {
    }

    record ProfileRequest(@NotBlank @Size(max = 100) String fullName,
                          @Pattern(regexp = "^$|^\\+?[0-9]{7,14}$", message = "is not a valid phone number") String phone,
                          boolean emailNotifications) {
    }

    record PassengerRequest(@NotBlank @Size(max = 100) String name, @Min(1) @Max(120) int age,
                            @NotNull @Pattern(regexp = "MALE|FEMALE|OTHER") String gender,
                            @Size(max = 30) String berthPreference) {
    }

    private final JdbcClient jdbc;

    public ProfileController(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @GetMapping("/api/profile")
    ApiResponse<Profile> get(CurrentUser caller) {
        return ApiResponse.ok(load(caller.userId()));
    }

    @PutMapping("/api/profile")
    ApiResponse<Profile> update(CurrentUser caller, @Valid @RequestBody ProfileRequest request) {
        String phone = request.phone() == null || request.phone().isBlank() ? null : request.phone().trim();
        try {
            jdbc.sql("UPDATE users SET full_name = ?, phone = ?, email_notifications = ? WHERE user_id = ?")
                    .params(request.fullName().trim(), phone, request.emailNotifications(), caller.userId()).update();
        } catch (org.springframework.dao.DuplicateKeyException e) {
            throw ApiException.conflict("That phone number is already in use");
        }
        return ApiResponse.ok("Profile updated", load(caller.userId()));
    }

    @GetMapping("/api/profile/passengers")
    ApiResponse<List<SavedPassenger>> passengers(CurrentUser caller) {
        return ApiResponse.ok(jdbc.sql("""
                SELECT saved_passenger_id, name, age, gender, berth_preference
                FROM saved_passengers WHERE user_id = ? ORDER BY saved_passenger_id
                """).param(caller.userId()).query(SavedPassenger.class).list());
    }

    @PostMapping("/api/profile/passengers")
    @ResponseStatus(HttpStatus.CREATED)
    ApiResponse<Long> add(CurrentUser caller, @Valid @RequestBody PassengerRequest request) {
        long count = jdbc.sql("SELECT count(*) FROM saved_passengers WHERE user_id = ?").param(caller.userId())
                .query(Long.class).single();
        if (count >= 20) {
            throw ApiException.badRequest("You can save up to 20 passengers");
        }
        return ApiResponse.ok("Passenger saved", jdbc.sql("""
                INSERT INTO saved_passengers (user_id, name, age, gender, berth_preference)
                VALUES (?, ?, ?, ?, ?) RETURNING saved_passenger_id
                """).params(caller.userId(), request.name().trim(), request.age(), request.gender(),
                request.berthPreference()).query(Long.class).single());
    }

    @DeleteMapping("/api/profile/passengers/{id}")
    ApiResponse<Void> remove(CurrentUser caller, @PathVariable long id) {
        // The user_id condition makes another user's id behave exactly like a missing one.
        if (jdbc.sql("DELETE FROM saved_passengers WHERE saved_passenger_id = ? AND user_id = ?")
                .params(id, caller.userId()).update() == 0) {
            throw ApiException.notFound("Saved passenger not found");
        }
        return ApiResponse.ok("Passenger removed", null);
    }

    private Profile load(long userId) {
        return jdbc.sql("SELECT user_id, full_name, email, phone, email_notifications FROM users WHERE user_id = ?")
                .param(userId).query(Profile.class).single();
    }
}
