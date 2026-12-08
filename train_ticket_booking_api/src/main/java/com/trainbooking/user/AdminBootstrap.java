package com.trainbooking.user;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Creates the first administrator from environment variables, so no password lives in the code. */
@Component
public class AdminBootstrap implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(AdminBootstrap.class);

    private final UserService service;
    private final UserRepository users;
    private final String email;
    private final String password;
    private final String roleCode;

    public AdminBootstrap(UserService service, UserRepository users,
                          @Value("${app.admin.email}") String email,
                          @Value("${app.admin.password}") String password,
                          @Value("${app.admin.role}") String roleCode) {
        this.service = service;
        this.users = users;
        this.email = email;
        this.password = password;
        this.roleCode = roleCode;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        if (email.isBlank() || password.isBlank() || users.emailExists(UserService.normalizeEmail(email))) {
            return;
        }
        long userId = service.register("Administrator", email, null, password);
        users.roleIdByCode(roleCode).ifPresent(roleId -> users.addRole(userId, roleId, null));
        log.info("Created administrator account");
    }
}
