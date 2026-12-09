# Train Ticket Booking System

| Folder | Stack |
|---|---|
| `train_ticket_booking_api` | Java 21, Spring Boot 4.1, JdbcClient, Flyway, PostgreSQL 16, Spring Security sessions |
| `train_ticket_booking_ui` | Angular 21 (standalone, signals, zoneless) |
| `docs/` | Requirements, capacity estimate, design, DSA, concurrency, security, operations, performance report |
| `tests/load-testing/` | k6 scripts (written, not yet run) |
| `deploy/` | Prometheus and Grafana configuration |

The two `.txt` guides describe the business rules (they assume Servlets and MySQL; this uses Spring Boot and
PostgreSQL). `ArchitecturePrompt.md` is the system-design and DSA brief; `IMPLEMENTATION_PLAN.md` is the plan
this work follows. See "What is and is not done" at the bottom.

## Run it locally (PowerShell)

1. Create the database once (asks for your PostgreSQL password):

   ```powershell
   & "C:\Program Files\PostgreSQL\16\bin\createdb.exe" -U postgres train_booking_db
   ```

2. Start the API on http://localhost:8080. Tables and demo data are created automatically.
   **There is no default database password any more; the API refuses to start without `DB_PASSWORD`.**

   ```powershell
   cd train_ticket_booking_api
   $env:DB_PASSWORD = "<your postgres password>"
   $env:ADMIN_EMAIL = "<admin email you choose>"        # creates the first administrator
   $env:ADMIN_PASSWORD = "<at least 8 characters>"
   .\mvnw.cmd spring-boot:run
   ```

3. Start the UI on http://localhost:4200 (it forwards `/api` to the API):

   ```powershell
   cd train_ticket_booking_ui
   npm install
   npm start
   ```

`DB_URL` and `DB_USERNAME` override the defaults. Swagger UI: http://localhost:8080/swagger-ui/index.html.
Health and Prometheus metrics are on a separate port: http://localhost:8081/actuator/health.

## Run with Docker

```powershell
copy .env.example .env      # then edit every value
docker compose up --build   # UI on http://localhost:8000
docker compose --profile monitoring up   # adds Prometheus (9090) and Grafana (3000)
```

The Dockerfiles and compose file have **not been built or run** (the Docker daemon was not available when they
were written). Expect to fix small things on the first run.

## Tests

The integration tests write data, so use a **separate, disposable** database. Without `TEST_DB_URL` they are skipped.

```powershell
& "C:\Program Files\PostgreSQL\16\bin\createdb.exe" -U postgres train_booking_test
cd train_ticket_booking_api
$env:TEST_DB_URL = "jdbc:postgresql://localhost:5432/train_booking_test"
$env:TEST_DB_PASSWORD = "<your postgres password>"
.\mvnw.cmd test
```

Result when last run: 24 tests (10 data-structure unit tests, 1 circuit-breaker unit test, 13 integration tests including a 100-request
concurrency race and a role-by-endpoint authorisation probe), all passing. Re-create the test database between
runs if you edit a migration.

## How the main rules work

**Authorisation** (`security/RbacInterceptor.java`)
- Every API has a row in `api_endpoints`; `api_permissions` says which permissions open it. No row means 404,
  no permission means denied. Nothing checks role names.
- Permissions are read on every request, so revoking one takes effect immediately.
- Record-level scope: customers see their own bookings; `BOOKING_ACCESS_ALL` and `BOOKING_ACCESS_STATION`
  widen it. Station changes need `STATION_ACCESS_ALL` or a station assignment.
- Nobody can grant, change or remove permissions they do not hold (`rbac/PrivilegeGuard.java`).
- A new controller method needs a new migration adding its rule. A test fails if one is missing.

**Booking** (`booking/BookingService.java`, `docs/concurrency-design.md`)
- Seat inventory is one 64-bit mask per seat per run (a bit per route segment), so one seat can be sold Chennai
  to Trichy and again Trichy to Madurai. Allocation locks the run, picks seats greedily (berth preference, same
  coach, best fit), then a conditional upsert refuses any overlap as a last guard.
- A booking holds seats for 10 minutes until paid. `Idempotency-Key` stops duplicates. When a class is full a
  customer can join the waiting list and is promoted automatically when seats free up.
- Payment goes through a gateway adapter; the result is applied once per gateway event id (signed webhook
  supported). Notifications are produced through a transactional outbox.

## What is and is not done

Done and tested: everything listed in `docs/requirements.md` under Functional, the schema upgrade from the first
version's data (checked on a copy), actuator metrics, rate limiting, lockout, password reset.

Done but **not run here**: Docker images, compose, CI workflow, Grafana dashboard, k6 load scripts (see
`docs/performance-report.md`; only a single-user search measurement exists).

Not done from `IMPLEMENTATION_PLAN.md`: paginated lists (only notifications use keyset pagination), error `code`
field in the API envelope, typed `@ConfigurationProperties`, shared test base class, virtual waiting room,
CAPTCHA, Argon2id, a real payment provider and email sender (mock and logging sinks), SQL-level tracing,
Redis/Kafka/Kubernetes (plan phase 15 is optional), the optional algorithms (segment tree, Bloom filter, A*,
DP packing). `docs/problems-i-hit.md` lists problems met on the way.

The API keeps sessions and rate-limit buckets in memory, so it must run as a single instance until a shared
store is added.
