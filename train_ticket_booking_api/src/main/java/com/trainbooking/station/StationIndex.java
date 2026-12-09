package com.trainbooking.station;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.concurrent.TimeUnit;

import org.springframework.stereotype.Component;

import com.trainbooking.dsa.LevenshteinDistance;
import com.trainbooking.dsa.LruCache;
import com.trainbooking.dsa.Trie;

/**
 * In-memory autocomplete over active stations: a trie answers prefix queries in O(L); when nothing
 * matches, edit distance suggests the closest names ("did you mean"). Results are held in an LRU
 * cache and the whole index is rebuilt after any station change.
 */
@Component
public class StationIndex {

    private final StationRepository stations;
    private final LruCache<String, List<StationRepository.Station>> cache = new LruCache<>(500);
    private volatile Trie<StationRepository.Station> trie;
    private volatile List<StationRepository.Station> all = List.of();

    public StationIndex(StationRepository stations) {
        this.stations = stations;
    }

    public void invalidate() {
        trie = null;
        cache.clear();
    }

    public List<StationRepository.Station> search(String query, int limit) {
        String q = query.trim().toLowerCase();
        if (q.isEmpty()) {
            return List.of();
        }
        String key = q + "|" + limit;
        var cached = cache.get(key);
        if (cached.isPresent()) {
            return cached.get();
        }
        var index = build();
        var found = new LinkedHashSet<StationRepository.Station>(index.withPrefix(q, limit));
        List<StationRepository.Station> result = new ArrayList<>(found);
        if (result.isEmpty()) {
            result = fuzzy(q, limit);
        }
        cache.put(key, result, TimeUnit.SECONDS.toNanos(60));
        return result;
    }

    /** Every name, code and city is a key, so "mas", "ms" and "chennai" all find Chennai Central. */
    private Trie<StationRepository.Station> build() {
        var current = trie;
        if (current != null) {
            return current;
        }
        synchronized (this) {
            if (trie == null) {
                var built = new Trie<StationRepository.Station>();
                all = stations.findAll().stream().filter(StationRepository.Station::active).toList();
                for (var s : all) {
                    built.insert(s.stationName(), s);
                    built.insert(s.stationCode(), s);
                    if (s.city() != null && !s.city().isBlank()) {
                        built.insert(s.city(), s);
                    }
                }
                trie = built;
            }
            return trie;
        }
    }

    private List<StationRepository.Station> fuzzy(String q, int limit) {
        int max = Math.max(1, q.length() / 3);
        return all.stream()
                .map(s -> new Object[] {s, Math.min(LevenshteinDistance.distance(q, s.stationName().toLowerCase(), max),
                        LevenshteinDistance.distance(q, s.stationCode().toLowerCase(), max))})
                .filter(p -> (int) p[1] <= max)
                .sorted(java.util.Comparator.comparingInt(p -> (int) p[1]))
                .limit(limit)
                .map(p -> (StationRepository.Station) p[0])
                .toList();
    }
}
