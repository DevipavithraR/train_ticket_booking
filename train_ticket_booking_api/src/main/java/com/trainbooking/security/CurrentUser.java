package com.trainbooking.security;

import java.util.Set;

/** The authenticated caller, with permissions read from the database for this request. */
public record CurrentUser(long userId, Set<String> permissions) {

    public boolean has(String permissionCode) {
        return permissions.contains(permissionCode);
    }
}
