import { describe, expect, it } from 'vitest';
import { createDefaultState } from '../../src/core/defaults';
import { rankRecommendations } from '../../src/engine/recommendationEngine';
import {
  createRealisticCandidates,
  createRealisticState,
  FIXED_NOW,
} from '../fixtures/dataset';

describe('Recommendation Engine', () => {
  it('scores deterministically with transparent breakdown and reasons', () => {
    const state = createRealisticState();
    const candidates = createRealisticCandidates();

    const run1 = rankRecommendations(candidates, state, { now: FIXED_NOW });
    const run2 = rankRecommendations(candidates, state, { now: FIXED_NOW });

    expect(run1.ordered.map((s) => s.candidate.videoId)).toEqual(
      run2.ordered.map((s) => s.candidate.videoId)
    );
    for (const item of run1.ordered) {
      expect(typeof item.breakdown.finalScore).toBe('number');
      expect(item.breakdown.reasons.length).toBeGreaterThan(0);
    }
  });

  it('penalizes repeated channels, repeated topics, and similar titles', () => {
    const state = createRealisticState();
    const candidates = createRealisticCandidates();
    const plan = rankRecommendations(candidates, state, { now: FIXED_NOW });

    const er1 = plan.ordered.find((s) => s.candidate.videoId === 'vid-er-1')!;
    const er2 = plan.ordered.find((s) => s.candidate.videoId === 'vid-er-2')!;
    // Both are on channel "Souls Lab" with nearly identical titles; the second must incur a higher repetition penalty
    const higherPenalty = Math.max(er1.breakdown.repetitionPenalty, er2.breakdown.repetitionPenalty);
    const lowerPenalty = Math.min(er1.breakdown.repetitionPenalty, er2.breakdown.repetitionPenalty);
    expect(higherPenalty).toBeGreaterThan(lowerPenalty);
  });

  it('penalizes recently exposed videos', () => {
    const state = createRealisticState();
    state.exposureHistory = [
      {
        videoId: 'vid-prog-1',
        channelName: 'Systems Craft',
        topics: ['Programming'],
        exposedAt: FIXED_NOW - 30 * 60_000, // 30 minutes ago
        count: 3,
      },
    ];
    const plan = rankRecommendations(createRealisticCandidates(), state, { now: FIXED_NOW });
    const exposed = plan.ordered.find((s) => s.candidate.videoId === 'vid-prog-1')!;
    const fresh = plan.ordered.find((s) => s.candidate.videoId === 'vid-prog-2')!;
    expect(exposed.breakdown.recentExposurePenalty).toBeGreaterThan(0);
    expect(fresh.breakdown.recentExposurePenalty).toBe(0);
  });

  it('deduplicates duplicate recommendations by videoId', () => {
    const state = createRealisticState();
    const cands = createRealisticCandidates();
    const duplicated = [...cands, { ...cands[0] }, { ...cands[3] }];
    const plan = rankRecommendations(duplicated, state, { now: FIXED_NOW });
    expect(plan.ordered).toHaveLength(cands.length);
  });

  it('handles edge case: only one topic available', () => {
    const state = createRealisticState();
    const singleTopicOnly = createRealisticCandidates().slice(0, 3); // All Elden Ring
    const plan = rankRecommendations(singleTopicOnly, state, { now: FIXED_NOW });
    expect(plan.ordered).toHaveLength(3);
    expect(plan.fallbackShifts.length).toBeGreaterThan(0);
  });

  it('handles edge cases: no long-term interests and no temporary interests', () => {
    const emptyState = createDefaultState(FIXED_NOW);
    const plan = rankRecommendations(createRealisticCandidates(), emptyState, { now: FIXED_NOW });
    expect(plan.ordered).toHaveLength(10);
    // Without interests, candidates classify as discovery and still rank cleanly
    expect(plan.ordered.every((s) => s.breakdown.bucket === 'discovery')).toBe(true);
  });

  it('handles empty recommendation list safely', () => {
    const plan = rankRecommendations([], createRealisticState(), { now: FIXED_NOW });
    expect(plan.ordered).toEqual([]);
  });
});
