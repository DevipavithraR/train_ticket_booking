package com.trainbooking.rbac;

import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.trainbooking.common.ApiResponse;
import com.trainbooking.common.AuditService;
import com.trainbooking.security.CurrentUser;

@RestController
public class RbacController {

    private static final String CODE = "^[A-Z][A-Z0-9_]*$";

    record NewRole(@NotNull @Pattern(regexp = CODE) @Size(max = 50) String roleCode,
                   @NotBlank @Size(max = 100) String roleName, @Size(max = 255) String description) {
    }

    record RoleChange(@NotBlank @Size(max = 100) String roleName, @Size(max = 255) String description,
                      boolean status) {
    }

    record NewPermission(@NotNull @Pattern(regexp = CODE) @Size(max = 100) String permissionCode,
                         @NotBlank @Size(max = 150) String permissionName,
                         @NotBlank @Size(max = 100) String moduleName, @Size(max = 255) String description) {
    }

    record PermissionChange(@NotBlank @Size(max = 150) String permissionName,
                            @NotBlank @Size(max = 100) String moduleName,
                            @Size(max = 255) String description, boolean status) {
    }

    record Grant(@NotEmpty List<@NotNull Long> permissionIds) {
    }

    record RuleChange(boolean status, @NotNull List<@NotNull Long> permissionIds) {
    }

    private final RbacService service;
    private final RbacRepository rbac;
    private final AuditService audit;

    public RbacController(RbacService service, RbacRepository rbac, AuditService audit) {
        this.service = service;
        this.rbac = rbac;
        this.audit = audit;
    }

    @GetMapping("/api/roles")
    ApiResponse<List<RbacRepository.Role>> roles() {
        return ApiResponse.ok(rbac.roles());
    }

    @GetMapping("/api/roles/{id}")
    ApiResponse<RbacRepository.Role> role(@PathVariable long id) {
        return ApiResponse.ok(service.requireRole(id));
    }

    @PostMapping("/api/roles")
    @ResponseStatus(HttpStatus.CREATED)
    ApiResponse<Long> createRole(CurrentUser caller, @Valid @RequestBody NewRole request) {
        return ApiResponse.ok("Role created",
                service.createRole(caller, request.roleCode(), request.roleName(), request.description()));
    }

    @PutMapping("/api/roles/{id}")
    ApiResponse<Void> updateRole(CurrentUser caller, @PathVariable long id, @Valid @RequestBody RoleChange request) {
        service.updateRole(caller, id, request.roleName(), request.description(), request.status());
        return ApiResponse.ok("Role updated", null);
    }

    @DeleteMapping("/api/roles/{id}")
    ApiResponse<Void> deactivateRole(CurrentUser caller, @PathVariable long id) {
        var role = service.requireRole(id);
        service.updateRole(caller, id, role.roleName(), role.description(), false);
        return ApiResponse.ok("Role deactivated", null);
    }

    @GetMapping("/api/roles/{id}/permissions")
    ApiResponse<List<RbacRepository.Permission>> rolePermissions(@PathVariable long id) {
        service.requireRole(id);
        return ApiResponse.ok(rbac.rolePermissions(id));
    }

    @PostMapping("/api/roles/{id}/permissions")
    ApiResponse<Void> grant(CurrentUser caller, @PathVariable long id, @Valid @RequestBody Grant request) {
        service.grant(caller, id, request.permissionIds());
        return ApiResponse.ok("Permissions assigned", null);
    }

    @DeleteMapping("/api/roles/{id}/permissions/{permissionId}")
    ApiResponse<Void> revoke(CurrentUser caller, @PathVariable long id, @PathVariable long permissionId) {
        service.revoke(caller, id, permissionId);
        return ApiResponse.ok("Permission removed", null);
    }

    @GetMapping("/api/permissions")
    ApiResponse<List<RbacRepository.Permission>> permissions() {
        return ApiResponse.ok(rbac.permissions());
    }

    @PostMapping("/api/permissions")
    @ResponseStatus(HttpStatus.CREATED)
    ApiResponse<Long> createPermission(CurrentUser caller, @Valid @RequestBody NewPermission request) {
        return ApiResponse.ok("Permission created", service.createPermission(caller, request.permissionCode(),
                request.permissionName(), request.moduleName(), request.description()));
    }

    @PutMapping("/api/permissions/{id}")
    ApiResponse<Void> updatePermission(CurrentUser caller, @PathVariable long id,
                                       @Valid @RequestBody PermissionChange request) {
        service.updatePermission(caller, id, request.permissionName(), request.moduleName(),
                request.description(), request.status());
        return ApiResponse.ok("Permission updated", null);
    }

    @DeleteMapping("/api/permissions/{id}")
    ApiResponse<Void> deactivatePermission(CurrentUser caller, @PathVariable long id) {
        var p = service.requirePermission(id);
        service.updatePermission(caller, id, p.permissionName(), p.moduleName(), p.description(), false);
        return ApiResponse.ok("Permission deactivated", null);
    }

    @GetMapping("/api/endpoints")
    ApiResponse<List<RbacRepository.ApiRule>> apiRules() {
        return ApiResponse.ok(rbac.apiRules());
    }

    @PutMapping("/api/endpoints/{id}")
    ApiResponse<Void> updateApiRule(CurrentUser caller, @PathVariable long id, @Valid @RequestBody RuleChange request) {
        service.updateApiRule(caller, id, request.status(), request.permissionIds());
        return ApiResponse.ok("API rule updated", null);
    }

    @GetMapping("/api/audit")
    ApiResponse<List<AuditService.AuditEntry>> audit() {
        return ApiResponse.ok(audit.latest());
    }
}
