package com.trainbooking.security;

import java.util.HashSet;
import java.util.Optional;
import java.util.Set;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Queries used to authorise every request. Nothing is cached, so revocation is immediate. */
@Repository
public class AccessRepository {

    public record Endpoint(long endpointId, boolean isPublic, boolean status) {
    }

    private final JdbcClient jdbc;

    public AccessRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public Optional<Endpoint> findEndpoint(String method, String urlPattern) {
        return jdbc.sql("SELECT endpoint_id, is_public, status FROM api_endpoints WHERE http_method = ? AND url_pattern = ?")
                .params(method, urlPattern)
                .query(Endpoint.class)
                .optional();
    }

    public boolean isActiveUser(long userId) {
        return jdbc.sql("SELECT EXISTS (SELECT 1 FROM users WHERE user_id = ? AND status = 'ACTIVE')")
                .param(userId)
                .query(Boolean.class)
                .single();
    }

    public Set<String> userPermissions(long userId) {
        return new HashSet<>(jdbc.sql("""
                SELECT DISTINCT p.permission_code
                FROM user_roles ur
                JOIN roles r ON r.role_id = ur.role_id AND r.status
                JOIN role_permissions rp ON rp.role_id = r.role_id
                JOIN permissions p ON p.permission_id = rp.permission_id AND p.status
                WHERE ur.user_id = ?
                """).param(userId).query(String.class).list());
    }

    public Set<String> endpointPermissions(long endpointId) {
        return new HashSet<>(jdbc.sql("""
                SELECT p.permission_code
                FROM api_permissions ap
                JOIN permissions p ON p.permission_id = ap.permission_id AND p.status
                WHERE ap.endpoint_id = ?
                """).param(endpointId).query(String.class).list());
    }
}
