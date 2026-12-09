package com.trainbooking.user;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class UserRepository {

    public record Credentials(long userId, String passwordHash, String status) {
    }

    public record UserRow(long userId, String fullName, String email, String phone, String status,
                          OffsetDateTime createdAt) {
    }

    public record RoleRef(long roleId, String roleCode, String roleName) {
    }

    private static final String SELECT_USER =
            "SELECT user_id, full_name, email, phone, status, created_at FROM users ";

    private final JdbcClient jdbc;

    public UserRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public Optional<Credentials> findCredentials(String email) {
        return jdbc.sql("SELECT user_id, password_hash, status FROM users WHERE email = ?")
                .param(email).query(Credentials.class).optional();
    }

    public boolean emailExists(String email) {
        return jdbc.sql("SELECT EXISTS (SELECT 1 FROM users WHERE email = ?)")
                .param(email).query(Boolean.class).single();
    }

    public long insert(String fullName, String email, String phone, String passwordHash) {
        return jdbc.sql("INSERT INTO users (full_name, email, phone, password_hash) VALUES (?, ?, ?, ?) RETURNING user_id")
                .params(fullName, email, phone, passwordHash).query(Long.class).single();
    }

    public Optional<UserRow> find(long userId) {
        return jdbc.sql(SELECT_USER + "WHERE user_id = ?").param(userId).query(UserRow.class).optional();
    }

    public List<UserRow> findAll() {
        return jdbc.sql(SELECT_USER + "ORDER BY user_id").query(UserRow.class).list();
    }

    public void updateStatus(long userId, String status) {
        jdbc.sql("UPDATE users SET status = ? WHERE user_id = ?").params(status, userId).update();
    }

    public List<RoleRef> roles(long userId) {
        return jdbc.sql("""
                SELECT r.role_id, r.role_code, r.role_name
                FROM user_roles ur JOIN roles r ON r.role_id = ur.role_id
                WHERE ur.user_id = ?
                ORDER BY r.role_code
                """).param(userId).query(RoleRef.class).list();
    }

    public void addRole(long userId, long roleId, Long assignedBy) {
        jdbc.sql("INSERT INTO user_roles (user_id, role_id, assigned_by) VALUES (?, ?, ?)")
                .params(userId, roleId, assignedBy).update();
    }

    public int removeRole(long userId, long roleId) {
        return jdbc.sql("DELETE FROM user_roles WHERE user_id = ? AND role_id = ?")
                .params(userId, roleId).update();
    }

    public void addDefaultRoles(long userId) {
        jdbc.sql("INSERT INTO user_roles (user_id, role_id) SELECT ?, role_id FROM roles WHERE is_default AND status")
                .param(userId).update();
    }

    public Optional<Long> roleIdByCode(String roleCode) {
        return jdbc.sql("SELECT role_id FROM roles WHERE role_code = ?").param(roleCode).query(Long.class).optional();
    }

    public List<Long> stationIds(long userId) {
        return jdbc.sql("SELECT station_id FROM user_station_assignments WHERE user_id = ? ORDER BY station_id")
                .param(userId).query(Long.class).list();
    }

    public void replaceStations(long userId, List<Long> stationIds) {
        jdbc.sql("DELETE FROM user_station_assignments WHERE user_id = ?").param(userId).update();
        stationIds.stream().distinct().forEach(stationId ->
                jdbc.sql("INSERT INTO user_station_assignments (user_id, station_id) VALUES (?, ?)")
                        .params(userId, stationId).update());
    }

    // ---- login protection and password reset

    public Optional<OffsetDateTime> lockedUntil(long userId) {
        return jdbc.sql("SELECT locked_until FROM users WHERE user_id = ?").param(userId)
                .query(OffsetDateTime.class).optional().filter(t -> t.isAfter(OffsetDateTime.now()));
    }

    /** Counts a failed sign-in; the fifth in a row locks the account for 15 minutes. */
    public void recordFailedLogin(long userId) {
        jdbc.sql("""
                UPDATE users SET
                    locked_until = CASE WHEN failed_logins + 1 >= 5 THEN now() + interval '15 minutes' ELSE locked_until END,
                    failed_logins = CASE WHEN failed_logins + 1 >= 5 THEN 0 ELSE failed_logins + 1 END
                WHERE user_id = ?
                """).param(userId).update();
    }

    public void clearFailedLogins(long userId) {
        jdbc.sql("UPDATE users SET failed_logins = 0, locked_until = NULL WHERE user_id = ?").param(userId).update();
    }

    public void saveResetToken(String tokenHash, long userId, OffsetDateTime expiresAt) {
        jdbc.sql("INSERT INTO password_reset_tokens (token_hash, user_id, expires_at) VALUES (?, ?, ?)")
                .params(tokenHash, userId, expiresAt).update();
    }

    /** Marks the token used and returns its user, or empty when it is unknown, used or expired. */
    public Optional<Long> consumeResetToken(String tokenHash) {
        return jdbc.sql("""
                UPDATE password_reset_tokens SET used_at = now()
                WHERE token_hash = ? AND used_at IS NULL AND expires_at > now() RETURNING user_id
                """).param(tokenHash).query(Long.class).optional();
    }

    public void updatePassword(long userId, String passwordHash) {
        jdbc.sql("UPDATE users SET password_hash = ?, failed_logins = 0, locked_until = NULL WHERE user_id = ?")
                .params(passwordHash, userId).update();
    }
}
