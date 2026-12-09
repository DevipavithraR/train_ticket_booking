package com.trainbooking.dsa;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.OptionalInt;
import java.util.Random;
import java.util.concurrent.atomic.AtomicLong;

import org.junit.jupiter.api.Test;

class DsaTest {

    @Test
    void trieFindsPrefixesInOrderAndIgnoresCase() {
        Trie<String> trie = new Trie<>();
        for (String s : List.of("Tenkasi", "Tirunelveli", "Tambaram", "Tiruchirappalli", "Madurai")) {
            trie.insert(s, s);
        }
        assertThat(trie.withPrefix("TI", 10)).containsExactly("Tiruchirappalli", "Tirunelveli");
        assertThat(trie.withPrefix("t", 2)).containsExactly("Tambaram", "Tenkasi");
        assertThat(trie.withPrefix("x", 5)).isEmpty();
    }

    @Test
    void levenshteinMatchesKnownDistancesAndStopsEarly() {
        assertThat(LevenshteinDistance.distance("kitten", "sitting", 5)).isEqualTo(3);
        assertThat(LevenshteinDistance.distance("tirunelvli", "tirunelveli", 2)).isEqualTo(1);
        assertThat(LevenshteinDistance.distance("madurai", "chennai", 2)).isEqualTo(3); // max + 1
        assertThat(LevenshteinDistance.closest("tenkas", List.of("tenkasi", "madurai"), 2)).isEqualTo(1);
    }

    @Test
    void lruEvictsLeastRecentlyUsedAndExpires() {
        AtomicLong now = new AtomicLong();
        LruCache<String, Integer> cache = new LruCache<>(2, now::get);
        cache.put("a", 1, 100);
        cache.put("b", 2, 100);
        cache.get("a"); // a is now most recent
        cache.put("c", 3, 100); // evicts b
        assertThat(cache.get("b")).isEmpty();
        assertThat(cache.get("a")).contains(1);
        assertThat(cache.get("c")).contains(3);
        now.set(100);
        assertThat(cache.get("a")).isEmpty(); // expired
        assertThat(cache.size()).isEqualTo(1);
    }

    @Test
    void segmentMaskDetectsOverlapOnlyForSharedSegments() {
        long chennaiToTrichy = SegmentMask.of(1, 3); // segments 1-2 and 2-3
        long trichyToMadurai = SegmentMask.of(3, 4); // segment 3-4
        assertThat(chennaiToTrichy).isEqualTo(0b0011);
        assertThat(trichyToMadurai).isEqualTo(0b0100);
        long seat = SegmentMask.reserve(0, chennaiToTrichy);
        assertThat(SegmentMask.conflicts(seat, trichyToMadurai)).isFalse();
        assertThat(SegmentMask.conflicts(seat, SegmentMask.of(2, 4))).isTrue();
        assertThat(SegmentMask.release(SegmentMask.reserve(seat, trichyToMadurai), chennaiToTrichy)).isEqualTo(0b0100);
        assertThatThrownBy(() -> SegmentMask.reserve(seat, SegmentMask.of(1, 2))).isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> SegmentMask.of(3, 3)).isInstanceOf(IllegalArgumentException.class);
        assertThat(SegmentMask.of(1, 64)).isEqualTo(Long.MAX_VALUE); // 63 segments
    }

    @Test
    void randomBookAndReleaseSequencesNeverOverlap() {
        Random random = new Random(7);
        long occupied = 0;
        List<Long> held = new ArrayList<>();
        for (int i = 0; i < 5000; i++) {
            if (!held.isEmpty() && random.nextInt(3) == 0) {
                occupied = SegmentMask.release(occupied, held.remove(random.nextInt(held.size())));
            } else {
                int from = 1 + random.nextInt(10);
                long mask = SegmentMask.of(from, from + 1 + random.nextInt(10));
                if (!SegmentMask.conflicts(occupied, mask)) {
                    occupied = SegmentMask.reserve(occupied, mask);
                    held.add(mask);
                }
            }
            long union = 0;
            for (long mask : held) {
                assertThat(union & mask).as("held masks must be disjoint").isZero();
                union |= mask;
            }
            assertThat(union).isEqualTo(occupied);
        }
    }

    @Test
    void allocatorHonoursBerthThenCoachThenBestFit() {
        long journey = SegmentMask.of(2, 3);
        var seats = List.of(
                new SeatAllocator.Candidate(1, 10, "UPPER", 0),
                new SeatAllocator.Candidate(2, 10, "LOWER", 0),
                new SeatAllocator.Candidate(3, 11, "LOWER", 0b0001), // touches the journey: best fit
                new SeatAllocator.Candidate(4, 11, "UPPER", 0b0010)); // conflicts with the journey
        assertThat(SeatAllocator.allocate(seats, journey, List.of("LOWER"))).containsExactly(3L);
        assertThat(SeatAllocator.allocate(seats, journey, List.of("UPPER"))).containsExactly(1L);
        assertThat(SeatAllocator.allocate(seats, journey, List.of("LOWER", "UPPER"))).containsExactly(3L, 1L);
        assertThat(SeatAllocator.allocate(seats, journey, List.of("", "", "", ""))).isEmpty(); // only three are free
    }

    @Test
    void lowerBoundAndTopK() {
        List<Integer> sorted = List.of(10, 20, 20, 30, 50);
        assertThat(Searching.lowerBound(sorted, 20, Integer::longValue)).isEqualTo(1);
        assertThat(Searching.lowerBound(sorted, 25, Integer::longValue)).isEqualTo(3);
        assertThat(Searching.lowerBound(sorted, 99, Integer::longValue)).isEqualTo(5);
        List<Integer> values = new Random(1).ints(500, 0, 10_000).boxed().toList();
        assertThat(Searching.topK(values, 7, Comparator.naturalOrder()))
                .isEqualTo(values.stream().sorted().limit(7).toList());
    }

    @Test
    void tokenBucketAllowsBurstThenRefills() {
        AtomicLong now = new AtomicLong();
        TokenBucket bucket = new TokenBucket(3, 1.0, now::get);
        assertThat(bucket.tryAcquire()).isTrue();
        assertThat(bucket.tryAcquire()).isTrue();
        assertThat(bucket.tryAcquire()).isTrue();
        assertThat(bucket.tryAcquire()).isFalse();
        assertThat(bucket.retryAfterSeconds()).isEqualTo(1);
        now.addAndGet(1_000_000_000L);
        assertThat(bucket.tryAcquire()).isTrue();
        assertThat(bucket.tryAcquire()).isFalse();
    }

    @Test
    void graphAlgorithmsAgree() {
        Graph<String> graph = new Graph<>();
        graph.addEdge("MS", "VM", 158);
        graph.addEdge("VM", "TPJ", 178);
        graph.addEdge("TPJ", "MDU", 157);
        graph.addEdge("MS", "TPJ", 400); // slower direct link
        graph.addEdge("MDU", "TEN", 157);

        assertThat(graph.minHops("MS", "MDU")).isEqualTo(OptionalInt.of(2));
        assertThat(graph.minHops("TEN", "MS")).isEqualTo(OptionalInt.empty());
        assertThat(graph.shortestDistances("MS").get("MDU")).isEqualTo(493.0);
        assertThat(graph.simplePaths("MS", "MDU", 4)).containsExactlyInAnyOrder(
                List.of("MS", "VM", "TPJ", "MDU"), List.of("MS", "TPJ", "MDU"));
        assertThat(graph.simplePaths("MS", "MDU", 2)).containsExactly(List.of("MS", "TPJ", "MDU"));
        assertThat(graph.hasCycle()).isFalse();

        Map<String, Map<String, Double>> all = graph.allPairs();
        for (String source : graph.vertices()) {
            graph.shortestDistances(source).forEach((target, distance) ->
                    assertThat(all.get(source).get(target)).isEqualTo(distance));
        }

        graph.addEdge("TEN", "MS", 1);
        assertThat(graph.hasCycle()).isTrue();
        assertThat(graph.simplePaths("MS", "MS", 8)).hasSize(1); // the trivial path, no looping
    }

    @Test
    void prefixSumsGiveSegmentDistances() {
        PrefixSums sums = new PrefixSums(List.of(BigDecimal.ZERO, BigDecimal.valueOf(158), BigDecimal.valueOf(336)));
        assertThat(sums.between(1, 2)).isEqualByComparingTo("178");
        assertThat(sums.between(0, 2)).isEqualByComparingTo("336");
    }
}
