package com.trainbooking.user;

import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.trainbooking.auth.AuthController.RegisterRequest;
import com.trainbooking.common.ApiResponse;
import com.trainbooking.security.CurrentUser;

@RestController
public class UserController {

    record StatusRequest(@NotNull @Pattern(regexp = "ACTIVE|INACTIVE|BLOCKED") String status) {
    }

    record RoleRequest(@NotNull Long roleId) {
    }

    record StationsRequest(@NotNull List<@NotNull Long> stationIds) {
    }

    private final UserService service;
    private final UserRepository users;

    public UserController(UserService service, UserRepository users) {
        this.service = service;
        this.users = users;
    }

    @GetMapping("/api/users")
    ApiResponse<List<UserRepository.UserRow>> list() {
        return ApiResponse.ok(users.findAll());
    }

    @PostMapping("/api/users")
    @ResponseStatus(HttpStatus.CREATED)
    ApiResponse<Long> create(@Valid @RequestBody RegisterRequest request) {
        return ApiResponse.ok("User created",
                service.register(request.fullName(), request.email(), request.phone(), request.password()));
    }

    @PutMapping("/api/users/{id}/status")
    ApiResponse<Void> status(CurrentUser caller, @PathVariable long id, @Valid @RequestBody StatusRequest request) {
        service.changeStatus(caller, id, request.status());
        return ApiResponse.ok("Status updated", null);
    }

    @GetMapping("/api/users/{id}/roles")
    ApiResponse<List<UserRepository.RoleRef>> roles(@PathVariable long id) {
        service.require(id);
        return ApiResponse.ok(users.roles(id));
    }

    @PostMapping("/api/users/{id}/roles")
    ApiResponse<Void> assignRole(CurrentUser caller, @PathVariable long id, @Valid @RequestBody RoleRequest request) {
        service.assignRole(caller, id, request.roleId());
        return ApiResponse.ok("Role assigned", null);
    }

    @DeleteMapping("/api/users/{id}/roles/{roleId}")
    ApiResponse<Void> removeRole(CurrentUser caller, @PathVariable long id, @PathVariable long roleId) {
        service.removeRole(caller, id, roleId);
        return ApiResponse.ok("Role removed", null);
    }

    @GetMapping("/api/users/{id}/stations")
    ApiResponse<List<Long>> stations(@PathVariable long id) {
        service.require(id);
        return ApiResponse.ok(users.stationIds(id));
    }

    @PutMapping("/api/users/{id}/stations")
    ApiResponse<Void> assignStations(CurrentUser caller, @PathVariable long id,
                                     @Valid @RequestBody StationsRequest request) {
        service.assignStations(caller, id, request.stationIds());
        return ApiResponse.ok("Stations assigned", null);
    }
}
