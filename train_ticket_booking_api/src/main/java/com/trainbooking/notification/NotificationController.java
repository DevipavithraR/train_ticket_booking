package com.trainbooking.notification;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.trainbooking.common.ApiException;
import com.trainbooking.common.ApiResponse;
import com.trainbooking.security.CurrentUser;

@RestController
public class NotificationController {

    public record Notification(long notificationId, String eventType, String title, String body, String link,
                               OffsetDateTime readAt, OffsetDateTime createdAt) {
    }

    private final JdbcClient jdbc;

    public NotificationController(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** Newest first. Pass before=<id> for the next page (keyset pagination, stable under new inserts). */
    @GetMapping("/api/notifications")
    ApiResponse<Map<String, Object>> list(CurrentUser caller, @RequestParam(required = false) Long before,
                                          @RequestParam(defaultValue = "20") int size) {
        int limit = Math.max(1, Math.min(size, 50));
        List<Notification> items = jdbc.sql("""
                SELECT notification_id, event_type, title, body, link, read_at, created_at
                FROM notifications
                WHERE user_id = :user AND (CAST(:before AS bigint) IS NULL OR notification_id < :before)
                ORDER BY notification_id DESC LIMIT :limit
                """).param("user", caller.userId()).param("before", before).param("limit", limit)
                .query(Notification.class).list();
        long unread = jdbc.sql("SELECT count(*) FROM notifications WHERE user_id = ? AND read_at IS NULL")
                .param(caller.userId()).query(Long.class).single();
        Long next = items.size() == limit ? items.get(items.size() - 1).notificationId() : null;
        return ApiResponse.ok(Map.of("items", items, "unread", unread, "next", next == null ? "" : next));
    }

    @PostMapping("/api/notifications/{id}/read")
    ApiResponse<Void> read(CurrentUser caller, @PathVariable long id) {
        if (jdbc.sql("UPDATE notifications SET read_at = COALESCE(read_at, now()) WHERE notification_id = ? AND user_id = ?")
                .params(id, caller.userId()).update() == 0) {
            throw ApiException.notFound("Notification not found");
        }
        return ApiResponse.ok("Marked as read", null);
    }

    @PostMapping("/api/notifications/read-all")
    ApiResponse<Integer> readAll(CurrentUser caller) {
        return ApiResponse.ok(jdbc.sql("UPDATE notifications SET read_at = now() WHERE user_id = ? AND read_at IS NULL")
                .param(caller.userId()).update());
    }
}
