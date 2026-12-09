# **Train Ticket Booking System – End-to-End System Design & DSA**

Spark, a train ticket booking application similar to IRCTC is an excellent project for learning **Data Structures and Algorithms (DSA), System Design, Database Management, Concurrency, Distributed Systems, Security and Full Stack Development**.

Instead of developing it as a simple CRUD application, you can develop it as a production-oriented system that solves real-world engineering problems, such as:

- How to find trains between two stations efficiently.
- How to allocate seats to multiple passengers.
- How to prevent two users from booking the same seat simultaneously.
- How to manage waiting lists and cancellations.
- How to handle thousands of concurrent booking requests.
- How to maintain consistency between booking and payment services.
- How to recover from server, network and payment failures.
- How to scale the application during peak booking hours.

Every feature should help you understand not only **how to implement something, but also why a particular algorithm, data structure or architectural pattern is necessary.**

# **1. Complete application architecture**

Target high-level architecture. Services are logical boundaries and do not all need to be independently deployed initially.

## **2. Recommended technology stack**

Considering your experience with React, Angular, C#, Kotlin, Quarkus, Kafka and microservices, you can use this project to strengthen your backend engineering and system design knowledge.

| Layer             | Technology              | Purpose                             |
| ----------------- | ----------------------- | ----------------------------------- |
| Frontend          | React + TypeScript      | Passenger and admin portals         |
| Backend           | Java 21 + Spring Boot   | Business logic and REST APIs        |
| Database          | PostgreSQL              | Transactions and persistent storage |
| Cache             | Redis                   | Fast searches and temporary data    |
| Message broker    | Apache Kafka            | Asynchronous event processing       |
| API Gateway       | Spring Cloud Gateway    | Routing and rate limiting           |
| Authentication    | Spring Security + JWT   | Authentication and authorization    |
| Payment           | Sandbox payment gateway | Payment and refund simulation       |
| API documentation | Swagger / OpenAPI       | API testing and documentation       |
| Testing           | JUnit, Testcontainers   | Unit and integration testing        |
| Load testing      | k6 / JMeter             | Concurrent booking simulation       |
| Containerization  | Docker                  | Application packaging               |
| Orchestration     | Kubernetes              | Scaling and availability            |
| Monitoring        | Prometheus + Grafana    | Application performance             |
| Tracing           | OpenTelemetry           | Distributed request tracing         |
| CI/CD             | GitHub Actions          | Automated build and deployment      |

I have selected Java and Spring Boot as the reference backend stack to help you deepen your knowledge of concurrency, JVM internals and backend system design. You can implement the same architecture using C#/.NET or Kotlin/Quarkus.

# **3. Functional and non-functional requirements**

## **Functional requirements (FR)**

These describe what the application should do.

| Module              | Features                                           |
| ------------------- | -------------------------------------------------- |
| User management     | Registration, login, profile, saved passengers     |
| Station management  | Station name, code, city, autocomplete             |
| Train management    | Train number, name, coaches, classes               |
| Route management    | Stations, stops, distance, arrival and departure   |
| Schedule management | Operating days, journey dates, delays              |
| Train search        | Source, destination, date, class, quota            |
| Seat availability   | Available, reserved, booked, waiting list          |
| Fare calculation    | Base fare, distance, class, charges                |
| Ticket booking      | Passenger details, seat allocation, PNR            |
| Payment             | Payment initiation, verification, failure handling |
| Waiting list        | Queue position, automatic confirmation             |
| Cancellation        | Full and partial cancellation                      |
| Refund              | Refund calculation and processing                  |
| Notifications       | Email, SMS, booking status                         |
| Admin dashboard     | Train management, revenue, booking reports         |
| Journey tracking    | Simulated train location and delay updates         |

## **Non-functional requirements (NFR)**

These describe how well the application should work.

| Requirement     | Meaning in this project                              |
| --------------- | ---------------------------------------------------- |
| Scalability     | Support increasing numbers of passengers             |
| Availability    | Keep the application accessible during failures      |
| Consistency     | Never confirm the same seat for overlapping journeys |
| Performance     | Return train search results quickly                  |
| Reliability     | Avoid losing booking or payment information          |
| Security        | Protect passenger and transaction details            |
| Fault tolerance | Recover when a service fails                         |
| Maintainability | Modify modules without breaking unrelated features   |
| Observability   | Identify errors and performance bottlenecks          |
| Durability      | Preserve confirmed bookings after server restarts    |
| Idempotency     | Prevent duplicate bookings and payments on retries   |

Example engineering targets for your project:

Search latency (p95)

# **≤ 300 ms**

Concurrent users

# **10,000**

Overlapping double bookings

# **0**

Availability target

# **99.9%**

These are proposed learning and load-testing targets, not measured performance results.

# **4. Complete end-to-end booking flow**

Now, we can break down each stage and understand which DSA concepts and system design patterns are involved.

# **5. Module-wise implementation with DSA and System Design**

## **Module 1: User registration and authentication**

**Implementation:** Registration, login, logout, forgot password, passenger profile, role-based access control and session management.

| Concept       | Category      | Why it is needed                                 |
| ------------- | ------------- | ------------------------------------------------ |
| Hash Map      | DSA           | Fast lookup of user or session information       |
| Hashing       | Security      | Secure password storage using Argon2id or bcrypt |
| JWT           | System Design | Token-based authentication                       |
| RBAC          | System Design | Separate passenger and admin permissions         |
| Rate Limiting | System Design | Prevent brute-force login attempts               |
| Redis         | System Design | Session and rate-limit storage                   |
| Unique Index  | Database      | Prevent duplicate email registrations            |

**Real-world scenario:** A user attempts to log in 100 times within a minute. The rate limiter restricts excessive requests to protect the authentication service.

## **Module 2: Station search and autocomplete**

When a user enters `TEN`, the application should suggest matching railway stations.

Interactive station search example

**Tirunelveli Junction**

TEN

**Tenkasi Junction**

TSI

### **DSA: Trie data structure**

Trie representation of station codes for prefix-based searching.

| Concept              | Why it is needed                   |
| -------------------- | ---------------------------------- |
| Trie                 | Prefix-based autocomplete          |
| Hash Map             | Exact station-code lookup          |
| String Matching      | Search station names               |
| Levenshtein Distance | Handle spelling mistakes           |
| Sorting              | Rank matching station results      |
| Redis Cache          | Avoid repeated database queries    |
| Debouncing           | Avoid API calls on every keystroke |

**Time complexity:**

- Linear prefix search: O(N × L)
- Trie prefix lookup: O(L), plus the cost of collecting matching results.

N represents the number of stations and L represents the input length.

## **Module 3: Train route management**

A railway network is not simply a list of stations. It is a connected network where multiple routes can exist between two destinations.

Illustrative weighted graph, not an actual railway route map or verified distances.

### **DSA: Graph algorithms**

Each station is a **vertex**, and each connection between stations is an **edge**.

| Algorithm            | Purpose                                                  |
| -------------------- | -------------------------------------------------------- |
| Adjacency List       | Represent the railway network efficiently                |
| BFS                  | Find routes with the fewest edges in an unweighted graph |
| DFS                  | Explore possible connections                             |
| Dijkstra's Algorithm | Find the lowest-distance or lowest-cost path             |
| A\* Algorithm        | Optimize pathfinding using a suitable heuristic          |
| Priority Queue       | Process the next lowest-cost station                     |
| Floyd-Warshall       | Precompute shortest paths for a small network            |
| Cycle Detection      | Prevent invalid repeated-route traversal                 |

**Important:** Finding the shortest railway path does not mean a bookable train operates on that path. Actual journey planning must also consider train schedules, departure times, transfer times and seat availability.

For direct train searches, indexed database queries are generally more appropriate than running Dijkstra for every request.

## **Module 4: Train search, filtering and sorting**

The passenger selects:

Source: Tenkasi\
Destination: Chennai\
Journey date: Selected date\
Travel class: Sleeper / AC\
Quota: General / Tatkal

### **Train search simulation**

Tenkasi to Chennai · Fictional train data

Lowest fareFastestAvailability

Show available trains only

**Train C (10003)**

08:00 departure · 14 hours

Waiting list

## **₹380**

**Train A (10001)**

17:00 departure · 12 hours

24 seats available

## **₹450**

**Train D (10004)**

21:00 departure · 11 hours

8 seats available

## **₹550**

**Train B (10002)**

19:30 departure · 10 hours

12 seats available

## **₹650**

| Concept         | Category       | Purpose                                   |
| --------------- | -------------- | ----------------------------------------- |
| Sorting         | DSA            | Sort by fare, duration or departure       |
| Binary Search   | DSA            | Search ordered departure times            |
| Heap            | DSA            | Retrieve top K cheapest or fastest trains |
| Hash Set        | DSA            | Remove duplicate train results            |
| Inverted Index  | DSA / Database | Find trains serving particular stations   |
| Composite Index | Database       | Optimize station and date queries         |
| Pagination      | System Design  | Avoid returning thousands of results      |
| Cache-Aside     | System Design  | Cache frequently searched train data      |
| Read Replica    | System Design  | Distribute read-heavy traffic             |

### **Backend search logic**

The system must check whether:

1. The train stops at the source station.
2. The train stops at the destination station.
3. The source station appears before the destination.
4. The train operates on the selected journey date.
5. The selected travel class exists.

For example, if a train travels from Tenkasi to Chennai, it should not be returned for Chennai to Tenkasi unless a valid reverse-direction service exists.

# **6. Seat availability and allocation**

This is one of the most important modules in the entire project.

A common beginner mistake is to consider a seat unavailable for the entire journey once it has been booked. In reality, a seat can be allocated to different passengers on non-overlapping route segments.

Consider the following route:

Passenger A books Tenkasi to Madurai. Passenger B books Madurai to Chennai. Both can use the same seat without any conflict.

### **DSA concepts required**

| Concept          | Why it is needed                                   |
| ---------------- | -------------------------------------------------- |
| Arrays           | Represent coaches and seats                        |
| Matrix           | Represent seat occupancy across journey segments   |
| Bitmask          | Efficiently store occupied route segments          |
| Interval Tree    | Detect overlapping seat reservations               |
| Segment Tree     | Query and update segment-level capacity            |
| Greedy Algorithm | Select suitable seats using allocation preferences |
| Hash Map         | Retrieve seat details using seat identifiers       |

## **Interactive seat allocation using bitmask**

Each route segment is represented by one bit.

### **Seat S1-01**

&#x20;Reset

Boarding stationTenkasi

DestinationMadurai

Occupied bitmask

# **0000**

Requested bitmask

# **0011**

Seat available for the selected journey.

Allocate seat

Try booking Tenkasi to Madurai first, and then Madurai to Chennai. Both bookings will succeed. An overlapping journey will be rejected.

### **Java implementation**

```
public class SeatAllocation {

    private long occupiedSegments = 0;

    public synchronized boolean bookSeat(
            int source, int destination) {

        if (source < 0 || destination <= source
                || destination > 63) {
            throw new IllegalArgumentException(
                "Invalid route segment");
        }

        long requestedSegments =
            ((1L << (destination - source)) - 1)
                << source;

        // Check overlapping reservations
        if ((occupiedSegments & requestedSegments) != 0) {
            return false;
        }

        // Reserve requested segments
        occupiedSegments |= requestedSegments;

        return true;
    }
}
```

For routes fitting into a fixed-width integer, the bitmask conflict check takes O(1) time. Longer routes can use a `BitSet`.

The above code demonstrates DSA and thread safety within a single Java process. It does not provide distributed concurrency protection across multiple backend instances.

# **7. Concurrent booking and double-booking prevention**

Imagine there is only one seat available and two passengers try to book it simultaneously.

Without concurrency control, both users could read the seat as available and both could successfully book it. This problem is called a **race condition**.

## **System design and concurrency concepts**

| Concept               | Purpose                                       |
| --------------------- | --------------------------------------------- |
| Race Condition        | Understand simultaneous access problems       |
| Critical Section      | Protect shared seat inventory                 |
| Mutex                 | Allow one thread to enter a protected section |
| Semaphore             | Control concurrent resource access            |
| Pessimistic Locking   | Lock inventory before modifying it            |
| Optimistic Locking    | Detect concurrent updates using a version     |
| Atomic Operations     | Ensure indivisible updates                    |
| Distributed Lock      | Coordinate access across server instances     |
| ACID Transactions     | Maintain database consistency                 |
| Deadlock Prevention   | Avoid circular locking dependencies           |
| Transaction Isolation | Control visibility of concurrent changes      |

### **Database-level solution**

```
BEGIN;

SELECT occupied_segments
FROM seat_inventory
WHERE trip_id = 1001
  AND seat_id = 25
FOR UPDATE;

-- Check requested route segments.
-- If available, create the seat hold.
-- Update occupied_segments.

COMMIT;
```

The inventory row is locked until the transaction completes.

For group bookings, acquire seat locks in a consistent order to reduce deadlocks. Keep transactions short, and never keep a database transaction open while waiting for the passenger to complete payment.

**Recommended approach:** PostgreSQL transactions should be the authoritative mechanism for preventing double bookings. Redis can accelerate access, but a Redis cache alone must not determine final seat ownership.

# **8. Temporary seat reservation and expiry**

When a passenger selects a seat, the system should temporarily reserve it while payment is being completed.

### **Seat reservation expiry simulator**

Reservation duration

**5 minutes**

Elapsed time

**2 minutes**

# **3 min remaining**

The seat is temporarily unavailable to other passengers.

| Concept              | Purpose                                          |
| -------------------- | ------------------------------------------------ |
| Min Heap             | Process reservations in expiry-time order        |
| Priority Queue       | Retrieve the next expiring reservation           |
| TTL                  | Automatically expire temporary cache entries     |
| Background Scheduler | Release expired reservations                     |
| State Machine        | Manage valid reservation transitions             |
| Delayed Processing   | Trigger reservation expiry                       |
| Atomic Update        | Prevent expiry and confirmation from conflicting |

The database stores an `expires_at` timestamp. A background worker identifies expired holds and releases their seats through a transaction.

Redis TTL can support fast temporary lookups, but expiry processing should not rely exclusively on Redis notifications.

# **9. Fare calculation engine**

Ticket prices can depend on travel distance, travel class, passenger category, quota, taxes and additional charges.

### **Fare calculation simulator**

Journey distance

**500 km**

Travel class

Sleeper

AC 3 Tier

AC 2 Tier

AC First Class

Passengers

**1**

Include Tatkal surcharge

Base fare

₹325.00

Reservation charges

₹40.00

Additional surcharge

₹0.00

**Total fare**

# **₹365.00**

Illustrative pricing rules for project implementation, not official Indian Railways fares.

| Concept          | Purpose                                              |
| ---------------- | ---------------------------------------------------- |
| Strategy Pattern | Different pricing rules for different classes        |
| Factory Pattern  | Select the appropriate fare calculator               |
| Rule Engine      | Configure discounts and surcharges                   |
| Prefix Sum       | Calculate distance between route stations            |
| BigDecimal       | Avoid floating-point errors in monetary calculations |
| Versioning       | Preserve fare rules applied to previous bookings     |

For example, instead of writing a large number of `if-else` conditions inside one function, create separate pricing strategies.

```
public interface FareStrategy {
    BigDecimal calculateFare(Journey journey);
}
```

Implementations could include `SleeperFareStrategy`, `ACFareStrategy` and `TatkalFareStrategy`.

# **10. Payment processing and distributed transactions**

A booking involves multiple operations that may belong to different services.

Saga pattern: coordinate distributed operations using local transactions and compensating actions.

### **System design concepts**

| Concept              | Why it is needed                               |
| -------------------- | ---------------------------------------------- |
| Saga Pattern         | Coordinate booking, inventory and payment      |
| Idempotency Key      | Prevent duplicate payment or booking requests  |
| Webhooks             | Receive payment gateway updates                |
| Retry with Backoff   | Recover from temporary network failures        |
| Circuit Breaker      | Stop repeated calls to failing services        |
| Transactional Outbox | Reliably publish committed database changes    |
| Dead Letter Queue    | Store events that repeatedly fail              |
| Eventual Consistency | Synchronize independent service states         |
| Reconciliation       | Resolve mismatches between payment and booking |

### **Failure scenarios you should implement**

| Scenario                              | Expected behaviour                                |
| ------------------------------------- | ------------------------------------------------- |
| Payment successful                    | Confirm booking if reservation remains valid      |
| Payment failed                        | Release reservation and mark booking failed       |
| Payment timeout                       | Verify gateway status before deciding the outcome |
| Duplicate payment callback            | Process the event only once logically             |
| Payment successful after hold expiry  | Attempt safe reallocation or initiate refund      |
| Booking service crashes after payment | Recover through durable events and reconciliation |
| Notification fails                    | Retry notification without cancelling the ticket  |

This module teaches you why a distributed system cannot depend on a single database transaction across every service.

# **11. Waiting list management**

When all seats are booked, passengers can join a waiting list.

### **DSA: Queue – FIFO**

### **Waiting list simulation**

Assumption: all passengers request the same journey and class.

WL1

**Passenger A**

Booking #101

Waiting

WL2

**Passenger B**

Booking #102

Waiting

WL3

**Passenger C**

Booking #103

Waiting

WL4

**Passenger D**

Booking #104

Waiting

Join waiting list

Release one seat

| Data Structure | Application                                   |
| -------------- | --------------------------------------------- |
| Queue          | First-come, first-served waiting list         |
| Priority Queue | Configurable quota and priority rules         |
| Deque          | Efficient insertion and removal at either end |
| Hash Map       | Locate a passenger's waiting-list record      |
| Ordered Set    | Maintain ordered waiting-list entries         |

Basic queue insertion and removal can take O(1) time. Priority queue insertion and removal generally take O(log N).

In the actual implementation, the waiting list must be persistent. A released seat must match the passenger's journey segments, class and applicable quota rules before confirmation.

# **12. PNR generation and booking status**

PNR is a unique reference used to retrieve booking details.

| Concept           | Purpose                                   |
| ----------------- | ----------------------------------------- |
| Database Sequence | Generate unique booking identifiers       |
| Snowflake ID      | Generate distributed internal identifiers |
| Unique Constraint | Prevent duplicate PNR values              |
| Hash Map          | Fast in-memory lookup                     |
| B-Tree Index      | Efficient database lookup                 |
| State Machine     | Control booking status transitions        |

### **Booking lifecycle**

Simplified booking state machine. In production, payment, refund and passenger reservation states should be tracked separately.

State machines prevent invalid operations, such as confirming an already expired reservation or cancelling an already refunded booking.

# **13. Ticket cancellation and refund**

When a passenger cancels a ticket, the system should validate cancellation eligibility, calculate the refund, release the booked segments, check the waiting list, promote an eligible passenger, initiate the refund and send notifications.

| Concept                   | Purpose                               |
| ------------------------- | ------------------------------------- |
| Bitwise Operations        | Release specific occupied segments    |
| Interval Operations       | Update partial journey reservations   |
| Queue                     | Promote waiting passengers            |
| Strategy Pattern          | Apply different cancellation policies |
| Saga Pattern              | Coordinate cancellation and refund    |
| Idempotency               | Prevent duplicate refunds             |
| Event-Driven Architecture | Notify dependent services             |
| Audit Logging             | Maintain cancellation history         |

Partial cancellation should also be supported. For example, if four passengers are booked under one PNR, cancelling one passenger must not cancel the remaining three.

# **14. Event-driven architecture using Kafka**

Kafka allows independent services to communicate asynchronously.

### **Kafka concepts to implement**

| Concept             | Why it is needed                                    |
| ------------------- | --------------------------------------------------- |
| Producer            | Publish booking and payment events                  |
| Consumer            | Process events from other services                  |
| Topic               | Organize events by domain                           |
| Partition           | Enable parallel event processing                    |
| Consumer Group      | Distribute work across instances                    |
| Offset              | Track processed events                              |
| Partition Key       | Maintain ordering within a partition                |
| Event Replay        | Recover or rebuild derived data                     |
| Outbox Pattern      | Avoid database and event-publishing inconsistencies |
| Idempotent Consumer | Prevent duplicate event side effects                |

Example event:

```
{
  "eventId": "evt-10001",
  "eventType": "BOOKING_CONFIRMED",
  "bookingId": "BK-10001",
  "pnr": "1234567890",
  "tripId": 501,
  "passengerCount": 2,
  "amount": 1200,
  "status": "CONFIRMED"
}
```

When a booking is confirmed, notification and analytics services can process the event independently without delaying the booking response.

# **15. Database design – Low-Level Design**

## **Entity relationship diagram**

Conceptual core entity layout. Foreign-key fields describe the primary relationships; the full schema also includes route and schedule tables.

### **Required database tables**

| Table            | Responsibility                |
| ---------------- | ----------------------------- |
| users            | User accounts                 |
| roles            | Access control                |
| stations         | Railway station information   |
| trains           | Train master data             |
| train_routes     | Ordered route stations        |
| train_schedules  | Operating days and timings    |
| train_trips      | Date-specific train journeys  |
| coaches          | Coach information             |
| seats            | Physical seat information     |
| seat_inventory   | Trip-specific seat occupancy  |
| seat_holds       | Temporary reservations        |
| bookings         | Booking and PNR information   |
| passengers       | Passenger details             |
| seat_allocations | Passenger-to-seat assignments |
| payments         | Payment transactions          |
| waiting_list     | Pending seat requests         |
| cancellations    | Cancellation history          |
| refunds          | Refund transactions           |
| fare_rules       | Pricing policies              |
| notifications    | Notification history          |
| outbox_events    | Reliable event publishing     |
| audit_logs       | System activity history       |

### **Database concepts to learn**

| Concept              | Application                                            |
| -------------------- | ------------------------------------------------------ |
| Normalization        | Avoid unnecessary duplicate data                       |
| Primary Key          | Uniquely identify records                              |
| Foreign Key          | Maintain relationships                                 |
| B-Tree               | Efficient indexed lookups                              |
| Composite Index      | Optimize multi-column queries                          |
| ACID                 | Protect booking transactions                           |
| Isolation Levels     | Handle concurrent transactions                         |
| Connection Pooling   | Reuse database connections                             |
| Query Execution Plan | Identify slow queries                                  |
| Partitioning         | Separate large booking datasets                        |
| Replication          | Improve availability and read capacity                 |
| Sharding             | Distribute data when one database becomes insufficient |
| MVCC                 | Manage concurrent reads and writes                     |

Example indexes:

```
CREATE UNIQUE INDEX idx_booking_pnr
ON bookings(pnr);

CREATE INDEX idx_trip_train_date
ON train_trips(train_id, journey_date);

CREATE INDEX idx_route_station_train
ON train_routes(station_id, train_id);

CREATE INDEX idx_hold_expiry
ON seat_holds(status, expires_at);
```

# **16. API design**

Use REST APIs to connect the frontend and backend.

| Method | Endpoint                       | Purpose                     |
| ------ | ------------------------------ | --------------------------- |
| POST   | `/api/auth/register`           | Register user               |
| POST   | `/api/auth/login`              | Authenticate user           |
| GET    | `/api/stations/search`         | Station autocomplete        |
| GET    | `/api/trains/search`           | Search trains               |
| GET    | `/api/trains/{id}/route`       | Get train route             |
| GET    | `/api/trips/{id}/availability` | Check seat availability     |
| POST   | `/api/fares/quote`             | Calculate ticket fare       |
| POST   | `/api/bookings/hold`           | Reserve seats temporarily   |
| POST   | `/api/payments/initiate`       | Initiate payment            |
| POST   | `/api/payments/webhook`        | Verify payment events       |
| GET    | `/api/bookings/{pnr}`          | Retrieve booking status     |
| GET    | `/api/users/me/bookings`       | Get booking history         |
| POST   | `/api/bookings/{id}/cancel`    | Cancel booking              |
| GET    | `/api/refunds/{id}`            | Track refund                |
| GET    | `/api/waitlist/{id}`           | Check waiting-list position |
| POST   | `/api/admin/trains`            | Create train                |
| POST   | `/api/admin/schedules`         | Create train schedule       |

Include API versioning, request validation, standardized error responses, pagination, authorization and idempotency keys.

# **17. Caching strategy using Redis**

Without caching, every passenger search request may directly access the database.

### **DSA and caching concepts**

| Concept                   | Purpose                                               |
| ------------------------- | ----------------------------------------------------- |
| Hash Map                  | Fast key-value access                                 |
| Doubly Linked List        | Implement LRU cache                                   |
| LRU                       | Evict least recently used data                        |
| LFU                       | Evict least frequently used data                      |
| TTL                       | Expire outdated cache entries                         |
| Cache-Aside               | Load data into cache on demand                        |
| Cache Invalidation        | Remove stale information                              |
| Cache Stampede Protection | Avoid simultaneous database reloads                   |
| Bloom Filter              | Optionally reduce lookups for nonexistent identifiers |

### **What should be cached?**

| Data                    | Suggested caching approach    |
| ----------------------- | ----------------------------- |
| Station list            | Long TTL                      |
| Train routes            | Long TTL with invalidation    |
| Train schedules         | Medium TTL                    |
| Search results          | Short TTL                     |
| Fare rules              | Versioned cache               |
| Seat availability       | Very short TTL; advisory only |
| Final booking ownership | Authoritative database        |

# **18. Rate limiting and peak-hour traffic**

During Tatkal-style booking hours, many users may attempt to book tickets simultaneously.

The application needs to protect its backend from traffic spikes.

| Algorithm            | Purpose                                             |
| -------------------- | --------------------------------------------------- |
| Token Bucket         | Allow controlled bursts of requests                 |
| Leaky Bucket         | Smooth traffic into a steady processing rate        |
| Fixed Window Counter | Limit requests per fixed interval                   |
| Sliding Window       | More accurately enforce rolling request limits      |
| Queue                | Buffer requests when processing capacity is limited |
| Backpressure         | Prevent downstream service overload                 |

### **Rate limiter simulator**

Incoming requests / second

**1,500**

Configured request limit / second

**1,000**

Accepted requests

# **1,000**

Rate-limited requests

# **500**

Simplified per-second admission model. Rejected requests can receive HTTP 429 with retry guidance.

Also implement horizontal scaling, load balancing, bounded thread pools, asynchronous processing and a virtual waiting room for high-demand booking periods.

# **19. Scalability and capacity estimation**

Capacity estimation is an important part of system design interviews. Before designing infrastructure, estimate how much traffic and storage your system needs.

### **System capacity calculator**

Daily active users

**1,00,000**

API requests per user / day

**20**

Peak traffic multiplier

**10x**

Users making one booking

**10%**

Daily API requests

# **20,00,000**

Average requests / sec

# **23.1**

Peak requests / sec

# **232**

Bookings / day

# **10,000**

Annual booking records

# **3.65 M**

Annual raw booking storage

# **7.30 GB**

Assumes 2 KB per booking record. Excludes indexes, passenger records, logs, backups and replication overhead.

### **Horizontal scaling architecture**

| System Design Concept  | Why it is needed                       |
| ---------------------- | -------------------------------------- |
| Vertical Scaling       | Increase CPU and memory                |
| Horizontal Scaling     | Add more application instances         |
| Round Robin            | Distribute requests across servers     |
| Least Connections      | Prefer less busy instances             |
| Consistent Hashing     | Distribute cache or shard keys         |
| Database Replication   | Increase read capacity                 |
| Database Sharding      | Distribute large datasets              |
| Auto Scaling           | Adjust instances according to workload |
| Health Checks          | Remove unhealthy instances             |
| Stateless Architecture | Allow any instance to handle requests  |

# **20. Security implementation**

A train booking system handles passenger details and financial transactions, so security must be included from the beginning.

| Security concept   | Implementation                               |
| ------------------ | -------------------------------------------- |
| Authentication     | JWT and refresh-token rotation               |
| Authorization      | Role and permission checks                   |
| IDOR Protection    | Verify booking ownership on every request    |
| SQL Injection      | Parameterized queries                        |
| XSS Protection     | Output encoding and content security policy  |
| CSRF Protection    | Protect cookie-authenticated operations      |
| Password Security  | Argon2id or bcrypt                           |
| Data Encryption    | TLS and encryption at rest                   |
| Secrets Management | Vault or secure secret storage               |
| Payment Security   | Verify webhook signatures                    |
| Bot Protection     | Rate limiting and risk-based CAPTCHA         |
| Audit Trail        | Record critical operations                   |
| Input Validation   | Validate every request on the server         |
| Data Privacy       | Minimize sensitive passenger data collection |

For example, changing the booking ID in a URL must never allow one passenger to view another passenger's ticket.

# **21. Design patterns to implement**

| Design Pattern          | Where to implement                                          |
| ----------------------- | ----------------------------------------------------------- |
| Singleton               | Shared stateless application components                     |
| Factory                 | Payment gateway selection                                   |
| Strategy                | Fare and refund calculations                                |
| Observer                | Booking status notifications                                |
| Builder                 | Construct complex booking objects                           |
| Adapter                 | Integrate external payment providers                        |
| Repository              | Separate database access                                    |
| State                   | Booking lifecycle management                                |
| Chain of Responsibility | Booking validation pipeline                                 |
| Facade                  | Simplify complex booking operations                         |
| Saga                    | Distributed booking transactions                            |
| Circuit Breaker         | External service failure handling                           |
| CQRS                    | Separate booking writes from reporting reads when justified |
| Transactional Outbox    | Reliable Kafka event publishing                             |

Avoid implementing a design pattern just because it exists. Each pattern should solve an identifiable problem.

# **22. Testing strategy**

| Testing type        | What to test                                |
| ------------------- | ------------------------------------------- |
| Unit Testing        | Fare calculation, bitmask, route algorithms |
| Integration Testing | Database transactions, Redis, Kafka         |
| API Testing         | Request validation and response correctness |
| End-to-End Testing  | Search to booking confirmation              |
| Concurrency Testing | Multiple users booking the same seat        |
| Load Testing        | Thousands of concurrent users               |
| Stress Testing      | Behaviour beyond maximum capacity           |
| Spike Testing       | Sudden increase in booking traffic          |
| Security Testing    | IDOR, injection and unauthorized access     |
| Chaos Testing       | Service, network and broker failures        |
| Regression Testing  | Existing features after new changes         |

### **Critical test cases**

| Test case                                               | Expected result                                  |
| ------------------------------------------------------- | ------------------------------------------------ |
| 100 users attempt to book one seat for the same segment | Only one active seat reservation succeeds        |
| Two users book non-overlapping segments                 | Both can use the same seat                       |
| Payment callback arrives twice                          | No duplicate booking                             |
| Reservation expires during payment                      | Reconcile safely without double booking          |
| Passenger cancels confirmed ticket                      | Correct segments released                        |
| Waiting-list passenger becomes eligible                 | Seat assigned exactly once logically             |
| Redis becomes unavailable                               | Authoritative booking consistency remains intact |
| Kafka becomes unavailable                               | Committed events remain in the outbox for retry  |
| Database transaction fails                              | No partial seat allocation                       |
| Backend crashes after payment                           | Booking recovery or refund initiated             |

# **23. Complete DSA learning checklist through this project**

You can use this as your implementation and learning tracker.

DSA implementation progress

# **0 / 28**

# **0%**

AllBasicIntermediateAdvanced

**Arrays and Matrix**

Coach and seat representation

**Hash Map**

Station and booking lookup

**Hash Set**

Duplicate detection

**Linked List**

LRU cache implementation

**Stack**

Undo operations in admin route editing

**Queue**

Waiting-list management

**Deque**

Double-ended queue operations

**Sorting**

Train fare and duration ranking

**Binary Search**

Ordered schedule lookup

**Trie**

Station autocomplete

**Heap / Priority Queue**

Top K trains and reservation expiry

**Graph**

Railway network representation

**BFS**

Minimum-hop network search

**DFS**

Route exploration

**Dijkstra**

Weighted route optimization

**A\***

Heuristic route optimization

**Greedy Algorithm**

Seat preference allocation

**Dynamic Programming**

Optional group seat optimization

**Bit Manipulation**

Segment-based seat allocation

**Interval Tree**

Overlapping journey detection

**Segment Tree**

Segment capacity queries

**Prefix Sum**

Route distance calculation

**String Matching**

Station name search

**Levenshtein Distance**

Spelling correction

**LRU Cache**

Frequently accessed train data

**Bloom Filter**

Optional nonexistent-record filtering

**Token Bucket**

API rate limiting

**Consistent Hashing**

Distributed cache partitioning

&#x20;Copy progress as TSV

Not every algorithm is necessary for production. Some, such as A\*, dynamic programming, interval trees and Bloom filters, are optional learning extensions that should only be introduced when their use case justifies them.

# **24. Complete System Design learning checklist**

System design implementation progress

# **0 / 30**

# **0%**

**Requirement Analysis**

Functional and non-functional requirements

**Capacity Estimation**

Traffic, storage and bandwidth

**HLD**

Service boundaries and architecture

**LLD**

Classes, interfaces and design patterns

**Database Design**

ER diagrams, normalization and indexes

**API Design**

REST, validation and versioning

**Concurrency**

Race conditions, locks and atomicity

**ACID Transactions**

Consistent seat inventory

**Caching**

Redis and invalidation strategies

**Load Balancing**

Distribute incoming requests

**Rate Limiting**

Control peak-hour traffic

**Horizontal Scaling**

Multiple application instances

**Microservices**

Independent service boundaries

**Event-Driven Architecture**

Kafka producers and consumers

**Saga Pattern**

Distributed transaction coordination

**Transactional Outbox**

Reliable event publication

**Idempotency**

Safe retries and duplicate handling

**CAP Theorem**

Distributed consistency trade-offs

**Eventual Consistency**

Synchronize derived service states

**Database Replication**

Read scaling and availability

**Database Partitioning**

Large dataset management

**Fault Tolerance**

Retries, circuit breakers and recovery

**Security**

Authentication, authorization and privacy

**Observability**

Logs, metrics and tracing

**Docker**

Containerize application services

**Kubernetes**

Deployment and orchestration

**CI/CD**

Automated testing and deployment

**Performance Testing**

Load, stress and concurrency testing

**Disaster Recovery**

Backup, restore and recovery planning

**System Design Documentation**

Architecture decisions and trade-offs

&#x20;Copy progress as TSV

# **25. Project implementation roadmap – 90 days**

Considering your daily three-hour DSA and System Design learning plan, you can combine theoretical learning with practical project implementation.

**01. Planning and foundation**

Days 1–10

Requirements, capacity estimation, HLD, LLD, database design and authentication.

**02. Railway management**

Days 11–20

Stations, trains, schedules, coaches, Trie, graphs and route algorithms.

**03. Search and inventory**

Days 21–35

Search APIs, sorting, caching, bitmask, seat allocation and concurrency.

**04. Booking and payments**

Days 36–50

Reservation expiry, fare calculation, PNR, payment, state machines and idempotency.

**05. Waiting list and cancellation**

Days 51–60

Queues, priority rules, partial cancellation, refund and notifications.

**06. Distributed architecture**

Days 61–75

Kafka, service extraction, Saga, outbox, rate limiting and fault tolerance.

**07. Production readiness**

Days 76–90

Security, load testing, Docker, Kubernetes, CI/CD and documentation.

### **Daily three-hour learning schedule**

Concept learning

45 min

Project implementation

90 min

Testing and debugging

30 min

Documentation

15 min

# **26. Recommended project development approach**

Do not start by creating 15 microservices, Kafka topics and Kubernetes configurations. That will increase infrastructure complexity before you have solved the actual business problems.

Instead, develop the project through four maturity levels.

**Level 1 – Modular Monolith**

React, Spring Boot and PostgreSQL. Implement all core features in separate business modules within one backend application.

Focus: DSA, OOP, database design, APIs and business logic.

**Level 2 – Optimized Application**

Introduce Redis, indexing, thread management, concurrency control, caching and performance testing.

Focus: Performance, consistency and scalability.

**Level 3 – Distributed System**

Extract suitable services, introduce Kafka, API Gateway, Saga, outbox and independent service databases.

Focus: Microservices, event-driven architecture and distributed transactions.

**Level 4 – Production-Oriented System**

Implement Docker, Kubernetes, monitoring, CI/CD, autoscaling, failure recovery and security testing.

Focus: DevOps, reliability and production engineering.

# **27. System design interview questions you can prepare through this project**

| Interview question                                  | Concept you should explain                      |
| --------------------------------------------------- | ----------------------------------------------- |
| How would you design IRCTC?                         | Complete HLD and LLD                            |
| How do you prevent double booking?                  | Concurrency and transactions                    |
| How can one seat be booked by two passengers?       | Non-overlapping intervals and bitmask           |
| How do you search trains efficiently?               | Indexing, Trie and graph algorithms             |
| How do you handle one lakh concurrent users?        | Scaling, caching and load balancing             |
| What happens if payment succeeds but booking fails? | Saga and reconciliation                         |
| What happens if Kafka sends duplicate events?       | Idempotent consumers                            |
| How do you manage expired reservations?             | TTL, scheduler and atomic updates               |
| How do you maintain waiting-list priority?          | Queue and priority queue                        |
| What happens if Redis goes down?                    | Cache fallback and database consistency         |
| Why use PostgreSQL instead of MongoDB?              | Transactional integrity and relational data     |
| How do you handle distributed transactions?         | Saga and compensating actions                   |
| How do you avoid database deadlocks?                | Consistent locking order and short transactions |
| Where would you apply CAP theorem?                  | Distributed inventory consistency               |
| Why choose microservices over a monolith?           | Architectural trade-offs                        |
| How do you ensure booking security?                 | RBAC, IDOR protection and validation            |
| How do you measure application performance?         | Throughput, latency and error rate              |

# **28. Final project deliverables**

At the end of this project, your GitHub repository should contain more than just source code.

```
train-ticket-booking/
│
├── frontend/
├── backend/
│   ├── auth/
│   ├── station/
│   ├── train/
│   ├── schedule/
│   ├── search/
│   ├── inventory/
│   ├── booking/
│   ├── payment/
│   ├── waitlist/
│   ├── cancellation/
│   └── notification/
│
├── dsa-implementations/
│   ├── trie/
│   ├── graph/
│   ├── bitmask/
│   ├── queue/
│   ├── heap/
│   ├── lru-cache/
│   └── rate-limiter/
│
├── database/
│   ├── migrations/
│   ├── seed-data/
│   └── indexes/
│
├── tests/
│   ├── unit/
│   ├── integration/
│   ├── concurrency/
│   └── load-testing/
│
├── infrastructure/
│   ├── docker/
│   ├── kubernetes/
│   ├── kafka/
│   └── monitoring/
│
├── docs/
│   ├── requirements.md
│   ├── capacity-estimation.md
│   ├── high-level-design.md
│   ├── low-level-design.md
│   ├── database-design.md
│   ├── api-documentation.md
│   ├── dsa-implementation.md
│   ├── concurrency-design.md
│   ├── failure-scenarios.md
│   ├── architecture-decisions.md
│   └── performance-report.md
│
└── README.md
```

## **What you will achieve through this project**

| Skill                 | Practical knowledge gained                             |
| --------------------- | ------------------------------------------------------ |
| DSA                   | Solve real-world problems using appropriate algorithms |
| Backend Engineering   | Develop reliable business logic                        |
| System Design         | Design scalable and fault-tolerant applications        |
| Database Engineering  | Optimize queries and maintain consistency              |
| Multithreading        | Understand concurrency and race conditions             |
| Distributed Systems   | Handle failures across independent services            |
| DevOps                | Deploy and monitor applications                        |
| Software Architecture | Make and explain architectural decisions               |
| Interview Preparation | Explain technical concepts using practical experience  |

**Project assumptions:** This roadmap is for an independent railway booking simulation, not an integration with the official IRCTC system. Train schedules, fare policies, quota rules and payment processing can initially use synthetic data and sandbox services. The architecture, performance targets and timeline are proposed choices rather than validated production requirements.

Since your goal is to become a language-agnostic software engineer and strengthen your DSA and System Design knowledge, this project can become a strong portfolio project. The most valuable outcome is not the number of technologies you use, but your ability to explain **what problem you encountered, why it occurred, which approach you selected, what alternatives you considered, and how you verified that your solution works.**