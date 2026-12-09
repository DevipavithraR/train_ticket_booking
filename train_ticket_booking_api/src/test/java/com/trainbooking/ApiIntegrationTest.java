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
        "app.admin.password=admin-test-password",
        "app.rate-limit.auth-capacity=100000",
        "app.rate-limit.write-capacity=100000",
        "app.dev.expose-reset-token=true"
})
class ApiIntegrationTest {

    @LocalServerPort
    int port;
    @Autowired
    JdbcClient jdbc;
    @Autowired
    com.trainbooking.outbox.OutboxProcessor outbox;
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
                String text = response.body();
                // The CSV export is the one non-JSON response.
                return new Reply(response.statusCode(), json.readTree(text.startsWith("{") ? text : "{}"));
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
        return seatsTrain(admin, 1);
    }

    private Reply pay(Client client, long bookingId, boolean fail) {
        return client.send("POST", "/api/payments/initiate",
                "{\"bookingId\":%d,\"method\":\"UPI\",\"simulateFailure\":%s}".formatted(bookingId, fail));
    }

    private long seatsTrain(Client admin, int seats) {
        String body = """
                {"trainNumber":"%s","trainName":"Test","status":"ACTIVE",
                 "stops":[
                   {"stationId":%d,"departureTime":"10:00","dayOffset":0,"distanceKm":0},
                   {"stationId":%d,"arrivalTime":"12:00","departureTime":"12:05","dayOffset":0,"distanceKm":150},
                   {"stationId":%d,"arrivalTime":"15:00","dayOffset":0,"distanceKm":400}],
                 "coaches":[{"coachNumber":"C1","coachType":"CC","totalSeats":%d}]}
                """.formatted(UUID.randomUUID().toString().substring(0, 8), station("MS"), station("VM"), station("MDU"), seats);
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
        var declined = pay(owner, failed, true);
        assertThat(declined.data().get("booking").get("bookingStatus").asString()).isEqualTo("FAILED");

        String key = key();
        long id = book(owner, train, "MS", "MDU", key).data().get("booking").get("bookingId").asLong();
        // A repeated request returns the same booking instead of a second one.
        assertThat(book(owner, train, "MS", "MDU", key).data().get("booking").get("bookingId").asLong()).isEqualTo(id);

        assertThat(stranger.send("GET", "/api/bookings/" + id, null).status()).isEqualTo(404);
        assertThat(stranger.send("POST", "/api/bookings/" + id + "/cancel", "{}").status()).isEqualTo(404);

        assertThat(pay(owner, id, false).data().get("booking").get("bookingStatus").asString()).isEqualTo("CONFIRMED");
        assertThat(pay(owner, id, false).status()).isEqualTo(200);
        assertThat(stranger.send("POST", "/api/payments/initiate",
                "{\"bookingId\":%d,\"method\":\"UPI\"}".formatted(id)).status()).isEqualTo(404);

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

    // ------------------------------------------------------------------ new platform behaviour

    private long bookingId(Reply reply) {
        return reply.data().get("booking").get("bookingId").asLong();
    }

    private String status(Reply reply) {
        return reply.data().get("booking").get("bookingStatus").asString();
    }

    @Test
    void hundredConcurrentRequestsNeverOversellAndInventoryStaysConsistent() throws Exception {
        var admin = login("admin@test.local", "admin-test-password");
        long train = seatsTrain(admin, 10);
        List<Client> customers = new java.util.ArrayList<>();
        for (int i = 0; i < 20; i++) {
            customers.add(newCustomer());
        }
        var pool = java.util.concurrent.Executors.newFixedThreadPool(32);
        try {
            List<CompletableFuture<Integer>> calls = new java.util.ArrayList<>();
            for (int i = 0; i < 100; i++) {
                var customer = customers.get(i % customers.size());
                calls.add(CompletableFuture.supplyAsync(() -> book(customer, train, "MS", "MDU", key()).status(), pool));
            }
            var statuses = calls.stream().map(CompletableFuture::join).toList();
            assertThat(statuses.stream().filter(x -> x == 201).count()).isEqualTo(10);
            assertThat(statuses.stream().filter(x -> x == 409).count()).isEqualTo(90);
        } finally {
            pool.shutdown();
        }
        long active = jdbc.sql("""
                SELECT count(*) FROM seat_allocations a JOIN train_runs r ON r.train_run_id = a.train_run_id
                WHERE r.train_id = ? AND a.status = 'ACTIVE'""").param(train).query(Long.class).single();
        long distinctSeats = jdbc.sql("""
                SELECT count(DISTINCT a.seat_id) FROM seat_allocations a JOIN train_runs r ON r.train_run_id = a.train_run_id
                WHERE r.train_id = ? AND a.status = 'ACTIVE'""").param(train).query(Long.class).single();
        assertThat(active).isEqualTo(10);
        assertThat(distinctSeats).isEqualTo(10);
        // The stored bitmask equals the union of the active allocations.
        long mismatches = jdbc.sql("""
                SELECT count(*) FROM seat_inventory i JOIN train_runs r ON r.train_run_id = i.train_run_id
                WHERE r.train_id = ? AND i.occupied_segments <>
                  COALESCE((SELECT bit_or(a.segment_mask) FROM seat_allocations a
                            WHERE a.train_run_id = i.train_run_id AND a.seat_id = i.seat_id AND a.status = 'ACTIVE'), 0)
                """).param(train).query(Long.class).single();
        assertThat(mismatches).isZero();
    }

    @Test
    void waitlistPromotionPartialCancellationAndNotifications() {
        var admin = login("admin@test.local", "admin-test-password");
        long train = oneSeatTrain(admin);
        var first = newCustomer();
        var second = newCustomer();

        long holder = bookingId(book(first, train, "MS", "MDU", key()));
        // Full class: without the flag it is refused, with it the booking waits.
        assertThat(book(second, train, "MS", "MDU", key()).status()).isEqualTo(409);
        var waiting = second.send("POST", "/api/bookings", """
                {"trainId":%d,"sourceStationId":%d,"destinationStationId":%d,"journeyDate":"%s","travelClass":"CC",
                 "allowWaitlist":true,"passengers":[{"name":"W","age":30,"gender":"MALE"}]}
                """.formatted(train, station("MS"), station("MDU"), LocalDate.now().plusDays(7)),
                "Idempotency-Key", key());
        assertThat(waiting.status()).isEqualTo(201);
        assertThat(status(waiting)).isEqualTo("WAITLISTED");
        assertThat(waiting.data().get("booking").get("waitlistPosition").asInt()).isEqualTo(1);
        long waitingId = bookingId(waiting);
        assertThat(pay(second, waitingId, false).status()).isEqualTo(409);   // cannot pay before a seat exists

        // Cancelling the holder promotes the waiting booking, which can then be paid.
        assertThat(first.send("POST", "/api/bookings/" + holder + "/cancel", "{}").status()).isEqualTo(200);
        assertThat(status(second.send("GET", "/api/bookings/" + waitingId, null)))
                .isEqualTo("PENDING");
        assertThat(status(pay(second, waitingId, false))).isEqualTo("CONFIRMED");

        // Partial cancellation of a two-passenger booking.
        long big = seatsTrain(admin, 4);
        var customer = newCustomer();
        var two = customer.send("POST", "/api/bookings", """
                {"trainId":%d,"sourceStationId":%d,"destinationStationId":%d,"journeyDate":"%s","travelClass":"CC",
                 "passengers":[{"name":"A","age":30,"gender":"MALE"},{"name":"B","age":31,"gender":"FEMALE"}]}
                """.formatted(big, station("MS"), station("MDU"), LocalDate.now().plusDays(7)),
                "Idempotency-Key", key());
        assertThat(two.status()).as(two.body().toString()).isEqualTo(201);
        long twoId = bookingId(two);
        var paid = pay(customer, twoId, false);
        assertThat(paid.status()).as(paid.body().toString()).isEqualTo(200);
        long firstPassenger = two.data().get("passengers").get(0).get("passengerId").asLong();
        var partial = customer.send("POST", "/api/bookings/" + twoId + "/cancel",
                "{\"passengerIds\":[%d]}".formatted(firstPassenger));
        assertThat(partial.status()).as(partial.body().toString()).isEqualTo(200);
        assertThat(status(partial)).isEqualTo("PARTIALLY_CANCELLED");
        assertThat(customer.send("POST", "/api/bookings/" + twoId + "/cancel",
                "{\"passengerIds\":[%d]}".formatted(firstPassenger)).status()).isEqualTo(400);
        assertThat(customer.send("POST", "/api/bookings/" + twoId + "/cancel", "{}").status()).isEqualTo(200);

        // Events become notifications, and nobody else can read or mark them.
        outbox.process();
        var notes = customer.send("GET", "/api/notifications", null);
        assertThat(notes.status()).isEqualTo(200);
        assertThat(notes.data().get("items").size()).isGreaterThanOrEqualTo(2);
        long noteId = notes.data().get("items").get(0).get("notificationId").asLong();
        assertThat(second.send("POST", "/api/notifications/" + noteId + "/read", null).status()).isEqualTo(404);
        assertThat(customer.send("POST", "/api/notifications/" + noteId + "/read", null).status()).isEqualTo(200);
        assertThat(customer.send("GET", "/api/bookings/" + twoId + "/tracking", null).data().size()).isGreaterThan(2);
    }

    @Test
    void webhookIsSignedAndIdempotent() throws Exception {
        var admin = login("admin@test.local", "admin-test-password");
        long train = oneSeatTrain(admin);
        var customer = newCustomer();
        long id = bookingId(book(customer, train, "MS", "MDU", key()));
        String reference = jdbc.sql("SELECT transaction_reference FROM payments WHERE booking_id = ?").param(id)
                .query(String.class).single();
        String body = "{\"eventId\":\"evt-%s\",\"reference\":\"%s\",\"status\":\"SUCCEEDED\"}".formatted(UUID.randomUUID(), reference);

        assertThat(rawWebhook(body, "00").statusCode()).isEqualTo(401);
        assertThat(rawWebhook(body, null).statusCode()).isEqualTo(401);
        String signature = sign(body);
        assertThat(rawWebhook(body, signature).statusCode()).isEqualTo(200);
        assertThat(rawWebhook(body, signature).statusCode()).isEqualTo(200);   // replay: acknowledged, no second effect
        assertThat(jdbc.sql("SELECT booking_status FROM bookings WHERE booking_id = ?").param(id).query(String.class).single())
                .isEqualTo("CONFIRMED");
        assertThat(jdbc.sql("SELECT count(*) FROM payment_events WHERE payment_id = (SELECT payment_id FROM payments WHERE booking_id = ?)")
                .param(id).query(Long.class).single()).isEqualTo(1);
    }

    private static String sign(String body) throws Exception {
        var mac = javax.crypto.Mac.getInstance("HmacSHA256");
        mac.init(new javax.crypto.spec.SecretKeySpec("dev-only-webhook-secret".getBytes(), "HmacSHA256"));
        return java.util.HexFormat.of().formatHex(mac.doFinal(body.getBytes()));
    }

    private HttpResponse<String> rawWebhook(String body, String signature) throws Exception {
        var builder = HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/payments/webhook"))
                .header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString(body));
        if (signature != null) {
            builder.header("X-Signature", signature);
        }
        return HttpClient.newHttpClient().send(builder.build(), HttpResponse.BodyHandlers.ofString());
    }

    @Test
    void trainCancellationRefundsEveryoneAndFreesSeats() {
        var admin = login("admin@test.local", "admin-test-password");
        long train = oneSeatTrain(admin);
        var customer = newCustomer();
        long id = bookingId(book(customer, train, "MS", "MDU", key()));
        pay(customer, id, false);
        var cancel = admin.send("POST", "/api/runs/cancel", "{\"trainId\":%d,\"journeyDate\":\"%s\"}"
                .formatted(train, LocalDate.now().plusDays(7)));
        assertThat(cancel.status()).isEqualTo(200);
        assertThat(jdbc.sql("SELECT booking_status FROM bookings WHERE booking_id = ?").param(id).query(String.class).single())
                .isEqualTo("CANCELLED");
        assertThat(jdbc.sql("SELECT refund_amount FROM refunds rf JOIN payments p ON p.payment_id = rf.payment_id WHERE p.booking_id = ?")
                .param(id).query(java.math.BigDecimal.class).single()).isEqualByComparingTo(
                jdbc.sql("SELECT total_fare FROM bookings WHERE booking_id = ?").param(id).query(java.math.BigDecimal.class).single());
        assertThat(book(customer, train, "MS", "MDU", key()).status()).isEqualTo(400);   // a cancelled run is no longer offered
        assertThat(customer.send("POST", "/api/runs/cancel", "{}").status()).isEqualTo(403);
    }

    @Test
    void profileDataIsPrivateAndPasswordResetWorks() {
        var alice = newCustomer();
        var bob = newCustomer();
        long saved = alice.send("POST", "/api/profile/passengers",
                "{\"name\":\"Kid\",\"age\":8,\"gender\":\"MALE\"}").data().asLong();
        assertThat(bob.send("DELETE", "/api/profile/passengers/" + saved, null).status()).isEqualTo(404);
        assertThat(bob.send("GET", "/api/profile/passengers", null).data().size()).isZero();
        assertThat(alice.send("DELETE", "/api/profile/passengers/" + saved, null).status()).isEqualTo(200);

        String email = "r" + UUID.randomUUID() + "@test.local";
        new Client().send("POST", "/api/auth/register",
                "{\"fullName\":\"R\",\"email\":\"%s\",\"password\":\"password123\"}".formatted(email));
        var anyone = new Client();
        var unknown = anyone.send("POST", "/api/auth/forgot-password", "{\"email\":\"nobody@test.local\"}");
        assertThat(unknown.status()).isEqualTo(200);
        assertThat(unknown.data().isNull()).isTrue();
        String token = anyone.send("POST", "/api/auth/forgot-password", "{\"email\":\"%s\"}".formatted(email)).data().asString();
        assertThat(anyone.send("POST", "/api/auth/reset-password",
                "{\"token\":\"%s\",\"password\":\"new-password-1\"}".formatted(token)).status()).isEqualTo(200);
        assertThat(anyone.send("POST", "/api/auth/reset-password",
                "{\"token\":\"%s\",\"password\":\"another-pass-2\"}".formatted(token)).status()).isEqualTo(400);
        login(email, "new-password-1");

        // Five wrong passwords lock the account, even for the right password.
        for (int i = 0; i < 5; i++) {
            assertThat(new Client().send("POST", "/api/auth/login",
                    "{\"email\":\"%s\",\"password\":\"wrong-%d\"}".formatted(email, i)).status()).isEqualTo(401);
        }
        assertThat(new Client().send("POST", "/api/auth/login",
                "{\"email\":\"%s\",\"password\":\"new-password-1\"}".formatted(email)).status()).isEqualTo(429);
    }

    @Test
    void stationSearchAndJourneyPlanning() {
        var customer = newCustomer();
        var prefix = customer.send("GET", "/api/stations/search?q=mad", null);
        assertThat(prefix.data().size()).isGreaterThan(0);
        assertThat(prefix.data().get(0).get("stationName").asString()).containsIgnoringCase("madurai");
        var typo = customer.send("GET", "/api/stations/search?q=maduari", null);   // "did you mean" through edit distance
        assertThat(typo.data().size()).isGreaterThan(0);
        var plan = customer.send("GET", "/api/journeys/plan?source=" + station("MS") + "&destination=" + station("MDU")
                + "&date=" + LocalDate.now().plusDays(3), null);
        assertThat(plan.status()).isEqualTo(200);
        assertThat(plan.data().size()).isGreaterThan(0);
        assertThat(customer.send("GET", "/api/reports/dashboard", null).status()).isEqualTo(403);
    }

    /**
     * Logs in as a user of every seed role and calls every registered endpoint. Anything the role has no
     * permission for must be 403 (or 401 when anonymous); reads the role may use must never be refused.
     */
    @Test
    void everyRoleIsRefusedExactlyWhatItHasNoPermissionFor() {
        var superAdmin = login("admin@test.local", "admin-test-password");
        record Rule(String method, String pattern, boolean isPublic, java.util.Set<String> codes) {
        }
        List<Rule> rules = jdbc.sql("SELECT endpoint_id, http_method, url_pattern, is_public FROM api_endpoints")
                .query((rs, i) -> new Object[] {rs.getLong(1), rs.getString(2), rs.getString(3), rs.getBoolean(4)})
                .list().stream().map(r -> new Rule((String) r[1], (String) r[2], (Boolean) r[3],
                        new java.util.HashSet<>(jdbc.sql("""
                                SELECT p.permission_code FROM api_permissions ap
                                JOIN permissions p ON p.permission_id = ap.permission_id WHERE ap.endpoint_id = ?""")
                                .param((Long) r[0]).query(String.class).list()))).toList();

        // Anonymous callers: everything not public is 401.
        var anonymous = new Client();
        for (Rule rule : rules) {
            if (!rule.isPublic() && !rule.method().equals("POST") || !rule.isPublic()) {
                assertThat(anonymous.send(rule.method(), rule.pattern().replaceAll("\\{[^}]+}", "1"), "{}").status())
                        .as("anonymous " + rule.method() + " " + rule.pattern()).isEqualTo(401);
            }
        }

        for (String role : jdbc.sql("SELECT role_code FROM roles WHERE role_code <> 'SUPER_ADMIN'").query(String.class).list()) {
            String email = "p" + UUID.randomUUID() + "@test.local";
            long userId = superAdmin.send("POST", "/api/users",
                    "{\"fullName\":\"Probe\",\"email\":\"%s\",\"password\":\"password123\"}".formatted(email)).data().asLong();
            long roleId = jdbc.sql("SELECT role_id FROM roles WHERE role_code = ?").param(role).query(Long.class).single();
            jdbc.sql("DELETE FROM user_roles WHERE user_id = ?").param(userId).update();   // exactly one role
            jdbc.sql("INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)").params(userId, roleId).update();
            var client = login(email, "password123");
            var granted = jdbc.sql("""
                    SELECT p.permission_code FROM user_roles ur JOIN role_permissions rp ON rp.role_id = ur.role_id
                    JOIN permissions p ON p.permission_id = rp.permission_id WHERE ur.user_id = ?""")
                    .param(userId).query(String.class).set();
            for (Rule rule : rules) {
                if (rule.isPublic()) {
                    continue;
                }
                boolean allowed = !java.util.Collections.disjoint(granted, rule.codes());
                String path = rule.pattern().replaceAll("\\{[^}]+}", "1");
                if (!allowed) {
                    assertThat(client.send(rule.method(), path, "{}").status())
                            .as(role + " " + rule.method() + " " + rule.pattern()).isEqualTo(403);
                } else if (rule.method().equals("GET")) {
                    assertThat(client.send("GET", path, null).status())
                            .as(role + " GET " + rule.pattern()).isNotIn(401, 403);   // may be 400/404 for the placeholder id
                }
            }
        }
    }

    @Test
    void injectionAttemptsAreTreatedAsData() {
        var customer = newCustomer();
        // Parameters are bound, never concatenated: a quote or SQL fragment is just an unknown station.
        for (String q : List.of("'; DROP TABLE users; --", "%27%20OR%201%3D1", "\" OR \"\"=\"")) {
            assertThat(customer.send("GET", "/api/stations/search?q=" + q.replace(" ", "%20").replace("\"", "%22").replace(";", "%3B"), null).status())
                    .isIn(200, 400);
        }
        assertThat(jdbc.sql("SELECT count(*) FROM users").query(Long.class).single()).isGreaterThan(0);
        assertThat(customer.send("GET", "/api/trains/search?source=1%20OR%201=1&destination=2&date=2030-01-01", null).status())
                .isEqualTo(400);
    }
}
