package com.trainbooking;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.CookieManager;
import java.net.HttpCookie;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * End-to-end tests against a real PostgreSQL database. They write data, so point
 * TEST_DB_URL at a disposable database, never at one you care about.
 */
@EnabledIfEnvironmentVariable(named = "TEST_DB_URL", matches = ".+")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "spring.datasource.url=${TEST_DB_URL}",
        "spring.datasource.username=${TEST_DB_USERNAME:postgres}",
        "spring.datasource.password=${TEST_DB_PASSWORD:postgres}",
        "app.admin.email=admin@test.local",
        "app.admin.password=admin-test-password"
})
class ApiIntegrationTest {

    @LocalServerPort
    int port;
    @Autowired
    JdbcClient jdbc;
    @Autowired
    RequestMappingHandlerMapping requestMappingHandlerMapping;

    private final JsonMapper json = new JsonMapper();

    /** A browser-like client: keeps cookies and echoes the CSRF token. */
    private class Client {
        private final CookieManager cookies = new CookieManager();
        private final HttpClient http = HttpClient.newBuilder().cookieHandler(cookies).build();

        Reply send(String method, String path, String body, String... headers) {
            try {
                if (!method.equals("GET") && csrf() == null) {
                    send("GET", "/api/auth/me", null);
                }
                var builder = HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
                        .method(method, body == null
                                ? HttpRequest.BodyPublishers.noBody()
                                : HttpRequest.BodyPublishers.ofString(body))
                        .header("Content-Type", "application/json");
                if (csrf() != null) {
                    builder.header("X-XSRF-TOKEN", csrf());
                }
                if (headers.length > 0) {
                    builder.headers(headers);
                }
                var response = http.send(builder.build(), HttpResponse.BodyHandlers.ofString());
                return new Reply(response.statusCode(), json.readTree(response.body()));
            } catch (Exception e) {
                throw new IllegalStateException(e);
            }
        }

        private String csrf() {
            return cookies.getCookieStore().getCookies().stream().filter(c -> c.getName().equals("XSRF-TOKEN"))
                    .map(HttpCookie::getValue).findFirst().orElse(null);
        }
    }

    private record Reply(int status, JsonNode body) {
        JsonNode data() {
            return body.get("data");
        }
    }

    private Client login(String email, String password) {
        var client = new Client();
        assertThat(client.send("POST", "/api/auth/login",
                "{\"email\":\"%s\",\"password\":\"%s\"}".formatted(email, password)).status()).isEqualTo(200);
        return client;
    }

    private Client newCustomer() {
        String email = "c" + UUID.randomUUID() + "@test.local";
        String body = "{\"fullName\":\"Test\",\"email\":\"%s\",\"password\":\"password123\"}".formatted(email);
        assertThat(new Client().send("POST", "/api/auth/register", body).status()).isEqualTo(201);
        assertThat(new Client().send("POST", "/api/auth/register", body).status()).isEqualTo(409);
        return login(email, "password123");
    }

    private long station(String code) {
        return jdbc.sql("SELECT station_id FROM stations WHERE station_code = ?").param(code).query(Long.class).single();
    }

    /** A new two-stop-segment train with one seat in CC, so scarcity is easy to test. */
    private long oneSeatTrain(Client admin) {
        String body = """
                {"trainNumber":"%s","trainName":"Test","status":"ACTIVE",
                 "stops":[
                   {"stationId":%d,"departureTime":"10:00","dayOffset":0,"distanceKm":0},
                   {"stationId":%d,"arrivalTime":"12:00","departureTime":"12:05","dayOffset":0,"distanceKm":150},
                   {"stationId":%d,"arrivalTime":"15:00","dayOffset":0,"distanceKm":400}],
                 "coaches":[{"coachNumber":"C1","coachType":"CC","totalSeats":1}]}
                """.formatted(UUID.randomUUID().toString().substring(0, 8), station("MS"), station("VM"), station("MDU"));
        var created = admin.send("POST", "/api/trains", body);
        assertThat(created.status()).isEqualTo(201);
        long trainId = created.data().asLong();
        assertThat(admin.send("POST", "/api/trains/" + trainId + "/schedules", """
                {"startDate":"%s","endDate":"%s","operatingDays":["MON","TUE","WED","THU","FRI","SAT","SUN"]}
                """.formatted(LocalDate.now(), LocalDate.now().plusDays(30))).status()).isEqualTo(201);
        return trainId;
    }

    private Reply book(Client client, long trainId, String from, String to, String key) {
        return client.send("POST", "/api/bookings", """
                {"trainId":%d,"sourceStationId":%d,"destinationStationId":%d,"journeyDate":"%s","travelClass":"CC",
                 "passengers":[{"name":"P","age":30,"gender":"FEMALE"}]}
                """.formatted(trainId, station(from), station(to), LocalDate.now().plusDays(7)),
                "Idempotency-Key", key);
    }

    private static String key() {
        return UUID.randomUUID().toString();
    }

    @Test
    void everyControllerMappingHasAnApiRule() {
        var mappings = requestMappingHandlerMapping.getHandlerMethods().keySet().stream()
                .flatMap(info -> info.getPatternValues().stream().filter(p -> p.startsWith("/api/"))
                        .flatMap(p -> info.getMethodsCondition().getMethods().stream()
                                .map(RequestMethod::name).map(m -> m + " " + p)))
                .toList();
        List<String> rules = jdbc.sql("SELECT http_method || ' ' || url_pattern FROM api_endpoints")
                .query(String.class).list();
        assertThat(rules).containsExactlyInAnyOrderElementsOf(mappings);
    }

    @Test
    void permissionRevocationAppliesOnTheNextRequest() {
        var admin = login("admin@test.local", "admin-test-password");
        var customer = newCustomer();
        assertThat(new Client().send("GET", "/api/trains", null).status()).isEqualTo(401);
        assertThat(customer.send("GET", "/api/trains", null).status()).isEqualTo(200);
        assertThat(customer.send("GET", "/api/users", null).status()).isEqualTo(403);

        long role = jdbc.sql("SELECT role_id FROM roles WHERE role_code = 'CUSTOMER'").query(Long.class).single();
        long permission = jdbc.sql("SELECT permission_id FROM permissions WHERE permission_code = 'TRAIN_READ'")
                .query(Long.class).single();
        assertThat(admin.send("DELETE", "/api/roles/" + role + "/permissions/" + permission, null).status()).isEqualTo(200);
        try {
            assertThat(customer.send("GET", "/api/trains", null).status()).isEqualTo(403);
        } finally {
            admin.send("POST", "/api/roles/" + role + "/permissions", "{\"permissionIds\":[" + permission + "]}");
        }
        assertThat(customer.send("GET", "/api/trains", null).status()).isEqualTo(200);
    }

    @Test
    void onlyOneCustomerGetsTheLastSeatAndSegmentsAreReused() {
        var admin = login("admin@test.local", "admin-test-password");
        long train = oneSeatTrain(admin);
        var first = newCustomer();
        var second = newCustomer();

        var a = CompletableFuture.supplyAsync(() -> book(first, train, "MS", "VM", key()));
        var b = CompletableFuture.supplyAsync(() -> book(second, train, "MS", "VM", key()));
        assertThat(List.of(a.join().status(), b.join().status())).containsExactlyInAnyOrder(201, 409);

        // Same seat, non-overlapping segment.
        assertThat(book(second, train, "VM", "MDU", key()).status()).isEqualTo(201);
        // Overlapping both.
        assertThat(book(second, train, "MS", "MDU", key()).status()).isEqualTo(409);
    }

    @Test
    void paymentCancellationRefundAndOwnership() {
        var admin = login("admin@test.local", "admin-test-password");
        long train = oneSeatTrain(admin);
        var owner = newCustomer();
        var stranger = newCustomer();

        // A failed payment releases the seat.
        long failed = book(owner, train, "MS", "MDU", key()).data().get("booking").get("bookingId").asLong();
        var declined = owner.send("POST", "/api/bookings/" + failed + "/pay",
                "{\"method\":\"UPI\",\"simulateFailure\":true}");
        assertThat(declined.data().get("booking").get("bookingStatus").asString()).isEqualTo("FAILED");

        String key = key();
        long id = book(owner, train, "MS", "MDU", key).data().get("booking").get("bookingId").asLong();
        // A repeated request returns the same booking instead of a second one.
        assertThat(book(owner, train, "MS", "MDU", key).data().get("booking").get("bookingId").asLong()).isEqualTo(id);

        assertThat(stranger.send("GET", "/api/bookings/" + id, null).status()).isEqualTo(404);
        assertThat(stranger.send("POST", "/api/bookings/" + id + "/cancel", "{}").status()).isEqualTo(404);

        String pay = "{\"method\":\"CARD\"}";
        assertThat(owner.send("POST", "/api/bookings/" + id + "/pay", pay).data()
                .get("booking").get("bookingStatus").asString()).isEqualTo("CONFIRMED");
        assertThat(owner.send("POST", "/api/bookings/" + id + "/pay", pay).status()).isEqualTo(200);

        var cancelled = owner.send("POST", "/api/bookings/" + id + "/cancel", "{\"reason\":\"change of plan\"}");
        assertThat(cancelled.data().get("booking").get("refundStatus").asString()).isEqualTo("PENDING");
        assertThat(owner.send("POST", "/api/bookings/" + id + "/cancel", "{}").status()).isEqualTo(409);

        long refund = jdbc.sql("""
                SELECT rf.refund_id FROM refunds rf JOIN payments p ON p.payment_id = rf.payment_id
                WHERE p.booking_id = ?""").param(id).query(Long.class).single();
        assertThat(owner.send("POST", "/api/refunds/" + refund + "/process", null).status()).isEqualTo(403);
        assertThat(admin.send("POST", "/api/refunds/" + refund + "/process", null).status()).isEqualTo(200);
        assertThat(admin.send("POST", "/api/refunds/" + refund + "/process", null).status()).isEqualTo(409);

        // Every read endpoint answers for an administrator.
        for (String path : List.of("/api/stations", "/api/trains/" + train, "/api/fares", "/api/bookings",
                "/api/bookings/my", "/api/refunds", "/api/reports/summary", "/api/users", "/api/roles",
                "/api/permissions", "/api/endpoints", "/api/audit", "/api/trains/" + train + "/schedules",
                "/api/trains/search?source=" + station("MS") + "&destination=" + station("MDU")
                        + "&date=" + LocalDate.now().plusDays(2))) {
            assertThat(admin.send("GET", path, null).status()).as(path).isEqualTo(200);
        }
    }

    @Test
    void anAdministratorCannotEscalateToSuperAdministrator() {
        var superAdmin = login("admin@test.local", "admin-test-password");
        String email = "a" + UUID.randomUUID() + "@test.local";
        long userId = superAdmin.send("POST", "/api/users",
                "{\"fullName\":\"Ops\",\"email\":\"%s\",\"password\":\"password123\"}".formatted(email)).data().asLong();
        long adminRole = jdbc.sql("SELECT role_id FROM roles WHERE role_code = 'ADMIN'").query(Long.class).single();
        long superRole = jdbc.sql("SELECT role_id FROM roles WHERE role_code = 'SUPER_ADMIN'").query(Long.class).single();
        assertThat(superAdmin.send("POST", "/api/users/" + userId + "/roles", "{\"roleId\":" + adminRole + "}")
                .status()).isEqualTo(200);

        var admin = login(email, "password123");
        assertThat(admin.send("POST", "/api/users/" + userId + "/roles", "{\"roleId\":" + superRole + "}")
                .status()).isEqualTo(403);
        long manage = jdbc.sql("SELECT permission_id FROM permissions WHERE permission_code = 'ENDPOINT_MANAGE'")
                .query(Long.class).single();
        assertThat(admin.send("POST", "/api/roles/" + adminRole + "/permissions",
                "{\"permissionIds\":[" + manage + "]}").status()).isEqualTo(403);
    }
}
