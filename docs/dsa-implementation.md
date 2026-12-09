# Data structures and algorithms: where and why

All in `com.trainbooking.dsa` (pure Java, tested in `DsaTest`) unless noted.

| Concept | Class / use | Complexity | Why it is the right tool |
|---|---|---|---|
| Trie | `Trie` in `StationIndex`: names, codes and cities as keys | insert O(L), prefix lookup O(L + results) | Autocomplete without scanning every station |
| Levenshtein distance | `LevenshteinDistance` (two rolling rows, early exit at `max`) used for "did you mean" when the prefix finds nothing | O(a x b) time, O(min) memory | Typo tolerance (`maduari` -> Madurai) |
| LRU cache | `LruCache`: hash map + hand-written doubly linked list, TTL, sentinels; used for station search results and for rate-limit buckets | get/put/evict O(1) | Bounded memory, hot keys stay |
| Bit manipulation | `SegmentMask`: one bit per route segment, conflict check = one AND | O(1) per seat | Replaces a row per (seat, segment): 1 row per seat per run, atomic update |
| Greedy allocation | `SeatAllocator`: score = berth preference (100) + same coach (50) + best-fit (10, keeps empty seats for long journeys) | O(passengers x free seats) | Good family seating, fewer fragmented seats |
| Binary search | `Searching.lowerBound` | O(log n) | Sorted lookups |
| Bounded heap top-K | `Searching.topK` used by the dashboard's top routes | O(n log k) | Avoids sorting everything |
| Token bucket | `TokenBucket` in `RateLimitFilter` (auth: 20/min, writes: 120/min per address) | O(1) | Allows bursts, bounds rate, gives Retry-After |
| Graph BFS / DFS / Dijkstra / Floyd-Warshall / cycle detection | `Graph`: `minHops` used by the journey planner as a reachability pre-check; others tested | BFS O(V+E) | Network analysis |
| Prefix sums | `PrefixSums` (cumulative km; distance between any two stops in O(1)) | build O(n), query O(1) | Fare distance |
| Priority queue + FIFO | waiting list: ordered by (priority desc, id) in SQL; promotion scans in that order | O(w) per release | Fairness |
| Hashing | idempotency key, event ids, SHA-256 reset tokens, HMAC | O(1) | Exactly-once effects |
| Circuit breaker / retry | `common/CircuitBreaker` | O(1) | Protects the gateway call |

## Not built
Segment tree, Bloom filter, A*, dynamic-programming group packing, consistent hashing, a UI undo stack (marked optional in the plan).
