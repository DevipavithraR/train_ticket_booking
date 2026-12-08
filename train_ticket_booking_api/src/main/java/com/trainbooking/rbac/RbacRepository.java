package com.trainbooking.rbac;

import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class RbacRepository {

    public record Role(long roleId, String roleCode, String roleName, String description,
                       boolean status, boolean isDefault) {
    }

    public record Permission(long permissionId, String permissionCode, String permissionName,
                             String moduleName, String description, boolean status) {
    }

    public record ApiRule(long endpointId, String endpointName, String httpMethod, String urlPattern,
                          boolean isPublic, boolean status, List<Long> permissionIds) {
    }

    private static final String SELECT_ROLE =
            "SELECT role_id, role_code, role_name, description, status, is_default FROM roles ";
    private static final String SELECT_PERMISSION =
            "SELECT p.permission_id, p.permission_code, p.permission_name, p.module_name, p.description, p.status FROM permissions p ";

    private final JdbcClient jdbc;

    public RbacRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    // ---- roles ----
    public List<Role> roles() {
        return jdbc.sql(SELECT_ROLE + "ORDER BY role_id").query(Role.class).list();
    }

    public Optional<Role> role(long roleId) {
        return jdbc.sql(SELECT_ROLE + "WHERE role_id = ?").param(roleId).query(Role.class).optional();
    }

    public long insertRole(String code, String name, String description) {
        return jdbc.sql("INSERT INTO roles (role_code, role_name, description) VALUES (?, ?, ?) RETURNING role_id")
                .params(code, name, description).query(Long.class).single();
    }

    public void updateRole(long roleId, String name, String description, boolean status) {
        jdbc.sql("UPDATE roles SET role_name = ?, description = ?, status = ? WHERE role_id = ?")
                .params(name, description, status, roleId).update();
    }

    // ---- permissions ----
    public List<Permission> permissions() {
        return jdbc.sql(SELECT_PERMISSION + "ORDER BY p.module_name, p.permission_code").query(Permission.class).list();
    }

    public Optional<Permission> permission(long permissionId) {
        return jdbc.sql(SELECT_PERMISSION + "WHERE p.permission_id = ?").param(permissionId)
                .query(Permission.class).optional();
    }

    public List<Permission> rolePermissions(long roleId) {
        return jdbc.sql(SELECT_PERMISSION + """
                JOIN role_permissions rp ON rp.permission_id = p.permission_id
                WHERE rp.role_id = ? ORDER BY p.permission_code
                """).param(roleId).query(Permission.class).list();
    }

    /** Includes permissions of disabled roles, so disabling cannot be used to get around the guard. */
    public Set<String> userGrantedCodes(long userId) {
        return new HashSet<>(jdbc.sql("""
                SELECT DISTINCT p.permission_code
                FROM user_roles ur
                JOIN role_permissions rp ON rp.role_id = ur.role_id
                JOIN permissions p ON p.permission_id = rp.permission_id
                WHERE ur.user_id = ?
                """).param(userId).query(String.class).list());
    }

    public long insertPermission(String code, String name, String module, String description) {
        return jdbc.sql("""
                INSERT INTO permissions (permission_code, permission_name, module_name, description)
                VALUES (?, ?, ?, ?) RETURNING permission_id
                """).params(code, name, module, description).query(Long.class).single();
    }

    public void updatePermission(long permissionId, String name, String module, String description, boolean status) {
        jdbc.sql("""
                UPDATE permissions SET permission_name = ?, module_name = ?, description = ?, status = ?
                WHERE permission_id = ?
                """).params(name, module, description, status, permissionId).update();
    }

    public void grant(long roleId, long permissionId) {
        jdbc.sql("INSERT INTO role_permissions (role_id, permission_id) VALUES (?, ?) ON CONFLICT DO NOTHING")
                .params(roleId, permissionId).update();
    }

    public int revoke(long roleId, long permissionId) {
        return jdbc.sql("DELETE FROM role_permissions WHERE role_id = ? AND permission_id = ?")
                .params(roleId, permissionId).update();
    }

    // ---- API rules ----
    public List<ApiRule> apiRules() {
        return jdbc.sql("""
                SELECT e.endpoint_id, e.endpoint_name, e.http_method, e.url_pattern, e.is_public, e.status,
                       COALESCE(string_agg(ap.permission_id::text, ','), '') AS ids
                FROM api_endpoints e
                LEFT JOIN api_permissions ap ON ap.endpoint_id = e.endpoint_id
                GROUP BY e.endpoint_id
                ORDER BY e.url_pattern, e.http_method
                """)
                .query((rs, row) -> new ApiRule(rs.getLong("endpoint_id"), rs.getString("endpoint_name"),
                        rs.getString("http_method"), rs.getString("url_pattern"), rs.getBoolean("is_public"),
                        rs.getBoolean("status"),
                        Arrays.stream(rs.getString("ids").split(",")).filter(s -> !s.isEmpty()).map(Long::valueOf).toList()))
                .list();
    }

    public void updateApiRule(long endpointId, boolean status, List<Long> permissionIds) {
        jdbc.sql("UPDATE api_endpoints SET status = ? WHERE endpoint_id = ?").params(status, endpointId).update();
        jdbc.sql("DELETE FROM api_permissions WHERE endpoint_id = ?").param(endpointId).update();
        permissionIds.stream().distinct().forEach(permissionId ->
                jdbc.sql("INSERT INTO api_permissions (endpoint_id, permission_id) VALUES (?, ?)")
                        .params(endpointId, permissionId).update());
    }
}
