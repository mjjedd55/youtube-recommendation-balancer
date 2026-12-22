import { describe, expect, it } from 'vitest';
import {
  addInterest,
  clearTemporaryInterests,
  clearTopicSuppression,
  computeEffectiveImportance,
  demoteToTemporary,
  mergeInterests,
  promoteToLongTerm,
  pruneExpiredTemporaryInterests,
  removeInterest,
  renameInterest,
  suppressTopicTemporarily,
} from '../../src/profiler/interestProfiler';
import { createRealisticInterests, FIXED_NOW } from '../fixtures/dataset';

const DAY = 86_400_000;

describe('Interest Profiler & Decay Model', () => {
  it('decays temporary interests exponentially by half-life while preserving long-term interests', () => {
    const interests = createRealisticInterests(FIXED_NOW);
    const lt = interests.find((i) => i.id === 'lt-programming')!;
    const tmp = interests.find((i) => i.id === 'tmp-elden-ring')!;

    // 7 days later (1 half-life)
    const afterOneHalfLife = tmp.lastInteractedAt + 7 * DAY;
    const tmpEff = computeEffectiveImportance(tmp, afterOneHalfLife, 7);
    const ltEff = computeEffectiveImportance(lt, afterOneHalfLife, 7);

    expect(tmpEff).toBeCloseTo(tmp.importance * 0.5, 2);
    expect(ltEff).toBe(lt.importance);
  });

  it('supports temporary cooldown suppression without deleting the interest', () => {
    const interests = createRealisticInterests(FIXED_NOW);
    const cooled = suppressTopicTemporarily(interests, 'lt-programming', 24, FIXED_NOW);
    const target = cooled.find((i) => i.id === 'lt-programming')!;

    expect(computeEffectiveImportance(target, FIXED_NOW + 3_600_000, 7)).toBeLessThan(0.2);
    // After 25h cooldown expires automatically
    expect(computeEffectiveImportance(target, FIXED_NOW + 25 * 3_600_000, 7)).toBe(0.9);

    const resumed = clearTopicSuppression(cooled, 'lt-programming', FIXED_NOW + 1000);
    expect(resumed.find((i) => i.id === 'lt-programming')!.suppressedUntil).toBeUndefined();
  });

  it('supports CRUD: add, rename, merge, promote, demote, remove, clear temporary, and prune expired', () => {
    let list = createRealisticInterests(FIXED_NOW);
    list = addInterest(list, 'Robotics', 'temporary', 0.6, FIXED_NOW, ['ros', 'mechatronics']);
    const robotics = list.find((i) => i.name === 'Robotics')!;
    expect(robotics).toBeDefined();

    list = renameInterest(list, robotics.id, 'Autonomous Robotics', FIXED_NOW);
    expect(list.find((i) => i.id === robotics.id)!.name).toBe('Autonomous Robotics');

    list = promoteToLongTerm(list, robotics.id, FIXED_NOW);
    expect(list.find((i) => i.id === robotics.id)!.type).toBe('long-term');

    list = demoteToTemporary(list, robotics.id, FIXED_NOW);
    expect(list.find((i) => i.id === robotics.id)!.type).toBe('temporary');

    list = mergeInterests(list, robotics.id, 'lt-science', FIXED_NOW);
    expect(list.find((i) => i.id === robotics.id)).toBeUndefined();
    expect(list.find((i) => i.id === 'lt-science')!.keywords).toContain('mechatronics');

    const pruned = pruneExpiredTemporaryInterests(list, FIXED_NOW + 60 * DAY, 7);
    expect(pruned.every((i) => i.type === 'long-term')).toBe(true);

    const cleared = clearTemporaryInterests(list);
    expect(cleared.every((i) => i.type === 'long-term')).toBe(true);

    const removed = removeInterest(cleared, 'lt-programming');
    expect(removed.find((i) => i.id === 'lt-programming')).toBeUndefined();
  });
});
