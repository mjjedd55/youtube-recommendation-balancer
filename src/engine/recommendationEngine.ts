import type {
  DistributionBucket,
  DistributionPlanResult,
  ExtensionState,
  ScoreBreakdown,
  ScoredCandidate,
  VideoCandidate,
} from '../core/types';
import { allocateByDistribution } from '../distribution/distributionManager';
import {
  computeDiversityBonus,
  computeRecentExposurePenalty,
  computeRepetitionPenalty,
} from '../diversity/diversityAnalyzer';
import {
  clamp01,
  computeEffectiveImportance,
  matchCandidateToInterests,
} from '../profiler/interestProfiler';

export interface RankOptions {
  now?: number;
  maxItems?: number;
  currentContextTopic?: string | null;
}

export function deduplicateCandidates(candidates: VideoCandidate[]): VideoCandidate[] {
  const byId = new Map<string, VideoCandidate>();
  for (const cand of candidates) {
    if (!cand.videoId) continue;
    const existing = byId.get(cand.videoId);
    if (!existing) {
      byId.set(cand.videoId, cand);
    } else {
      // Merge richer metadata without losing source identity
      byId.set(cand.videoId, {
        ...existing,
        thumbnailUrl: existing.thumbnailUrl ?? cand.thumbnailUrl,
        durationSeconds: existing.durationSeconds ?? cand.durationSeconds,
        inferredTopics: Array.from(
          new Set([...(existing.inferredTopics ?? []), ...(cand.inferredTopics ?? [])])
        ),
      });
    }
  }
  return Array.from(byId.values());
}

function computeUserFeedbackSignal(
  candidate: VideoCandidate,
  matchedTopics: string[],
  state: ExtensionState
): { value: number; reasons: string[] } {
  if (state.feedbackHistory.length === 0) {
    return { value: 0, reasons: [] };
  }

  let signal = 0;
  const reasons: string[] = [];
  const normChannel = candidate.channelName.trim().toLowerCase();
  const normTopics = new Set(matchedTopics.map((t) => t.toLowerCase()));

  for (const fb of state.feedbackHistory) {
    const dir = fb.sentiment === 'positive' ? 1 : -1;
    if (fb.videoId === candidate.videoId) {
      signal += dir * 0.9;
      reasons.push(`Direct ${fb.sentiment} feedback on video`);
    } else if (fb.channelName.trim().toLowerCase() === normChannel && normChannel) {
      signal += dir * 0.35;
    } else if (fb.topics.some((t) => normTopics.has(t.toLowerCase()))) {
      signal += dir * 0.2;
    }
  }

  const clamped = Math.max(-1, Math.min(1, signal));
  if (clamped !== 0 && reasons.length === 0) {
    reasons.push(
      clamped > 0
        ? `Positive channel/topic feedback (+${clamped.toFixed(2)})`
        : `Negative channel/topic feedback (${clamped.toFixed(2)})`
    );
  }
  return { value: Number(clamped.toFixed(4)), reasons };
}

function computeSourcePreferenceSignal(
  candidate: VideoCandidate,
  state: ExtensionState
): number {
  const isCustomSource =
    candidate.source === 'youtube_api' ||
    candidate.source === 'local_saved' ||
    candidate.source === 'topic_seed';

  if (state.mode === 'youtube') {
    return isCustomSource ? 0.1 : 0.6;
  }
  if (state.mode === 'custom') {
    return isCustomSource ? 0.8 : 0.1;
  }
  // Hybrid mode: reflect user's configured source ratio
  return isCustomSource
    ? state.hybridSplit.customPercent / 100
    : state.hybridSplit.youtubePercent / 100;
}

function classifyBucket(
  candidate: VideoCandidate,
  matchedTopics: string[],
  hasLongTermMatch: boolean,
  hasTemporaryMatch: boolean,
  currentContextTopic: string | null
): DistributionBucket {
  const normCurrent = currentContextTopic?.trim().toLowerCase() ?? null;
  if (normCurrent && matchedTopics.some((t) => t.toLowerCase() === normCurrent)) {
    return 'currentTopic';
  }
  if (hasLongTermMatch) {
    return 'longTerm';
  }
  if (hasTemporaryMatch || (candidate.inferredTopics && candidate.inferredTopics.length > 0 && matchedTopics.length > 0)) {
    return 'related';
  }
  return 'discovery';
}

/**
 * Scores a single candidate transparently given current state and already-selected feed context.
 */
export function scoreCandidate(
  candidate: VideoCandidate,
  state: ExtensionState,
  alreadySelected: Array<{ candidate: VideoCandidate; topics: string[] }>,
  now: number,
  currentContextTopic: string | null
): ScoredCandidate {
  const { weights, diversity, learning, interests, exposureHistory } = state;
  const match = matchCandidateToInterests(candidate, interests);

  let rawLongTerm = 0;
  let rawTemporary = 0;
  let hasLongTermMatch = false;
  let hasTemporaryMatch = false;

  for (const interest of match.matchedInterests) {
    const eff = computeEffectiveImportance(
      interest,
      now,
      learning.temporaryDecayHalfLifeDays
    );
    if (interest.type === 'long-term') {
      hasLongTermMatch = true;
      if (eff > rawLongTerm) rawLongTerm = eff;
    } else {
      hasTemporaryMatch = true;
      if (eff > rawTemporary) rawTemporary = eff;
    }
  }

  const bucket = classifyBucket(
    candidate,
    match.matchedTopicNames,
    hasLongTermMatch,
    hasTemporaryMatch,
    currentContextTopic
  );

  // Discovery value is highest when a candidate introduces content outside established topics
  const rawDiscovery =
    bucket === 'discovery'
      ? clamp01(0.55 + diversity.discoveryLevel * 0.45)
      : bucket === 'related'
        ? clamp01(0.25 * diversity.discoveryLevel)
        : 0;

  const diversityEval = computeDiversityBonus(
    candidate,
    match.matchedTopicNames,
    alreadySelected,
    diversity
  );
  const repetitionEval = computeRepetitionPenalty(
    candidate,
    match.matchedTopicNames,
    alreadySelected,
    diversity,
    currentContextTopic
  );
  const exposureEval = computeRecentExposurePenalty(
    candidate,
    match.matchedTopicNames,
    exposureHistory,
    now
  );
  const feedbackEval = computeUserFeedbackSignal(
    candidate,
    match.matchedTopicNames,
    state
  );
  const rawSourcePref = computeSourcePreferenceSignal(candidate, state);

  const longTermScore = Number((rawLongTerm * weights.longTermInterest).toFixed(4));
  const temporaryScore = Number((rawTemporary * weights.temporaryInterest).toFixed(4));
  const relevanceScore = Number((match.relevanceScore * weights.topicRelevance).toFixed(4));
  const discoveryBonus = Number((rawDiscovery * weights.discoveryBonus).toFixed(4));
  const diversityBonus = Number((diversityEval.value * weights.diversityBonus).toFixed(4));
  const userFeedbackScore = Number((feedbackEval.value * weights.userFeedback).toFixed(4));
  const sourcePreferenceScore = Number((rawSourcePref * weights.sourcePreference).toFixed(4));
  const repetitionPenalty = Number((repetitionEval.value * weights.repetitionPenalty).toFixed(4));
  const recentExposurePenalty = Number(
    (exposureEval.value * weights.recentExposurePenalty).toFixed(4)
  );

  const finalScore = Number(
    (
      longTermScore +
      temporaryScore +
      relevanceScore +
      discoveryBonus +
      diversityBonus +
      userFeedbackScore +
      sourcePreferenceScore -
      repetitionPenalty -
      recentExposurePenalty
    ).toFixed(4)
  );

  const reasons: string[] = [];
  if (longTermScore > 0) reasons.push(`Long-term match (${match.matchedTopicNames.join(', ')})`);
  if (temporaryScore > 0) reasons.push(`Active temporary interest (+${temporaryScore.toFixed(2)})`);
  if (discoveryBonus > 0) reasons.push(`Discovery value (+${discoveryBonus.toFixed(2)})`);
  reasons.push(...diversityEval.reasons);
  reasons.push(...feedbackEval.reasons);
  reasons.push(...repetitionEval.reasons);
  reasons.push(...exposureEval.reasons);
  if (reasons.length === 0) {
    reasons.push('Baseline candidate with neutral signals');
  }

  const breakdown: ScoreBreakdown = {
    longTermScore,
    temporaryScore,
    relevanceScore,
    discoveryBonus,
    diversityBonus,
    userFeedbackScore,
    sourcePreferenceScore,
    repetitionPenalty,
    recentExposurePenalty,
    finalScore,
    matchedTopics: match.matchedTopicNames,
    bucket,
    reasons,
  };

  return { candidate, breakdown };
}

/**
 * Full listwise recommendation pipeline:
 * 1. Deduplicates candidates by videoId.
 * 2. Iteratively scores remaining candidates considering already-selected items
 *    so repetition penalties and diversity bonuses reflect real feed composition.
 * 3. Allocates and interleaves candidates according to manual DistributionConfig
 *    with transparent fallback redistribution.
 */
export function rankRecommendations(
  rawCandidates: VideoCandidate[],
  state: ExtensionState,
  options: RankOptions = {}
): DistributionPlanResult {
  const now = options.now ?? Date.now();
  const contextTopic =
    options.currentContextTopic !== undefined
      ? options.currentContextTopic
      : state.currentContextTopic;

  const unique = deduplicateCandidates(rawCandidates);
  if (unique.length === 0) {
    return allocateByDistribution([], state.distribution, state.diversity, options.maxItems);
  }

  const remaining = [...unique];
  const scoredList: ScoredCandidate[] = [];
  const selectedContext: Array<{ candidate: VideoCandidate; topics: string[] }> = [];

  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestScored: ScoredCandidate | null = null;

    for (let i = 0; i < remaining.length; i++) {
      const scored = scoreCandidate(
        remaining[i],
        state,
        selectedContext,
        now,
        contextTopic
      );
      if (!bestScored || scored.breakdown.finalScore > bestScored.breakdown.finalScore) {
        bestScored = scored;
        bestIdx = i;
      }
    }

    if (!bestScored) break;
    scoredList.push(bestScored);
    selectedContext.push({
      candidate: bestScored.candidate,
      topics: bestScored.breakdown.matchedTopics,
    });
    remaining.splice(bestIdx, 1);
  }

  return allocateByDistribution(
    scoredList,
    state.distribution,
    state.diversity,
    options.maxItems
  );
}
