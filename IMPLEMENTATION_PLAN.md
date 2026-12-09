# Implementation Plan: Train Ticket Booking System

Source documents: `ArchitecturePrompt.md` (DSA and system design), the two earlier guides (booking rules, RBAC).
Stack: Angular 21, Spring Boot 4.1 (Java 21), PostgreSQL 16, `JdbcClient`, Flyway, Spring Security session login.

## Status update (2026-12-09)

Phases 0 to 14 and 16 are implemented in code and committed; Phase 15 was skipped. All 24 backend tests and 34 UI tests pass, and the UI builds. Docker, compose, CI and k6 have not been run, so Phase 13 and 14 results are unproven. See the Status column in section 5.

## 1. Where we were (at the start of this plan)

The first working version is built (see `README.md`). It is a **modular monolith** at the architecture document's "Level 1".

| Area | Status |
|---|---|
| Registration, login, session, CSRF, BCrypt | Done |
| Database-driven RBAC (roles, permissions, API rules, privilege-escalation guard, audit log) | Done |
| Stations, trains, routes, coaches, schedules, fares (admin) | Done |
| Direct train search with per-class availability | Done |
| Segment-based seat allocation, race-safe, idempotent booking | Done |
| 10-minute seat hold and scheduled expiry | Done |
| Mock payment, e-ticket, whole-booking cancellation, refunds, summary report | Done |
| Interface | Functional but basic (one CSS file, no design system) |

## 2. How the architecture document maps onto this stack

The document assumes React, JWT, Redis, Kafka, an API gateway and Kubernetes. Your confirmed stack has none of those, so each concept is delivered as follows.

| Document concept | Delivered here as | Decision |
|---|---|---|
| React + TypeScript | Angular 21 + TypeScript | Settled |
| JWT and refresh tokens | Session cookie + CSRF (already built) | Keep. Better fit for a same-origin SPA. |
| Redis cache and rate-limit store | In-process cache and rate limiter, with a hand-written LRU and token bucket | Keep inside the stack. Redis is **Phase 15** and optional. |
| Kafka | Transactional outbox table in PostgreSQL, drained by a scheduler | Same pattern, no broker. Kafka is **Phase 15** and optional. |
| Spring Cloud Gateway | Not needed for a monolith. Rate limiting is done by a servlet filter. | Optional later |
| Seat bitmask | New `seat_inventory` table with a `bigint` bitmask per seat per run | **Phase 6**, replaces the per-segment rows |
| Kubernetes, Prometheus, OpenTelemetry | Docker Compose, Actuator + Micrometer metrics, OpenTelemetry later | **Phase 14**. Kubernetes is optional. |

The "Optional" rows are not in your stack, so I will not add them unless you decide to.

## 3. Principles

1. **PostgreSQL decides seat ownership.** Caches are advisory.
2. **Every algorithm earns its place.** Each DSA item has a real caller and a unit test that shows why it exists.
3. **DSA code lives in `com.trainbooking.dsa`.** The classes have no Spring or database dependency. Services call them.
4. **Every phase ends demonstrably working:** tests pass, the UI works end to end, and a short note goes into `docs/`.
5. **Migrations only move forward.** Never edit an applied Flyway script.
6. **Every new endpoint gets a rule in a migration.** The existing test fails if one is missing.
7. **Money is `BigDecimal` / `NUMERIC`.** Time is stored as `timestamptz`.

## 4. Target repository layout

We keep the existing folder names rather than renaming to `frontend/` and `backend/`.

```
train_ticket_booking/
├── train_ticket_booking_api/
│   └── src/main/java/com/trainbooking/
│       ├── auth/  user/  rbac/  security/  common/         (exist)
│       ├── station/  train/  search/  booking/  payment/   (exist, grow)
│       ├── inventory/    seat bitmask, holds, allocation
│       ├── waitlist/     queue and promotion
│       ├── cancellation/ policies and refunds
│       ├── notification/ outbox, dispatcher, channels
│       ├── network/      graph and journey planner
│       ├── tracking/     simulated delays
│       ├── ratelimit/    token bucket filter
│       └── dsa/          trie, graph, bitmask, lru, heap, interval, levenshtein
├── train_ticket_booking_ui/src/app/
│       ├── core/  design-system/  layout/  features/<module>/
├── database/             seed data and index notes
├── tests/                load-testing (k6 scripts)
├── infrastructure/       docker/, monitoring/
└── docs/                 requirements, capacity, HLD, LLD, ADRs, failure scenarios, performance report
```

## 5. Phases at a glance

Sizes are relative effort: S is a day or two, M is several days, L is a week or more. They are proposals, not measurements.

| # | Phase | Size | Depends on | Level (from the document) | Status |
|---|---|---|---|---|---|
| 0 | Requirements, capacity estimate and design docs | S | none | 1 | Done |
| 1 | Platform standards and API hardening | M | none | 1 | Mostly done. Missing: pagination (notifications only), error `code` field, typed `@ConfigurationProperties` |
| 2 | Design system and UI shell | L | none | 1 | Done. Print layout and axe/screen-reader checks not tried in a browser |
| 3 | Station autocomplete (Trie, fuzzy search, LRU) | M | 1, 2 | 1 | Done (trie, fuzzy, LRU+TTL) |
| 4 | Railway network graph and connecting journeys | L | 1, 2 | 1 | Done (graph reachability, one-change planner) |
| 5 | Search: ranking, filters, quotas, caching | M | 3 | 1 and 2 | Partly audited: quotas and fare strategy done; station cache done; search-result caching not confirmed |
| 6 | Seat inventory with bitmask | L | 1 | 1 and 2 | Done. No `seat_holds` table: holds live on bookings and `seat_allocations` |
| 7 | Booking pipeline: state machine, fares, holds | L | 6 | 1 | Done |
| 8 | Payments: adapter, webhook, reconciliation | M | 7 | 2 | Done with a mock gateway. Signed webhook, replay-safe. No real provider |
| 9 | Waiting list, partial cancellation, refunds | L | 6, 7, 8 | 1 | Done. Hold-expiry vs payment race and cancel vs promotion race untested |
| 10 | Notifications and the outbox | M | 7 | 3 | Done with a logging email sink |
| 11 | Admin dashboard, reports, journey tracking | M | 2, 9 | 1 | Done. Delay/cancel-run, waitlist and partial-cancel screens not browser-tested |
| 12 | Security hardening | M | 8 | 4 | Partly done. Not built: CAPTCHA, Argon2, virtual waiting room |
| 13 | Performance, load and concurrency testing | M | 6, 7, 5 | 2 | Partly done. Concurrency tests pass; k6 scripts written but never run |
| 14 | Containers, CI/CD, observability | M | 13 | 4 | Written, unverified: Docker, compose, CI and Grafana never run |
| 15 | Optional extensions outside the stack | M | 10, 14 | 3 and 4 | Skipped (optional) |
| 16 | Documentation and portfolio | S | all | all | Done (`docs/`, README) |

Phases 1 and 2 run first because everything after them builds on the API standards and the UI components. Phase 2 is worth doing early so that every later page is built with the design system rather than rebuilt.

---

## Phase 0: Requirements, capacity estimate and design docs

**Overview.** Write down what the system must do and how big it must be, before building more. This gives later choices (caching, partitioning, load test targets) something to be measured against.

**Work**
- `docs/requirements.md`: functional requirements per module (document section 3), plus non-functional targets: search p95 ≤ 300 ms, 10,000 concurrent users, 0 overlapping double bookings, 99.9% availability. These are proposed targets, to be checked by Phase 13.
- `docs/capacity-estimation.md`: the document's worked example (daily requests, peak requests per second, bookings per day, annual storage) with your own assumptions and the arithmetic shown.
- `docs/high-level-design.md`: a diagram of the modular monolith, its data flow and its future service boundaries.
- `docs/architecture-decisions.md`: one record per decision in section 2 above (why sessions not JWT, why an outbox not Kafka yet, and so on).

**Concepts:** requirement analysis, capacity estimation, HLD.

**Done when:** the four documents exist and each later phase can cite a requirement or target from them.

---

## Phase 1: Platform standards and API hardening

**Overview.** Make the API consistent and safe before adding features. Most items are small but touch every endpoint, so they are cheapest now.

**Backend**
- **Error format:** keep `{success, message, data}`, add a stable `code` (for example `SEAT_UNAVAILABLE`) and a `requestId`. The UI can then react to the code instead of parsing text.
- **Request id:** a filter assigns a UUID per request, puts it in the logging context and returns it as `X-Request-Id`.
- **Pagination:** a shared `Page<T>` response (`items`, `page`, `size`, `total`) and `page`/`size` parameters on every list (bookings, users, audit, refunds). Cap `size`.
- **OpenAPI:** add springdoc. Protect or disable the docs in production.
- **Login rate limit:** a servlet filter using a hand-written token bucket per IP and per email (the `ratelimit` package). Respond 429 with `Retry-After`. Phase 12 adds lockout and CAPTCHA on top; Phase 13 reuses it for booking endpoints.
- **Versioning decision:** keep `/api/...` unversioned. Record in an ADR that a `/api/v2` prefix would be added only if a breaking change is ever needed.
- **Configuration:** typed `@ConfigurationProperties` instead of scattered `@Value`.
- **Test base class:** extract the HTTP client helper from `ApiIntegrationTest` so every later phase reuses it.

**Frontend:** show the error `code` and `requestId` in the error banner; add a global loading indicator and a single place that handles 401 (redirect to login) and 429 (message with retry time).

**Tests:** pagination bounds, 429 behaviour, request id present on every response.

**Concepts:** idempotency, standard error contracts, pagination, rate limiting basics.

**Done when:** every list endpoint is paginated, errors carry codes, and Swagger UI lists all endpoints.

---

## Phase 2: Design system and UI shell

**Overview.** Replace the single stylesheet with a small, consistent design system, then rebuild the shell and every existing page on it. This is the "professional and standard UI/UX" requirement. It is done once, early.

**Design foundations**
- **Tokens (CSS custom properties):** colour scale (neutral, brand, success, warning, danger, info), spacing scale, type scale, radii, shadows, motion durations. Light theme first; dark theme via the same tokens.
- **Typography:** system UI font stack, a clear heading scale, tabular numerals for fares and PNRs.
- **Accessibility target:** WCAG 2.2 AA. Colour contrast of at least 4.5:1 for text, visible focus rings, full keyboard operation, labelled form controls, `aria-live` for status messages, and respect for `prefers-reduced-motion`.
- **Responsive:** mobile first, with breakpoints around 640, 1024 and 1280 px. Tables become stacked cards on narrow screens.

**Component library (`design-system/`, all standalone and signal-based)**
Button, IconButton, Input, Select, Checkbox, Date picker, Combobox (used by Phase 3), Form field (label, hint, error), Card, Badge and status chip, Table with sort and pagination, Tabs, Modal and confirm dialog, Toast, Skeleton loader, Empty state, Stepper (booking steps), Countdown (seat hold), Page header with breadcrumbs.

**Layout**
- Top bar for customers; a collapsible side navigation for staff areas, grouped (Operations, Bookings, Finance, Access). Navigation items still come from the user's permissions.
- Consistent page anatomy: title, short description, primary action, content.

**Page-by-page standards**

| Page | UX standard |
|---|---|
| Login and register | Single column, inline validation on blur, password show/hide, clear server errors |
| Search | Prominent from/to/date form with swap button; results as cards with duration, departure and arrival times, class chips, fare and seats left |
| Passenger details | Stepper (Search, Passengers, Payment, Ticket); saved-passenger picker (Phase 7) |
| Payment | Countdown banner for the hold, order summary, clear failure and retry states |
| Ticket | Printable layout with PNR, QR-style block, passenger and seat table; print stylesheet |
| My bookings | Filter tabs (Upcoming, Past, Cancelled), status chips, empty state |
| Admin lists and forms | Sortable paginated tables, drawer or modal for edit, confirm dialogs for destructive actions |
| Roles and API rules | Permission matrix grouped by module with search |

**Every screen has four states designed:** loading (skeleton), empty, error (with retry) and success.

**Tests:** component unit tests for the design-system parts with logic (combobox, countdown, table); an axe-core accessibility check on key pages; the browser smoke script from the first build extended and kept in `tests/e2e`.

**Concepts:** design tokens, component-driven development, accessibility, responsive layout.

**Done when:** no page uses ad-hoc styling, all pages pass the accessibility check, and the full customer and admin flows work on a phone-width window.

---

## Phase 3: Station autocomplete

**Overview.** Typing `TEN` suggests Tirunelveli and Tenkasi instantly, tolerates typos, and avoids a database call per keystroke.

**DSA (in `dsa/`)**
- **Trie:** inserts station codes and name words; prefix lookup is O(L) plus result collection. Stores station ids at nodes.
- **Hash map:** exact station-code lookup.
- **Levenshtein distance:** used only when the prefix search returns too few matches, to suggest corrections (`Tirunelvli` finds `Tirunelveli`). Capped edit distance (for example 2) and early exit to keep it cheap.
- **Ranking:** exact code first, then prefix, then fuzzy, ties broken by station popularity then name.
- **LRU cache** (doubly linked list plus hash map, written by hand): caches recent query results. Used here and again in Phase 5.

**Backend**
- `StationIndex` bean builds the trie at start-up from `stations` and rebuilds when a station changes (an application event, so it never goes stale).
- `GET /api/stations/search?q=&limit=` with a migration for its API rule.
- Compare timing of a linear scan against the trie in a small benchmark test and record the result in `docs/dsa-implementation.md`.

**Frontend:** the Combobox from Phase 2 with 250 ms debounce, cancellation of stale requests, keyboard navigation (arrows, Enter, Escape), highlighted match text and a "no matches" state. It replaces the plain dropdowns on the search page.

**Tests:** trie insert and prefix, fuzzy ranking, LRU eviction order, index refresh after a station edit, UI combobox keyboard behaviour.

**Concepts:** Trie, hash map, string matching, edit distance, sorting, LRU, debouncing.

**Done when:** typing a prefix or a one-letter typo returns the right station within the target, and stale responses never overwrite newer ones.

---

## Phase 4: Railway network graph and connecting journeys

**Overview.** When no direct train exists, suggest journeys with a change. A railway is a graph, so this is where graph algorithms become useful. Direct search stays an indexed SQL query, as the document advises.

**DSA (in `dsa/`)**
- **Adjacency list** built from `train_stops`: each consecutive stop pair is an edge with distance, train and times.
- **BFS:** fewest hops between two stations when time does not matter.
- **DFS** with a visited set: enumerate candidate routes up to a hop limit; **cycle detection** keeps routes from looping.
- **Dijkstra with a priority queue:** lowest total distance or earliest arrival. Edge cost is derived from the real timetable, so a transfer must respect minimum change time and departure after arrival.
- **A\*** (optional, flagged as a learning extension): a straight-line heuristic needs station coordinates, so add latitude/longitude to `stations` only if you choose to include it.
- **Prefix sum:** cumulative distance per train so the distance between any two stops is one subtraction. This also replaces the subtraction done in SQL today.
- **Floyd-Warshall** (optional): precompute all-pairs distances for the small demo network, used only to cross-check Dijkstra in tests.

**Important rule from the document:** the shortest path is not a bookable journey. The planner works on the timetable and then checks seat availability for each leg.

**Backend:** `GET /api/journeys/plan?source=&destination=&date=&maxChanges=` returns itineraries (legs, transfer stations, waiting time, total fare, availability per leg). The graph is rebuilt on route or schedule changes.

**Admin:** route editor gets **cycle/duplicate validation** and an **undo/redo stack** (the document's stack example) for edits made before saving.

**Frontend:** itinerary cards with a vertical timeline of legs and transfer times; a graph-style route preview in the admin train form.

**Tests:** known small graphs for BFS/DFS/Dijkstra, transfer-time rules, no route through a train that does not operate that day, cycle detection.

**Concepts:** graph, BFS, DFS, Dijkstra, priority queue, prefix sum, stack.

**Done when:** a source and destination with no direct train return valid one-change itineraries in the demo data (the demo data gets an extra connecting train for this).

---

## Phase 5: Search ranking, filters, quotas and caching

**Overview.** Make search fast and useful at scale: sort and filter, return only the top results, cache read-heavy data safely.

**DSA and design**
- **Sorting** by fare, duration and departure; **heap** for top-K cheapest or fastest when the result set is large.
- **Binary search** over a train's ordered departure times for "departing after 18:00".
- **Hash set** to drop duplicate results when a train appears via two schedules.
- **Inverted index** (station to trains serving it) held in memory and backed by the composite index `train_stops(station_id, train_id)`.
- **Cache-aside** over the LRU from Phase 3: station list (long TTL), routes (invalidated on edit), search results (short TTL), fare rules (versioned). Seat availability is **advisory only** and has a very short TTL; booking always re-checks the database.
- **Cache stampede protection:** a per-key lock so one request reloads a missing entry while others wait.
- **Quota:** add `quota` (General, Tatkal, Ladies) to bookings and availability. Tatkal opens at a configured time before departure.

**Backend:** pagination, `sort`, `class`, `quota`, `availableOnly`, `departAfter`; query execution plans (`EXPLAIN ANALYZE`) captured in `docs/database-design.md`.

**Frontend:** a filter bar (class, quota, time bands, available only), sort control, result count, load more or paging, and a clear "waiting list" state on full trains.

**Tests:** ordering and top-K correctness, cache hit and invalidation, a stampede test, Tatkal window rules.

**Concepts:** sorting, heap, binary search, hash set, inverted index, composite index, pagination, cache-aside, invalidation.

**Done when:** search honours every filter and sort, and a repeat search is served from cache until the data changes.

---

## Phase 6: Seat inventory with bitmask

**Overview.** Replace one row per seat per segment with one row per seat per run holding a bitmask of occupied segments. Overlap checks become a single bitwise AND, and group bookings touch fewer rows.

**Data model (new Flyway migration; old rows are migrated, not dropped until verified)**
- `seat_inventory(train_run_id, seat_id, occupied_segments bigint, version int)` with primary key `(train_run_id, seat_id)`.
- Routes longer than 63 segments are rejected at train creation (real routes in this system are far shorter). A note records the `BitSet` alternative.
- `seat_holds(hold_id, booking_id, train_run_id, seat_id, segment_mask, status, expires_at)` with index `(status, expires_at)`.
- `seat_allocations(passenger_id, seat_id, segment_mask)` linking passengers to what they hold.

**DSA (in `dsa/`)**
- **Bitmask** `requested = ((1L << (to - from)) - 1) << from`; conflict if `(occupied & requested) != 0`; reserve with OR; release with `occupied & ~requested`.
- **Greedy allocation:** pick seats by preference (berth, same coach for a group, lowest gap-fragmentation first) so long journeys remain bookable.
- **Interval overlap check** as a clean, tested helper; **segment tree** (optional learning extension) for "free seats across a range of segments" queries.
- **Arrays and matrix:** a seat-map view model (coach by seat grid) for the UI.

**Concurrency design (documented in `docs/concurrency-design.md`)**
- Lock the run row first, as now, so all allocation for a run is serialised and deadlocks cannot form between runs.
- Inside that lock use `SELECT ... FOR UPDATE` in a **fixed seat-id order** for group bookings.
- Keep **optimistic `version`** as a second guard, and keep the composite key and a check constraint as the last line of defence.
- Never hold a transaction open across payment.
- The `synchronized` bitmask example in the document is shown only as an in-process teaching class; the real guarantee comes from the database.

**Backend:** `GET /api/trips/{id}/availability` and a seat-map endpoint (`GET /api/trips/{id}/seats?class=&from=&to=`); selecting specific seats becomes possible.

**Frontend:** a seat map (coaches, seat grid, legend for free, held, taken and chosen) that updates when the hold countdown ends.

**Tests:** property-style tests that random book and cancel sequences never overlap; the existing two-customer race test; 100 threads against one seat gives exactly one winner; non-overlapping segments share a seat.

**Concepts:** bit manipulation, arrays and matrices, greedy algorithms, interval overlap, race conditions, critical sections, pessimistic and optimistic locking, deadlock prevention, isolation levels.

**Done when:** every earlier concurrency test still passes on the new model and a one-time data migration reproduces identical availability.

---

## Phase 7: Booking pipeline, fares and holds

**Overview.** Turn the single `BookingService.create` method into a clear pipeline with explicit states, pluggable fare rules and a proper hold lifecycle.

**Design patterns (each solves a real problem)**
- **State machine** for booking status: `PENDING_PAYMENT → CONFIRMED | EXPIRED | FAILED`, `CONFIRMED → PARTIALLY_CANCELLED | CANCELLED`, `WAITLISTED → CONFIRMED | CANCELLED`. Illegal transitions throw. Payment, refund and per-passenger status are tracked separately, as the document advises.
- **Chain of responsibility** for validation: schedule check, journey order, date window, passenger rules, quota rules, availability. Each link is a small class with its own test.
- **Strategy + factory** for fares: `SleeperFareStrategy`, `AcFareStrategy`, `TatkalFareStrategy` chosen by class and quota, with a rule engine reading `fare_rules`.
- **Fare versioning:** every booking stores the fare rule version and a fare breakdown (base, reservation, surcharge, GST), so later rule changes never alter past bookings.
- **Builder** for the booking aggregate; **facade** (`BookingFacade`) so controllers call one method.
- **Repository** pattern is already in place.

**DSA:** **min-heap** of hold expiry times drives the expiry worker so it wakes for the next expiring hold rather than scanning; the scheduler remains the safety net after restarts (the database is the source of truth).

**Features**
- Fare quote endpoint `POST /api/fares/quote` returning the breakdown shown on screen before booking.
- Saved passengers (`saved_passengers`) and a picker in the booking form.
- PNR from a database sequence plus a checksum, so numbers are unique, unguessable enough and not sequential.
- Atomic expiry versus confirmation: both use a conditional update on the booking status so exactly one wins.

**Frontend:** stepper flow, fare breakdown panel, hold countdown, saved passengers, and a clear message if the hold expires on screen.

**Tests:** each validation link, each fare strategy with `BigDecimal` edge cases, every legal and illegal state transition, expiry versus confirm race.

**Concepts:** state machine, chain of responsibility, strategy, factory, builder, facade, min-heap, prefix sum, versioning, atomic updates.

**Done when:** adding a new fare rule or validation needs a new class and no edit to the booking service.

---

## Phase 8: Payments, webhooks and reconciliation

**Overview.** Handle real payment gateway behaviour: asynchronous confirmation, duplicate callbacks, timeouts, and money arriving after a hold has expired.

**Design**
- **Adapter** over a `PaymentGateway` interface with a **factory**; the mock becomes a sandbox-style implementation that supports delayed, duplicate and failed callbacks. A real gateway sandbox can be added later behind the same interface.
- `POST /api/payments/initiate` creates a payment with a unique reference and returns what the UI needs.
- `POST /api/payments/webhook`: verify the **HMAC signature**, then process by gateway event id exactly once (`payment_events` table with a unique event id, so a repeated callback is a no-op).
- **Retry with exponential backoff** and a **circuit breaker** around gateway calls so a failing gateway does not exhaust threads (Resilience4j or a small hand-written breaker; decide when we get here).
- **Timeout:** an unknown outcome stays `PROCESSING` until the gateway status is queried; never guess.
- **Reconciliation job:** compares payments with bookings and fixes mismatches (paid but not confirmed, confirmed but unpaid). It writes every correction to the audit log.
- **Paid after hold expiry:** try to re-allocate the same seats; if impossible, create a refund automatically.

**Frontend:** payment page with method choice, pending state that polls booking status, and clear outcomes for success, failure and "we are verifying your payment".

**Tests:** double webhook, bad signature rejected, crash between charge and confirm recovered by reconciliation, paid-after-expiry refund, timeout handling.

**Concepts:** saga (orchestrated), idempotency keys, webhooks, retry with backoff, circuit breaker, reconciliation, eventual consistency.

**Done when:** every row of the document's failure table (section 10) has a passing test.

---

## Phase 9: Waiting list, partial cancellation and refunds

**Overview.** Sold-out trains accept a waiting list that promotes automatically, and passengers can cancel individually.

**Design**
- **Persistent queue** `waiting_list(waitlist_id, booking_id, passenger_id, train_run_id, class, quota, from_seq, to_seq, position, status)`. Queue order is FIFO by `created_at` with the **priority queue** option for quota rules (for example Tatkal and ladies).
- **Promotion:** when seats are freed, a worker finds the first waiting entries whose segment mask fits the freed segments for the same class and quota, allocates them inside the same locked transaction and marks them confirmed. A freed seat goes to one person exactly once.
- **Deque** is used for in-memory pass over candidates (skip those that cannot fit, keep order).
- **Partial cancellation:** cancelling one of four passengers releases only their segments (`occupied & ~mask`), recalculates the refund per passenger and keeps the PNR alive with status `PARTIALLY_CANCELLED`.
- **Refund strategies:** `cancellation_rules` become a strategy by time-to-departure, class and quota; charges are data-driven and versioned like fares.
- **Saga** for cancel then refund, then promote, then notify; each step is idempotent and recorded.
- **Waiting list position** shown to the passenger (`WL3`) and updated as the queue moves.

**Frontend:** join-waiting-list option on full trains; waiting-list status and position on the ticket; passenger-level cancel with a clear refund preview before confirming.

**Tests:** FIFO promotion, promotion skipping non-fitting entries, one seat promoting exactly one passenger under concurrency, partial cancel keeps others confirmed, no double refund.

**Concepts:** queue, priority queue, deque, ordered set, bitwise release, saga, idempotency, audit logging.

**Done when:** cancelling a confirmed ticket on a full train promotes the first eligible waiting passenger and sends no duplicate refund.

---

## Phase 10: Notifications and the outbox

**Overview.** Booking and payment events must reach other parts of the system reliably, without delaying the user's request and without being lost when the server restarts.

**Design**
- **Transactional outbox:** `outbox_events(event_id, type, aggregate_id, payload, status, attempts, next_attempt_at)` written in the **same transaction** as the state change.
- **Dispatcher:** a scheduled worker claims pending rows with `FOR UPDATE SKIP LOCKED` (safe with several instances), publishes to internal listeners, and marks them done. Failed events retry with backoff and, after a limit, move to **dead-letter** status for an admin to inspect and replay.
- **Idempotent consumers:** consumers record processed event ids so a repeated delivery has no second effect.
- **Observer pattern:** listeners for `BOOKING_CONFIRMED`, `BOOKING_CANCELLED`, `PAYMENT_FAILED`, `WAITLIST_PROMOTED`, `REFUND_PROCESSED`.
- **Channels:** an in-app notification centre and email. Email uses a local SMTP sink in development; SMS is a stub interface. A failing notification retries but **never cancels the ticket**.
- Event shape follows the document's example (`eventId`, `eventType`, `bookingId`, `pnr`, and so on).

**Frontend:** a notification bell with unread count and a list; preferences page (email on or off).

**Tests:** outbox row exists iff the transaction committed, retry then dead-letter, duplicate delivery ignored, notification failure leaves the booking confirmed.

**Concepts:** event-driven architecture, outbox, idempotent consumers, dead-letter queue, observer, eventual consistency.

**Done when:** killing the app between commit and dispatch still delivers the notification after restart.

---

## Phase 11: Admin dashboard, reports and journey tracking

**Overview.** Give operators insight and make the system feel alive.

**Features**
- **Dashboard:** bookings per day, revenue, cancellations and refunds, occupancy per train run, top routes. Aggregated by SQL with proper indexes; read-heavy queries can later move to a read replica or a summary table (**CQRS-lite**, only if measurements justify it).
- **Charts:** simple, accessible charts (labelled, colour-blind-safe, with a data table fallback).
- **Exports:** CSV export of reports.
- **Delays and tracking:** a simulator updates `train_run_status` (current station, delay minutes). Passengers see "running 25 minutes late" on their ticket, and a delay generates a notification through Phase 10.
- **Run management:** admin can cancel a train run, which cancels its bookings, refunds them and notifies passengers (a good test of the saga).

**Tests:** report totals reconcile with raw data, run cancellation refunds every booking exactly once.

**Concepts:** aggregation queries, indexing, CQRS, scheduling, saga.

**Done when:** the dashboard matches a manual count on the demo data and a run cancellation fully unwinds.

---

## Phase 12: Security hardening

**Overview.** Treat passenger and payment data seriously. Most basics already exist; this closes the document's security table.

**Work**
- **IDOR tests** for every endpoint that takes an id (bookings, tickets, payments, refunds, waiting list, notifications, saved passengers).
- **Password reset** (forgot password) with single-use, expiring, hashed tokens; no account enumeration in responses.
- **Account lockout** and the login token bucket from Phase 1, plus risk-based CAPTCHA as an interface (no provider chosen).
- **Password policy** and optional Argon2id (bcrypt stays acceptable).
- **Headers and CSP:** strict Content-Security-Policy, `X-Content-Type-Options`, frame protections, secure and `SameSite` cookies when served over HTTPS.
- **Input validation sweep:** length limits and format checks on every request class.
- **Sensitive data:** no card data stored; logs scrubbed of tokens and personal data; encryption at rest is a deployment concern documented in `docs/`.
- **Secrets:** all secrets from the environment or a secret store; remove default database password from `application.properties` and the README.
- **Dependency scanning** in CI (Phase 14).
- **Audit trail** coverage check: every privileged action writes a record.

**Tests:** a security test class that logs in as each seed role and probes every registered endpoint for forbidden access; injection attempts on search parameters; CSRF missing/invalid.

**Concepts:** IDOR, XSS, CSRF, SQL injection, secrets management, audit, rate limiting.

**Done when:** the endpoint-by-role probe passes and a dependency scan has no high-severity findings.

---

## Phase 13: Performance, load and concurrency testing

**Overview.** Prove the targets from Phase 0 or learn why they are missed. Nothing in this phase is assumed to pass.

**Work**
- **k6 scripts** in `tests/load-testing`: search load, booking load against limited seats, spike (Tatkal opening), and soak.
- **Concurrency test suite:** 100 users for one seat, mixed overlapping and non-overlapping segments, hold expiry during payment, cancel plus waiting-list promotion at the same time. Result must be **zero overlapping bookings**.
- **Database tuning:** `EXPLAIN ANALYZE` on the hot queries, missing indexes, connection pool sizing, transaction length review, lock wait metrics.
- **Back-pressure:** bounded thread pools, request timeouts and a simple **virtual waiting room** for high-demand opening times (queue plus admission rate).
- **Rate limiting at scale:** token bucket per user and per IP on booking endpoints, 429 with `Retry-After`.
- Record results, hardware and method in `docs/performance-report.md`, including what failed.

**Concepts:** load, stress and spike testing, connection pooling, query plans, back-pressure, rate-limit algorithms (token bucket, leaky bucket, sliding window).

**Done when:** the report shows measured p95 and error rates against the targets, with every miss explained.

---

## Phase 14: Containers, CI/CD and observability

**Overview.** Make the project reproducible and visible when it runs.

**Work**
- **Docker:** multi-stage Dockerfiles for the API and the UI (served by a small web server that also proxies `/api`), plus a `docker-compose.yml` with PostgreSQL. Containers run as non-root with health checks.
- **GitHub Actions:** build and test the API (against a PostgreSQL service container), build and test the UI, lint, dependency scan, and publish images on tags.
- **Health and metrics:** Spring Boot Actuator, Micrometer metrics (booking attempts, conflicts, hold expiries, payment outcomes, queue depth, cache hit rate), Prometheus scrape endpoint.
- **Dashboards:** a Grafana dashboard for latency, errors and business counters.
- **Tracing and logs:** structured JSON logs with the request id; OpenTelemetry tracing across controller, service and SQL.
- **Backups:** documented `pg_dump` and restore procedure and a restore test (disaster recovery).

**Concepts:** containerisation, CI/CD, observability (logs, metrics, traces), health checks, backup and restore.

**Done when:** `docker compose up` brings the whole system up from an empty machine and the CI pipeline is green.

---

## Phase 15: Optional extensions outside the current stack

These appear in `ArchitecturePrompt.md` but are **not** in your confirmed stack. I would only do them after a decision from you and after Phases 1 to 14 are stable.

| Extension | What it adds | Why it might be worth it |
|---|---|---|
| Redis | Shared cache and rate-limit store, session store for several instances | Needed once there are several API instances |
| Kafka | Replace the outbox dispatcher's in-process listeners with topics, partitions and consumer groups | Learn partitioning, offsets, replay |
| Service extraction | Split notification and payment into separate services with their own databases | Learn distributed transactions for real |
| API gateway | Central routing and rate limiting | Only useful with several services |
| Kubernetes | Deployment, autoscaling, rolling updates | Learn orchestration |
| Read replica | Route reports and search reads to a replica | Learn replication lag trade-offs |
| Table partitioning | Partition bookings by journey date | Only when data volume justifies it |

The outbox from Phase 10 makes the Kafka step small, because publishing already goes through one place.

---

## Phase 16: Documentation and portfolio

**Overview.** The document's own advice is that the explanation matters more than the technology count.

**Deliverables in `docs/`:** `requirements.md`, `capacity-estimation.md`, `high-level-design.md`, `low-level-design.md`, `database-design.md` (ER diagram, indexes, query plans), `api-documentation.md` (generated from OpenAPI), `dsa-implementation.md` (each algorithm: where it is used, complexity, benchmark), `concurrency-design.md`, `failure-scenarios.md`, `architecture-decisions.md`, `performance-report.md`.

**Also:** a README with screenshots, a one-command run, and a short "problems I hit and how I solved them" log, which is the material for interviews.

---

## 6. DSA checklist: where each item lands

| Item | Phase | Item | Phase |
|---|---|---|---|
| Arrays and matrix (seat map) | 6 | Bit manipulation | 6 |
| Hash map and hash set | 3, 5 | Interval overlap (tree optional) | 6 |
| Linked list (LRU) | 3 | Segment tree (optional) | 6 |
| Stack (undo in route editor) | 4 | Prefix sum | 4, 7 |
| Queue and deque | 9 | String matching | 3 |
| Sorting | 5 | Levenshtein distance | 3 |
| Binary search | 5 | LRU cache | 3, 5 |
| Trie | 3 | Bloom filter (optional) | 5 |
| Heap and priority queue | 5, 7, 9 | Token bucket | 1, 13 |
| Graph, BFS, DFS | 4 | Consistent hashing (optional) | 15 |
| Dijkstra, A\* (optional) | 4 | Greedy allocation | 6 |
| Dynamic programming (optional) | 6, for group seat packing | | |

Optional items are built only if you want the exercise; none is needed for the product to work.

## 7. System design checklist: where each item lands

| Concept | Phase | Concept | Phase |
|---|---|---|---|
| Requirements and capacity | 0 | Event-driven architecture, outbox | 10 |
| HLD and LLD | 0, 16 | Idempotency | 1, 7, 8, 10 |
| Database design, indexes | 5, 6, 13 | Eventual consistency | 8, 10 |
| API design | 1 | Fault tolerance | 8, 13 |
| Concurrency and ACID | 6 | Security | 12 |
| Caching | 3, 5 | Observability | 14 |
| Rate limiting | 1, 13 | Docker, CI/CD | 14 |
| Horizontal scaling and load balancing | 13, 15 | Performance testing | 13 |
| Saga | 8, 9 | Disaster recovery | 14 |
| CAP theorem (written discussion) | 16, 15 | Microservices, Kafka, Kubernetes | 15 |

## 8. Risks and how the plan handles them

| Risk | Mitigation |
|---|---|
| Phase 6 changes the core data model | Migrate data in a separate step, keep the old table until availability matches, keep every concurrency test green |
| Caching shows stale availability | Availability from cache is advisory only; booking always re-checks the database |
| In-process cache and limiter do not work across instances | Documented limit; Redis is the Phase 15 answer |
| Scope grows past what can be finished | Phases are independent after 6; optional items are marked and can be dropped |
| Frontend rework breaks working flows | Browser smoke script from the first build is extended in Phase 2 and run every phase |
| Real payment gateway differs from the sandbox | Adapter interface isolates it |

## 9. Decisions needed from you

1. **Kafka, Redis, Kubernetes:** keep them out (default in this plan) or include Phase 15 later?
2. **Authentication:** stay with session cookies (default), or move to JWT with refresh tokens to match the document?
3. **Email and SMS:** local email sink only (default), or connect a real provider?
4. **Station coordinates:** add latitude and longitude so A\* can be done (optional, default no)?
5. **Dark theme:** include in Phase 2 (default yes, cheap with tokens)?
6. **Order:** start with Phase 2 (design system) first, as recommended, or with the data-model work in Phase 6?

## 10. Recommended starting point

Phase 1, then Phase 2. They are independent of the algorithm work, they improve every later page, and they give a stable base for the heavier changes in Phases 6 to 9.
