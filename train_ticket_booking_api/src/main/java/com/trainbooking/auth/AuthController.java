package com.trainbooking.auth;

import java.util.List;
import java.util.Set;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.trainbooking.common.ApiException;
import com.trainbooking.common.ApiResponse;
import com.trainbooking.security.AccessRepository;
import com.trainbooking.security.RbacInterceptor;
import com.trainbooking.user.UserRepository;
import com.trainbooking.user.UserService;

@RestController
public class AuthController {

    public record RegisterRequest(@NotBlank @Size(max = 100) String fullName,
                                  @NotBlank @Email @Size(max = 150) String email,
                                  @Pattern(regexp = "^$|^\\+?[0-9]{7,14}$", message = "is not a valid phone number") String phone,
                                  @NotBlank @Size(min = 8, max = 72) String password) {
    }

    record LoginRequest(@NotBlank String email, @NotBlank String password) {
    }

    record Profile(long userId, String fullName, String email, List<String> roles, Set<String> permissions) {
    }

    private final UserService userService;
    private final UserRepository users;
    private final AccessRepository access;
    private final PasswordEncoder passwordEncoder;

    public AuthController(UserService userService, UserRepository users, AccessRepository access,
                          PasswordEncoder passwordEncoder) {
        this.userService = userService;
        this.users = users;
        this.access = access;
        this.passwordEncoder = passwordEncoder;
    }

    @PostMapping("/api/auth/register")
    @ResponseStatus(HttpStatus.CREATED)
    ApiResponse<Void> register(@Valid @RequestBody RegisterRequest request) {
        userService.register(request.fullName(), request.email(), request.phone(), request.password());
        return ApiResponse.ok("Registration successful", null);
    }

    @PostMapping("/api/auth/login")
    ApiResponse<Profile> login(@Valid @RequestBody LoginRequest request, HttpServletRequest http) {
        var credentials = users.findCredentials(UserService.normalizeEmail(request.email()))
                .filter(c -> passwordEncoder.matches(request.password(), c.passwordHash()))
                .filter(c -> c.status().equals("ACTIVE"))
                .orElseThrow(() -> ApiException.unauthorized("Invalid email or password"));

        http.getSession(true);
        http.changeSessionId(); // prevents session fixation
        http.getSession().setAttribute(RbacInterceptor.SESSION_USER_ID, credentials.userId());
        return ApiResponse.ok("Login successful", profile(credentials.userId()));
    }

    @PostMapping("/api/auth/logout")
    ApiResponse<Void> logout(HttpServletRequest http) {
        HttpSession session = http.getSession(false);
        if (session != null) {
            session.invalidate();
        }
        return ApiResponse.ok("Logged out", null);
    }

    /** Public endpoint: returns null data when nobody is signed in. */
    @GetMapping("/api/auth/me")
    ApiResponse<Profile> me(HttpServletRequest http) {
        HttpSession session = http.getSession(false);
        if (session != null && session.getAttribute(RbacInterceptor.SESSION_USER_ID) instanceof Long userId
                && access.isActiveUser(userId)) {
            return ApiResponse.ok(profile(userId));
        }
        return ApiResponse.ok(null);
    }

    private Profile profile(long userId) {
        var user = userService.require(userId);
        return new Profile(userId, user.fullName(), user.email(),
                users.roles(userId).stream().map(UserRepository.RoleRef::roleCode).toList(),
                access.userPermissions(userId));
    }
}
