import { describe, expect, it } from 'vitest';
import { DEFAULT_DISTRIBUTION, DEFAULT_DIVERSITY } from '../../src/core/defaults';
import {
  adjustDistributionLocked,
  allocateByDistribution,
  validateDistribution,
  validateHybridSplit,
} from '../../src/distribution/distributionManager';
import { rankRecommendations } from '../../src/engine/recommendationEngine';
import { createRealisticCandidates, createRealisticState, FIXED_NOW } from '../fixtures/dataset';

describe('Distribution Manager', () => {
  it('validates correct 100% distribution and rejects invalid sums or values', () => {
    expect(validateDistribution(DEFAULT_DISTRIBUTION).valid).toBe(true);
    expect(
      validateDistribution({ currentTopic: 50, longTerm: 40, related: 20, discovery: 10 }).valid
    ).toBe(false);
    expect(
      validateDistribution({ currentTopic: -10, longTerm: 60, related: 30, discovery: 20 }).valid
    ).toBe(false);
    expect(
      validateDistribution({ currentTopic: 30.5, longTerm: 39.5, related: 20, discovery: 10 }).valid
    ).toBe(false);
  });

  it('keeps total locked at exactly 100% when adjusting any slider', () => {
    const updated = adjustDistributionLocked(DEFAULT_DISTRIBUTION, 'discovery', 35);
    expect(validateDistribution(updated).valid).toBe(true);
    expect(updated.discovery).toBe(35);

    const maxed = adjustDistributionLocked(updated, 'longTerm', 100);
    expect(maxed).toEqual({ currentTopic: 0, longTerm: 100, related: 0, discovery: 0 });
  });

  it('validates hybrid source split invariant', () => {
    expect(validateHybridSplit({ youtubePercent: 60, customPercent: 40 })).toBe(true);
    expect(validateHybridSplit({ youtubePercent: 70, customPercent: 40 })).toBe(false);
  });

  it('redistributes unused slots intelligently and reports fallback shifts when a bucket lacks candidates', () => {
    const state = createRealisticState();
    // Request 50% discovery when only 2 discovery candidates exist out of 10
    state.distribution = { currentTopic: 10, longTerm: 30, related: 10, discovery: 50 };
    const plan = rankRecommendations(createRealisticCandidates(), state, {
      now: FIXED_NOW,
      maxItems: 10,
    });

    expect(plan.ordered).toHaveLength(10);
    expect(plan.targetCounts.discovery).toBe(5);
    expect(plan.actualCounts.discovery).toBe(2);
    expect(plan.fallbackShifts.length).toBeGreaterThan(0);
    expect(plan.fallbackShifts.some((s) => s.fromBucket === 'discovery')).toBe(true);
  });

  it('handles empty candidate list cleanly', () => {
    const plan = allocateByDistribution([], DEFAULT_DISTRIBUTION, DEFAULT_DIVERSITY, 10);
    expect(plan.ordered).toEqual([]);
    expect(plan.fallbackShifts).toEqual([]);
  });
});
