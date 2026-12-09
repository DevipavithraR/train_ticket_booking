package com.trainbooking.dsa;

import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import java.util.function.LongSupplier;

/**
 * Least-recently-used cache built from a hash map and a hand-written doubly linked list, so
 * get, put and eviction are all O(1). Entries also expire after a time to live.
 */
public final class LruCache<K, V> {

    private final class Node {
        final K key;
        V value;
        long expiresAtNanos;
        Node previous;
        Node next;

        Node(K key) {
            this.key = key;
        }
    }

    private final int capacity;
    private final LongSupplier nanoClock;
    private final Map<K, Node> index = new HashMap<>();
    // Sentinels remove every null check from the list operations.
    private final Node head = new Node(null);
    private final Node tail = new Node(null);

    public LruCache(int capacity) {
        this(capacity, System::nanoTime);
    }

    public LruCache(int capacity, LongSupplier nanoClock) {
        if (capacity < 1) {
            throw new IllegalArgumentException("capacity must be positive");
        }
        this.capacity = capacity;
        this.nanoClock = nanoClock;
        head.next = tail;
        tail.previous = head;
    }

    public synchronized Optional<V> get(K key) {
        Node node = index.get(key);
        if (node == null) {
            return Optional.empty();
        }
        if (nanoClock.getAsLong() - node.expiresAtNanos >= 0) {
            unlink(node);
            index.remove(key);
            return Optional.empty();
        }
        unlink(node);
        pushFront(node);
        return Optional.of(node.value);
    }

    public synchronized void put(K key, V value, long ttlNanos) {
        Node node = index.get(key);
        if (node == null) {
            node = new Node(key);
            index.put(key, node);
        } else {
            unlink(node);
        }
        node.value = value;
        node.expiresAtNanos = nanoClock.getAsLong() + ttlNanos;
        pushFront(node);
        if (index.size() > capacity) {
            Node eldest = tail.previous;
            unlink(eldest);
            index.remove(eldest.key);
        }
    }

    public synchronized void clear() {
        index.clear();
        head.next = tail;
        tail.previous = head;
    }

    public synchronized int size() {
        return index.size();
    }

    private void unlink(Node node) {
        node.previous.next = node.next;
        node.next.previous = node.previous;
    }

    private void pushFront(Node node) {
        node.next = head.next;
        node.previous = head;
        head.next.previous = node;
        head.next = node;
    }
}
