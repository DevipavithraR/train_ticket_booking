package com.trainbooking.outbox;

import java.util.List;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

import com.trainbooking.common.ApiException;
import com.trainbooking.common.ApiResponse;
import com.trainbooking.common.AuditService;
import com.trainbooking.security.CurrentUser;

@RestController
public class OutboxController {

    private final OutboxService outbox;
    private final AuditService audit;

    public OutboxController(OutboxService outbox, AuditService audit) {
        this.outbox = outbox;
        this.audit = audit;
    }

    @GetMapping("/api/outbox")
    ApiResponse<List<OutboxService.Event>> failed() {
        return ApiResponse.ok(outbox.deadOrFailing());
    }

    @PostMapping("/api/outbox/{id}/replay")
    ApiResponse<Void> replay(CurrentUser caller, @PathVariable long id) {
        if (!outbox.replay(id)) {
            throw ApiException.conflict("Only dead events can be replayed");
        }
        audit.record(caller.userId(), "OUTBOX_REPLAYED", "OUTBOX_EVENT", id, "DEAD", "PENDING");
        return ApiResponse.ok("Event queued for another attempt", null);
    }
}
