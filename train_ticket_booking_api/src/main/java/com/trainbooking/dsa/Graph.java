package com.trainbooking.dsa;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.OptionalInt;
import java.util.PriorityQueue;
import java.util.Set;

/** Weighted directed graph stored as an adjacency list. */
public final class Graph<V> {

    public record Edge<V>(V to, double weight) {
    }

    private record Entry<V>(V vertex, double distance) {
    }

    private final Map<V, List<Edge<V>>> adjacency = new HashMap<>();

    public void addEdge(V from, V to, double weight) {
        adjacency.computeIfAbsent(from, k -> new ArrayList<>()).add(new Edge<>(to, weight));
        adjacency.computeIfAbsent(to, k -> new ArrayList<>());
    }

    public Set<V> vertices() {
        return adjacency.keySet();
    }

    public List<Edge<V>> edgesFrom(V vertex) {
        return adjacency.getOrDefault(vertex, List.of());
    }

    /** Fewest edges between two vertices (breadth-first search), ignoring weights. */
    public OptionalInt minHops(V source, V target) {
        Map<V, Integer> hops = new HashMap<>(Map.of(source, 0));
        Deque<V> queue = new ArrayDeque<>(List.of(source));
        while (!queue.isEmpty()) {
            V current = queue.poll();
            if (current.equals(target)) {
                return OptionalInt.of(hops.get(current));
            }
            for (Edge<V> edge : edgesFrom(current)) {
                if (hops.putIfAbsent(edge.to(), hops.get(current) + 1) == null) {
                    queue.add(edge.to());
                }
            }
        }
        return OptionalInt.empty();
    }

    /** Every simple path (no repeated vertex, so no cycles) with at most maxEdges edges (depth-first search). */
    public List<List<V>> simplePaths(V source, V target, int maxEdges) {
        List<List<V>> found = new ArrayList<>();
        walk(source, target, maxEdges, new LinkedHashSet<>(List.of(source)), found);
        return found;
    }

    private void walk(V current, V target, int remaining, Set<V> path, List<List<V>> found) {
        if (current.equals(target)) {
            found.add(new ArrayList<>(path));
            return;
        }
        if (remaining == 0) {
            return;
        }
        for (Edge<V> edge : edgesFrom(current)) {
            if (path.add(edge.to())) {
                walk(edge.to(), target, remaining - 1, path, found);
                path.remove(edge.to());
            }
        }
    }

    /** Shortest distance from the source to every reachable vertex (Dijkstra with a priority queue). */
    public Map<V, Double> shortestDistances(V source) {
        Map<V, Double> best = new HashMap<>(Map.of(source, 0.0));
        PriorityQueue<Entry<V>> queue = new PriorityQueue<>((a, b) -> Double.compare(a.distance(), b.distance()));
        queue.add(new Entry<>(source, 0));
        while (!queue.isEmpty()) {
            Entry<V> entry = queue.poll();
            if (entry.distance() > best.getOrDefault(entry.vertex(), Double.POSITIVE_INFINITY)) {
                continue; // stale queue entry
            }
            for (Edge<V> edge : edgesFrom(entry.vertex())) {
                double candidate = entry.distance() + edge.weight();
                if (candidate < best.getOrDefault(edge.to(), Double.POSITIVE_INFINITY)) {
                    best.put(edge.to(), candidate);
                    queue.add(new Entry<>(edge.to(), candidate));
                }
            }
        }
        return best;
    }

    /** True if some vertex can reach itself. */
    public boolean hasCycle() {
        Set<V> done = new HashSet<>();
        Set<V> onPath = new HashSet<>();
        for (V vertex : adjacency.keySet()) {
            if (cyclic(vertex, done, onPath)) {
                return true;
            }
        }
        return false;
    }

    private boolean cyclic(V vertex, Set<V> done, Set<V> onPath) {
        if (onPath.contains(vertex)) {
            return true;
        }
        if (!done.add(vertex)) {
            return false;
        }
        onPath.add(vertex);
        for (Edge<V> edge : edgesFrom(vertex)) {
            if (cyclic(edge.to(), done, onPath)) {
                return true;
            }
        }
        onPath.remove(vertex);
        return false;
    }

    /** All-pairs shortest distances in O(V^3). Only sensible for small networks; used to cross-check Dijkstra. */
    public Map<V, Map<V, Double>> allPairs() {
        List<V> list = new ArrayList<>(adjacency.keySet());
        int n = list.size();
        double[][] d = new double[n][n];
        for (int i = 0; i < n; i++) {
            java.util.Arrays.fill(d[i], Double.POSITIVE_INFINITY);
            d[i][i] = 0;
            for (Edge<V> edge : edgesFrom(list.get(i))) {
                int j = list.indexOf(edge.to());
                d[i][j] = Math.min(d[i][j], edge.weight());
            }
        }
        for (int k = 0; k < n; k++) {
            for (int i = 0; i < n; i++) {
                for (int j = 0; j < n; j++) {
                    d[i][j] = Math.min(d[i][j], d[i][k] + d[k][j]);
                }
            }
        }
        Map<V, Map<V, Double>> out = new HashMap<>();
        for (int i = 0; i < n; i++) {
            Map<V, Double> row = new HashMap<>();
            for (int j = 0; j < n; j++) {
                row.put(list.get(j), d[i][j]);
            }
            out.put(list.get(i), row);
        }
        return out;
    }
}
