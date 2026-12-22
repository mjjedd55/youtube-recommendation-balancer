import type {
  DistributionBucket,
  DistributionConfig,
  DistributionPlanResult,
  DiversityConfig,
  FallbackShift,
  HybridSourceSplit,
  ScoredCandidate,
} from '../core/types';

export const DISTRIBUTION_BUCKETS: readonly DistributionBucket[] = [
  'currentTopic',
  'longTerm',
  'related',
  'discovery',
] as const;

export interface DistributionValidationResult {
  valid: boolean;
  sum: number;
  errors: string[];
}

export function validateDistribution(dist: DistributionConfig): DistributionValidationResult {
  const errors: string[] = [];
  let sum = 0;

  for (const key of DISTRIBUTION_BUCKETS) {
    const val = dist[key];
    if (typeof val !== 'number' || !Number.isFinite(val)) {
      errors.push(`${key} must be a finite number.`);
    } else if (!Number.isInteger(val)) {
      errors.push(`${key} must be an integer percentage.`);
    } else if (val < 0 || val > 100) {
      errors.push(`${key} must be between 0 and 100.`);
    } else {
      sum += val;
    }
  }

  if (errors.length === 0 && sum !== 100) {
    errors.push(`Distribution percentages must sum to 100% (currently ${sum}%).`);
  }

  return {
    valid: errors.length === 0,
    sum,
    errors,
  };
}

/**
 * Updates one bucket percentage and proportionally rebalances the remaining buckets
 * so the sum is guaranteed to stay at exactly 100%.
 */
export function adjustDistributionLocked(
  current: DistributionConfig,
  changedKey: DistributionBucket,
  rawValue: number
): DistributionConfig {
  const nextVal = Math.max(0, Math.min(100, Math.round(rawValue)));
  const remainingTarget = 100 - nextVal;
  const otherKeys = DISTRIBUTION_BUCKETS.filter((k) => k !== changedKey);
  const currentOtherSum = otherKeys.reduce((acc, k) => acc + current[k], 0);

  const next: DistributionConfig = { ...current, [changedKey]: nextVal };

  if (remainingTarget === 0) {
    for (const k of otherKeys) next[k] = 0;
    return next;
  }

  if (currentOtherSum === 0) {
    // Distribute remaining evenly using largest-remainder
    const base = Math.floor(remainingTarget / otherKeys.length);
    let rem = remainingTarget - base * otherKeys.length;
    for (const k of otherKeys) {
      next[k] = base + (rem > 0 ? 1 : 0);
      if (rem > 0) rem--;
    }
    return next;
  }

  // Proportional largest-remainder allocation
  const rawShares = otherKeys.map((k) => {
    const exact = (current[k] / currentOtherSum) * remainingTarget;
    return { key: k, floor: Math.floor(exact), frac: exact - Math.floor(exact) };
  });

  let assigned = rawShares.reduce((acc, s) => acc + s.floor, 0);
  rawShares.sort((a, b) => b.frac - a.frac);

  for (const s of rawShares) {
    next[s.key] = s.floor;
  }
  let idx = 0;
  while (assigned < remainingTarget && rawShares.length > 0) {
    next[rawShares[idx % rawShares.length].key] += 1;
    assigned++;
    idx++;
  }

  return next;
}

export function setHybridYoutubePercent(youtubePercent: number): HybridSourceSplit {
  const clamped = Math.max(0, Math.min(100, Math.round(youtubePercent)));
  return {
    youtubePercent: clamped,
    customPercent: 100 - clamped,
  };
}

export function validateHybridSplit(split: HybridSourceSplit): boolean {
  return (
    Number.isInteger(split.youtubePercent) &&
    Number.isInteger(split.customPercent) &&
    split.youtubePercent >= 0 &&
    split.customPercent >= 0 &&
    split.youtubePercent + split.customPercent === 100
  );
}

/**
 * Computes integer slot counts for `totalSlots` using Hamilton (largest remainder) method.
 */
export function computeTargetSlotCounts(
  distribution: DistributionConfig,
  totalSlots: number
): Record<DistributionBucket, number> {
  const counts: Record<DistributionBucket, number> = {
    currentTopic: 0,
    longTerm: 0,
    related: 0,
    discovery: 0,
  };
  if (totalSlots <= 0) return counts;

  const shares = DISTRIBUTION_BUCKETS.map((bucket) => {
    const exact = (distribution[bucket] / 100) * totalSlots;
    return {
      bucket,
      floor: Math.floor(exact),
      frac: exact - Math.floor(exact),
      pct: distribution[bucket],
    };
  });

  let assigned = 0;
  for (const s of shares) {
    counts[s.bucket] = s.floor;
    assigned += s.floor;
  }

  shares.sort((a, b) => b.frac - a.frac || b.pct - a.pct);
  let i = 0;
  while (assigned < totalSlots) {
    counts[shares[i % shares.length].bucket] += 1;
    assigned++;
    i++;
  }

  return counts;
}

const FALLBACK_PRIORITY: readonly DistributionBucket[] = [
  'longTerm',
  'related',
  'discovery',
  'currentTopic',
];

/**
 * Allocates scored candidates into the user's configured distribution buckets,
 * intelligently redistributing unused slots when a bucket lacks candidates,
 * and interleaves the final output to prevent clumping.
 */
export function allocateByDistribution(
  scoredCandidates: ScoredCandidate[],
  distribution: DistributionConfig,
  diversity: DiversityConfig,
  maxItems?: number
): DistributionPlanResult {
  const emptyCounts: Record<DistributionBucket, number> = {
    currentTopic: 0,
    longTerm: 0,
    related: 0,
    discovery: 0,
  };

  if (scoredCandidates.length === 0) {
    return {
      ordered: [],
      targetCounts: { ...emptyCounts },
      actualCounts: { ...emptyCounts },
      fallbackShifts: [],
    };
  }

  const totalSlots =
    maxItems !== undefined
      ? Math.min(maxItems, scoredCandidates.length)
      : scoredCandidates.length;

  const targetCounts = computeTargetSlotCounts(distribution, totalSlots);

  const pools: Record<DistributionBucket, ScoredCandidate[]> = {
    currentTopic: [],
    longTerm: [],
    related: [],
    discovery: [],
  };

  for (const sc of scoredCandidates) {
    pools[sc.breakdown.bucket].push(sc);
  }

  for (const b of DISTRIBUTION_BUCKETS) {
    pools[b].sort((a, bItem) => bItem.breakdown.finalScore - a.breakdown.finalScore);
  }

  const plannedCounts: Record<DistributionBucket, number> = { ...emptyCounts };
  const deficits: Array<{ bucket: DistributionBucket; shortfall: number }> = [];

  for (const b of DISTRIBUTION_BUCKETS) {
    const available = pools[b].length;
    if (available >= targetCounts[b]) {
      plannedCounts[b] = targetCounts[b];
    } else {
      plannedCounts[b] = available;
      deficits.push({ bucket: b, shortfall: targetCounts[b] - available });
    }
  }

  const fallbackShifts: FallbackShift[] = [];

  // Redistribute each shortfall proportionally to buckets with remaining capacity
  for (const deficit of deficits) {
    let remaining = deficit.shortfall;
    while (remaining > 0) {
      const eligible = FALLBACK_PRIORITY.filter(
        (b) => b !== deficit.bucket && pools[b].length > plannedCounts[b]
      );
      if (eligible.length === 0) break;

      // Sort by configured percentage descending, then fallback priority
      eligible.sort(
        (a, b) =>
          distribution[b] - distribution[a] ||
          FALLBACK_PRIORITY.indexOf(a) - FALLBACK_PRIORITY.indexOf(b)
      );

      const receiver = eligible[0];
      const spare = pools[receiver].length - plannedCounts[receiver];
      const transfer = Math.min(remaining, spare);
      plannedCounts[receiver] += transfer;
      remaining -= transfer;

      const existingShift = fallbackShifts.find(
        (s) => s.fromBucket === deficit.bucket && s.toBucket === receiver
      );
      if (existingShift) {
        existingShift.reallocatedSlots += transfer;
      } else {
        fallbackShifts.push({
          fromBucket: deficit.bucket,
          toBucket: receiver,
          reallocatedSlots: transfer,
          reason: `Insufficient candidates in "${deficit.bucket}" (${pools[deficit.bucket].length}/${targetCounts[deficit.bucket]}); redistributed to "${receiver}".`,
        });
      }
    }
  }

  // Pull selected items per bucket
  const selectedPools: Record<DistributionBucket, ScoredCandidate[]> = {
    currentTopic: pools.currentTopic.slice(0, plannedCounts.currentTopic),
    longTerm: pools.longTerm.slice(0, plannedCounts.longTerm),
    related: pools.related.slice(0, plannedCounts.related),
    discovery: pools.discovery.slice(0, plannedCounts.discovery),
  };

  // Weighted interleaving respecting consecutive channel/topic constraints
  const ordered: ScoredCandidate[] = [];
  const cursors: Record<DistributionBucket, number> = { ...emptyCounts };
  const bucketOrder: DistributionBucket[] = [...DISTRIBUTION_BUCKETS].sort(
    (a, b) => plannedCounts[b] - plannedCounts[a]
  );

  while (ordered.length < totalSlots) {
    let picked: ScoredCandidate | null = null;
    let pickedBucket: DistributionBucket | null = null;
    let bestUtility = -Infinity;

    for (const b of bucketOrder) {
      const idx = cursors[b];
      if (idx >= selectedPools[b].length) continue;

      const cand = selectedPools[b][idx];
      // Progress ratio encourages smooth interleaving across buckets
      const progressRatio = plannedCounts[b] > 0 ? idx / plannedCounts[b] : 1;
      let utility = (1 - progressRatio) * 2 + cand.breakdown.finalScore * 0.5;

      // Soft constraint against consecutive same channel or same primary topic
      const last = ordered[ordered.length - 1];
      if (last) {
        if (
          diversity.maxConsecutiveSameChannel <= 1 &&
          last.candidate.channelName.toLowerCase() === cand.candidate.channelName.toLowerCase()
        ) {
          utility -= 1.5;
        }
        const lastPrimary = last.breakdown.matchedTopics[0]?.toLowerCase();
        const candPrimary = cand.breakdown.matchedTopics[0]?.toLowerCase();
        if (lastPrimary && candPrimary && lastPrimary === candPrimary) {
          let streak = 0;
          for (let k = ordered.length - 1; k >= 0; k--) {
            if (ordered[k].breakdown.matchedTopics[0]?.toLowerCase() === candPrimary) {
              streak++;
            } else {
              break;
            }
          }
          if (streak >= diversity.maxConsecutiveSameTopic) {
            utility -= 1.25;
          }
        }
      }

      if (utility > bestUtility) {
        bestUtility = utility;
        picked = cand;
        pickedBucket = b;
      }
    }

    if (!picked || !pickedBucket) break;
    ordered.push(picked);
    cursors[pickedBucket] += 1;
  }

  return {
    ordered,
    targetCounts,
    actualCounts: plannedCounts,
    fallbackShifts,
  };
}
