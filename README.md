# Train Ticket Booking System

| Folder | Stack |
|---|---|
| `train_ticket_booking_api` | Java 21, Spring Boot 4.1, JdbcClient, Flyway, PostgreSQL |
| `train_ticket_booking_ui` | Angular 21 |

The two `.txt` guides in this folder describe the business rules. They assume Servlets and MySQL; this
implementation uses Spring Boot and PostgreSQL instead.

## Run it (PowerShell)

1. Create the database once (asks for your PostgreSQL password):

   ```powershell
   & "C:\Program Files\PostgreSQL\16\bin\createdb.exe" -U postgres train_booking_db
   ```

2. Start the API on http://localhost:8080. Tables and demo data are created automatically.

   ```powershell
   cd train_ticket_booking_api
   $env:DB_PASSWORD = "postgres"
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

Register in the UI to get a customer account, or log in with the administrator you set above.
`DB_URL` and `DB_USERNAME` override the defaults. `FLYWAY_LOCATIONS=classpath:db/migration` skips the demo data
on a new database.

## Tests

The integration tests write data, so use a **separate, disposable** database. Without `TEST_DB_URL` they are skipped.

```powershell
& "C:\Program Files\PostgreSQL\16\bin\createdb.exe" -U postgres train_booking_test
cd train_ticket_booking_api
$env:TEST_DB_URL = "jdbc:postgresql://localhost:5432/train_booking_test"
$env:TEST_DB_PASSWORD = "postgres"
.\mvnw.cmd test
```

## How the main rules work

**Authorisation** (`security/RbacInterceptor.java`)
- Every API has a row in `api_endpoints`; `api_permissions` says which permissions open it. No row means 404,
  no permission means denied. Nothing checks role names.
- Permissions are read on every request, so revoking one takes effect immediately.
- Record-level scope: customers see their own bookings; `BOOKING_ACCESS_ALL` and `BOOKING_ACCESS_STATION`
  widen it. Station changes need `STATION_ACCESS_ALL` or a station assignment.
- Nobody can grant, change or remove permissions they do not hold (`rbac/PrivilegeGuard.java`).
- A new controller method needs a new migration adding its rule. A test fails if one is missing.

**Booking** (`booking/BookingService.java`)
- The train run row is locked while seats are allocated, and the primary key of `seat_segment_inventory`
  rejects any double booking.
- Seats are tracked per segment, so one seat can be sold Chennai to Trichy and again Trichy to Madurai.
- A booking holds seats for 10 minutes until paid. The `Idempotency-Key` header stops duplicates.

Fares (`fare_rules`) and cancellation charges (`cancellation_rules`) are sample data in the database.

## Not done yet

- Real payment gateway: `MockPaymentProcessor` stands in. A real one also needs a verified callback and
  reconciliation for payments left in `PROCESSING` after a crash.
- Server-generated PDF tickets (the ticket page prints to PDF from the browser).
- Cancelling individual passengers (only whole bookings), waiting lists, concessions.
- Cancelling a single train run (`train_runs.status`) has no screen.
- Login rate limiting, HTTPS and deployment setup.
- Lists are not paginated.
- Frontend unit tests.
