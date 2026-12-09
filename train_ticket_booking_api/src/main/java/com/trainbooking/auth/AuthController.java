package com.trainbooking.auth;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.OffsetDateTime;
import java.util.HexFormat;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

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

    record ForgotRequest(@NotBlank @Email String email) {
    }

    record ResetRequest(@NotBlank String token, @NotBlank @Size(min = 8, max = 72) String password) {
    }

    private static final Logger log = LoggerFactory.getLogger(AuthController.class);
    private final String dummyHash;

    private final boolean exposeResetToken;
    private final SecureRandom random = new SecureRandom();
    private final UserService userService;
    private final UserRepository users;
    private final AccessRepository access;
    private final PasswordEncoder passwordEncoder;

    public AuthController(UserService userService, UserRepository users, AccessRepository access,
                          PasswordEncoder passwordEncoder,
                          @org.springframework.beans.factory.annotation.Value("${app.dev.expose-reset-token:false}") boolean exposeResetToken) {
        this.exposeResetToken = exposeResetToken;
        this.dummyHash = passwordEncoder.encode("not-a-real-password");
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
        var found = users.findCredentials(UserService.normalizeEmail(request.email()));
        if (found.isPresent() && users.lockedUntil(found.get().userId()).isPresent()) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "Too many failed attempts, try again in a few minutes");
        }
        // The hash is always checked against something, so timing does not reveal whether the email exists.
        boolean passwordOk = passwordEncoder.matches(request.password(),
                found.map(UserRepository.Credentials::passwordHash).orElse(dummyHash));
        if (found.isPresent() && !passwordOk) {
            users.recordFailedLogin(found.get().userId());
        }
        var credentials = found.filter(c -> passwordOk).filter(c -> c.status().equals("ACTIVE"))
                .orElseThrow(() -> ApiException.unauthorized("Invalid email or password"));
        users.clearFailedLogins(credentials.userId());

        http.getSession(true);
        http.changeSessionId(); // prevents session fixation
        http.getSession().setAttribute(RbacInterceptor.SESSION_USER_ID, credentials.userId());
        return ApiResponse.ok("Login successful", profile(credentials.userId()));
    }

    /** Always answers the same way, so it cannot be used to discover which emails are registered. */
    @PostMapping("/api/auth/forgot-password")
    ApiResponse<String> forgot(@Valid @RequestBody ForgotRequest request) {
        String message = "If that email is registered, a reset link has been sent";
        var user = users.findCredentials(UserService.normalizeEmail(request.email()));
        if (user.isEmpty()) {
            return ApiResponse.ok(message, null);
        }
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        String token = HexFormat.of().formatHex(bytes);
        users.saveResetToken(sha256(token), user.get().userId(), OffsetDateTime.now().plusMinutes(30));
        log.info("EMAIL password reset requested for user {}", user.get().userId());   // token is never logged
        return ApiResponse.ok(message, exposeResetToken ? token : null);
    }

    @PostMapping("/api/auth/reset-password")
    ApiResponse<Void> reset(@Valid @RequestBody ResetRequest request) {
        long userId = users.consumeResetToken(sha256(request.token()))
                .orElseThrow(() -> ApiException.badRequest("This reset link is invalid or has expired"));
        users.updatePassword(userId, passwordEncoder.encode(request.password()));
        return ApiResponse.ok("Password updated, you can sign in now", null);
    }

    private static String sha256(String value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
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
