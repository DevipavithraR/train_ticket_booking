package com.trainbooking.security;

import java.util.Collections;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;

import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.HandlerMapping;

import com.trainbooking.common.ApiException;

/**
 * Database-driven authorisation, deny by default. The rule is looked up with the exact
 * mapping pattern Spring chose, so the rule always belongs to the handler that will run.
 */
@Component
public class RbacInterceptor implements HandlerInterceptor {

    public static final String SESSION_USER_ID = "userId";
    public static final String CURRENT_USER = "currentUser";

    private final AccessRepository access;

    public RbacInterceptor(AccessRepository access) {
        this.access = access;
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        Object pattern = request.getAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE);
        var endpoint = access.findEndpoint(request.getMethod(), String.valueOf(pattern))
                .filter(AccessRepository.Endpoint::status)
                .orElseThrow(() -> ApiException.notFound("API endpoint not registered"));
        if (endpoint.isPublic()) {
            return true;
        }

        HttpSession session = request.getSession(false);
        if (session == null || !(session.getAttribute(SESSION_USER_ID) instanceof Long userId)) {
            throw ApiException.unauthorized("Authentication required");
        }
        if (!access.isActiveUser(userId)) {
            session.invalidate();
            throw ApiException.unauthorized("Account is not active");
        }

        var permissions = access.userPermissions(userId);
        // An endpoint with no configured permission is denied because nothing can match it.
        if (Collections.disjoint(permissions, access.endpointPermissions(endpoint.endpointId()))) {
            throw ApiException.forbidden("Insufficient permissions");
        }
        request.setAttribute(CURRENT_USER, new CurrentUser(userId, permissions));
        return true;
    }
}
