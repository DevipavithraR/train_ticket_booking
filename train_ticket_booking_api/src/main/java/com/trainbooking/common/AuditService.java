package com.trainbooking.common;

import java.time.OffsetDateTime;
import java.util.List;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

@Service
public class AuditService {

    public record AuditEntry(long auditId, String userEmail, String action, String entityType,
                             Long entityId, String oldValue, String newValue, OffsetDateTime createdAt) {
    }

    private final JdbcClient jdbc;

    public AuditService(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public void record(Long userId, String action, String entityType, Long entityId,
                       String oldValue, String newValue) {
        jdbc.sql("""
                INSERT INTO security_audit_logs (user_id, action, entity_type, entity_id, old_value, new_value, ip_address)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """)
                .params(userId, action, entityType, entityId, oldValue, newValue, clientAddress())
                .update();
    }

    public List<AuditEntry> latest() {
        return jdbc.sql("""
                SELECT a.audit_id, u.email AS user_email, a.action, a.entity_type, a.entity_id,
                       a.old_value, a.new_value, a.created_at
                FROM security_audit_logs a
                LEFT JOIN users u ON u.user_id = a.user_id
                ORDER BY a.audit_id DESC
                LIMIT 200
                """).query(AuditEntry.class).list();
    }

    private static String clientAddress() {
        var attributes = RequestContextHolder.getRequestAttributes();
        return attributes instanceof ServletRequestAttributes servlet ? servlet.getRequest().getRemoteAddr() : null;
    }
}
