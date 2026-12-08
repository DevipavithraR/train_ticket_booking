package com.trainbooking.rbac;

import java.util.List;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.trainbooking.common.ApiException;
import com.trainbooking.common.AuditService;
import com.trainbooking.security.CurrentUser;

@Service
public class RbacService {

    private final RbacRepository rbac;
    private final PrivilegeGuard guard;
    private final AuditService audit;

    public RbacService(RbacRepository rbac, PrivilegeGuard guard, AuditService audit) {
        this.rbac = rbac;
        this.guard = guard;
        this.audit = audit;
    }

    public RbacRepository.Role requireRole(long roleId) {
        return rbac.role(roleId).orElseThrow(() -> ApiException.notFound("Role not found"));
    }

    public RbacRepository.Permission requirePermission(long permissionId) {
        return rbac.permission(permissionId).orElseThrow(() -> ApiException.notFound("Permission not found"));
    }

    @Transactional
    public long createRole(CurrentUser caller, String code, String name, String description) {
        long roleId = rbac.insertRole(code, name, description);
        audit.record(caller.userId(), "ROLE_CREATED", "ROLE", roleId, null, code);
        return roleId;
    }

    @Transactional
    public void updateRole(CurrentUser caller, long roleId, String name, String description, boolean status) {
        var before = requireRole(roleId);
        guard.requireCanManageRole(caller, roleId);
        rbac.updateRole(roleId, name, description, status);
        audit.record(caller.userId(), "ROLE_UPDATED", "ROLE", roleId,
                before.roleName() + " active=" + before.status(), name + " active=" + status);
    }

    @Transactional
    public void grant(CurrentUser caller, long roleId, List<Long> permissionIds) {
        requireRole(roleId);
        guard.requireCanManageRole(caller, roleId);
        var permissions = permissionIds.stream().distinct().map(this::requirePermission).toList();
        guard.requireHolds(caller, permissions.stream().map(RbacRepository.Permission::permissionCode).toList());
        for (var permission : permissions) {
            rbac.grant(roleId, permission.permissionId());
            audit.record(caller.userId(), "PERMISSION_ASSIGNED", "ROLE", roleId, null, permission.permissionCode());
        }
    }

    @Transactional
    public void revoke(CurrentUser caller, long roleId, long permissionId) {
        requireRole(roleId);
        guard.requireCanManageRole(caller, roleId);
        var permission = requirePermission(permissionId);
        if (rbac.revoke(roleId, permissionId) == 0) {
            throw ApiException.notFound("Role does not have this permission");
        }
        audit.record(caller.userId(), "ROLE_PERMISSION_REMOVED", "ROLE", roleId, permission.permissionCode(), null);
    }

    @Transactional
    public long createPermission(CurrentUser caller, String code, String name, String module, String description) {
        long id = rbac.insertPermission(code, name, module, description);
        audit.record(caller.userId(), "PERMISSION_CREATED", "PERMISSION", id, null, code);
        return id;
    }

    @Transactional
    public void updatePermission(CurrentUser caller, long permissionId, String name, String module,
                                 String description, boolean status) {
        var before = requirePermission(permissionId);
        guard.requireHolds(caller, List.of(before.permissionCode()));
        rbac.updatePermission(permissionId, name, module, description, status);
        audit.record(caller.userId(), "PERMISSION_UPDATED", "PERMISSION", permissionId,
                "active=" + before.status(), "active=" + status);
    }

    @Transactional
    public void updateApiRule(CurrentUser caller, long endpointId, boolean status, List<Long> permissionIds) {
        var rule = rbac.apiRules().stream().filter(r -> r.endpointId() == endpointId).findFirst()
                .orElseThrow(() -> ApiException.notFound("API rule not found"));
        if (rule.isPublic()) {
            throw ApiException.badRequest("Public endpoints cannot be changed here");
        }
        if (rule.urlPattern().startsWith("/api/endpoints")) {
            throw ApiException.badRequest("API rule management cannot be changed, to avoid locking everyone out");
        }
        var codes = permissionIds.stream().map(id -> requirePermission(id).permissionCode()).toList();
        guard.requireHolds(caller, codes);
        rbac.updateApiRule(endpointId, status, permissionIds);
        audit.record(caller.userId(), "API_RULE_UPDATED", "ENDPOINT", endpointId,
                "active=" + rule.status() + " permissions=" + rule.permissionIds(),
                "active=" + status + " permissions=" + permissionIds);
    }
}
