package com.trainbooking.rbac;

import java.util.Collection;

import org.springframework.stereotype.Component;

import com.trainbooking.common.ApiException;
import com.trainbooking.security.CurrentUser;

/**
 * Stops privilege escalation without naming any role: callers may only hand out, change or take
 * away permissions that they hold themselves.
 */
@Component
public class PrivilegeGuard {

    private final RbacRepository rbac;

    public PrivilegeGuard(RbacRepository rbac) {
        this.rbac = rbac;
    }

    public void requireHolds(CurrentUser caller, Collection<String> permissionCodes) {
        if (!caller.permissions().containsAll(permissionCodes)) {
            throw ApiException.forbidden("This involves permissions you do not hold");
        }
    }

    public void requireCanManageRole(CurrentUser caller, long roleId) {
        requireHolds(caller, rbac.rolePermissions(roleId).stream()
                .map(RbacRepository.Permission::permissionCode).toList());
    }

    public void requireCanManageUser(CurrentUser caller, long userId) {
        requireHolds(caller, rbac.userGrantedCodes(userId));
    }

    public void requireActiveRole(long roleId) {
        if (rbac.role(roleId).filter(RbacRepository.Role::status).isEmpty()) {
            throw ApiException.badRequest("Role does not exist or is inactive");
        }
    }
}
