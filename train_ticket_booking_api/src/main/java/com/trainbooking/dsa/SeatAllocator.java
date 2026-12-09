package com.trainbooking.dsa;

import java.util.ArrayList;
import java.util.List;

/**
 * Greedy seat choice. Each passenger takes the best-scoring free seat:
 * a matching berth preference first, then the same coach as the previous passenger, then a seat
 * whose existing bookings touch this journey (best fit), which keeps completely empty seats
 * available for long journeys.
 */
public final class SeatAllocator {

    public record Candidate(long seatId, long coachId, String berthType, long occupiedSegments) {
    }

    private static final int BERTH_MATCH = 100;
    private static final int SAME_COACH = 50;
    private static final int BEST_FIT = 10;

    private SeatAllocator() {
    }

    /** One seat id per passenger in order, or an empty list when there are not enough free seats. */
    public static List<Long> allocate(List<Candidate> candidates, long requestedMask, List<String> berthPreferences) {
        List<Candidate> free = new ArrayList<>(candidates.stream()
                .filter(c -> !SegmentMask.conflicts(c.occupiedSegments(), requestedMask)).toList());
        if (free.size() < berthPreferences.size()) {
            return List.of();
        }
        List<Long> chosen = new ArrayList<>();
        Long coach = null;
        for (String preference : berthPreferences) {
            int bestIndex = 0;
            int bestScore = Integer.MIN_VALUE;
            for (int i = 0; i < free.size(); i++) {
                int score = score(free.get(i), requestedMask, preference, coach);
                if (score > bestScore) { // strict, so ties keep the original (coach, seat number) order
                    bestScore = score;
                    bestIndex = i;
                }
            }
            Candidate pick = free.remove(bestIndex);
            chosen.add(pick.seatId());
            coach = pick.coachId();
        }
        return chosen;
    }

    private static int score(Candidate seat, long mask, String preference, Long coach) {
        int score = 0;
        if (preference != null && !preference.isBlank() && preference.equals(seat.berthType())) {
            score += BERTH_MATCH;
        }
        if (coach != null && coach == seat.coachId()) {
            score += SAME_COACH;
        }
        long occupied = seat.occupiedSegments();
        if (occupied != 0 && (((occupied << 1) | (occupied >>> 1)) & mask) != 0) {
            score += BEST_FIT;
        }
        return score;
    }
}
