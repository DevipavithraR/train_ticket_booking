package com.trainbooking.user;

import java.util.List;
import java.util.Locale;

import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.trainbooking.common.ApiException;
import com.trainbooking.common.AuditService;
import com.trainbooking.rbac.PrivilegeGuard;
import com.trainbooking.security.CurrentUser;

@Service
public class UserService {

    private final UserRepository users;
    private final PasswordEncoder passwordEncoder;
    private final PrivilegeGuard guard;
    private final AuditService audit;

    public UserService(UserRepository users, PasswordEncoder passwordEncoder, PrivilegeGuard guard,
                       AuditService audit) {
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.guard = guard;
        this.audit = audit;
    }

    public static String normalizeEmail(String email) {
        return email.trim().toLowerCase(Locale.ROOT);
    }

    @Transactional
    public long register(String fullName, String email, String phone, String password) {
        String normalized = normalizeEmail(email);
        if (users.emailExists(normalized)) {
            throw ApiException.conflict("Email is already registered");
        }
        // BCrypt only reads the first 72 bytes.
        if (password.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > 72) {
            throw ApiException.badRequest("Password is too long");
        }
        long userId = users.insert(fullName.trim(), normalized,
                phone == null || phone.isBlank() ? null : phone.trim(), passwordEncoder.encode(password));
        users.addDefaultRoles(userId);
        return userId;
    }

    @Transactional
    public void changeStatus(CurrentUser caller, long userId, String status) {
        var user = require(userId);
        if (caller.userId() == userId) {
            throw ApiException.badRequest("You cannot change your own status");
        }
        guard.requireCanManageUser(caller, userId);
        users.updateStatus(userId, status);
        audit.record(caller.userId(), "USER_STATUS_CHANGED", "USER", userId, user.status(), status);
    }

    @Transactional
    public void assignRole(CurrentUser caller, long userId, long roleId) {
        require(userId);
        guard.requireActiveRole(roleId);
        guard.requireCanManageRole(caller, roleId);
        users.addRole(userId, roleId, caller.userId());
        audit.record(caller.userId(), "USER_ROLE_ASSIGNED", "USER", userId, null, "role " + roleId);
    }

    @Transactional
    public void removeRole(CurrentUser caller, long userId, long roleId) {
        require(userId);
        guard.requireCanManageRole(caller, roleId);
        if (users.removeRole(userId, roleId) == 0) {
            throw ApiException.notFound("User does not have this role");
        }
        audit.record(caller.userId(), "USER_ROLE_REMOVED", "USER", userId, "role " + roleId, null);
    }

    @Transactional
    public void assignStations(CurrentUser caller, long userId, List<Long> stationIds) {
        require(userId);
        guard.requireCanManageUser(caller, userId);
        String before = users.stationIds(userId).toString();
        users.replaceStations(userId, stationIds);
        audit.record(caller.userId(), "USER_STATIONS_ASSIGNED", "USER", userId, before, stationIds.toString());
    }

    public UserRepository.UserRow require(long userId) {
        return users.find(userId).orElseThrow(() -> ApiException.notFound("User not found"));
    }
}
