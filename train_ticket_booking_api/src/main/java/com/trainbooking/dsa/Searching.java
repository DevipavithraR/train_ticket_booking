package com.trainbooking.dsa;

import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.PriorityQueue;
import java.util.function.ToLongFunction;

public final class Searching {

    private Searching() {
    }

    /** Index of the first element whose key is >= target in a list sorted by key, or size() if none. O(log N). */
    public static <T> int lowerBound(List<T> sorted, long target, ToLongFunction<T> key) {
        int low = 0;
        int high = sorted.size();
        while (low < high) {
            int mid = (low + high) >>> 1;
            if (key.applyAsLong(sorted.get(mid)) < target) {
                low = mid + 1;
            } else {
                high = mid;
            }
        }
        return low;
    }

    /**
     * The k smallest items by the comparator, in order. A bounded max-heap keeps O(N log k)
     * instead of sorting everything at O(N log N), which matters when k is much smaller than N.
     */
    public static <T> List<T> topK(Collection<T> items, int k, Comparator<T> order) {
        if (k <= 0) {
            return List.of();
        }
        PriorityQueue<T> heap = new PriorityQueue<>(k, order.reversed());
        for (T item : items) {
            if (heap.size() < k) {
                heap.add(item);
            } else if (order.compare(item, heap.peek()) < 0) {
                heap.poll();
                heap.add(item);
            }
        }
        return heap.stream().sorted(order).toList();
    }
}
