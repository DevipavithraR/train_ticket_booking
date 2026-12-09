package com.trainbooking.dsa;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

/**
 * Prefix tree. Lookup costs O(L) for a prefix of length L, plus the cost of collecting results,
 * instead of O(N x L) for scanning N keys. Children are kept sorted so results come out in a
 * stable alphabetical order.
 */
public final class Trie<V> {

    private static final class Node<V> {
        final Map<Character, Node<V>> children = new TreeMap<>();
        final List<V> values = new ArrayList<>();
    }

    private final Node<V> root = new Node<>();

    public void insert(String key, V value) {
        Node<V> node = root;
        for (char c : key.toLowerCase().toCharArray()) {
            node = node.children.computeIfAbsent(c, k -> new Node<>());
        }
        node.values.add(value);
    }

    /** Values whose key starts with the prefix, in alphabetical key order, at most limit of them. */
    public List<V> withPrefix(String prefix, int limit) {
        Node<V> node = root;
        for (char c : prefix.toLowerCase().toCharArray()) {
            node = node.children.get(c);
            if (node == null) {
                return List.of();
            }
        }
        List<V> out = new ArrayList<>();
        collect(node, out, limit);
        return out;
    }

    private void collect(Node<V> node, List<V> out, int limit) {
        if (out.size() >= limit) {
            return;
        }
        for (V value : node.values) {
            if (out.size() >= limit) {
                return;
            }
            out.add(value);
        }
        for (Node<V> child : node.children.values()) {
            collect(child, out, limit);
        }
    }
}
