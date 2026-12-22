import type {
  DiversityConfig,
  ExposureRecord,
  VideoCandidate,
  VideoFormat,
} from '../core/types';
import { clamp01, tokenizeText } from '../profiler/interestProfiler';

const MS_PER_HOUR = 3_600_000;

export function tokenizeTitle(title: string): Set<string> {
  return new Set(tokenizeText(title));
}

function buildBigrams(tokens: string[]): Set<string> {
  const bigrams = new Set<string>();
  for (let i = 0; i < tokens.length - 1; i++) {
    bigrams.add(`${tokens[i]}_${tokens[i + 1]}`);
  }
  return bigrams;
}

/**
 * Computes lexical similarity between two titles in [0, 1] using
 * a blend of token Jaccard and bigram overlap.
 */
export function computeTitleSimilarity(titleA: string, titleB: string): number {
  const tokensA = tokenizeText(titleA);
  const tokensB = tokenizeText(titleB);
  if (tokensA.length === 0 || tokensB.length === 0) return 0;

  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  let intersection = 0;
  for (const t of setA) {
    if (setB.has(t)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  const tokenJaccard = union === 0 ? 0 : intersection / union;

  const biA = buildBigrams(tokensA);
  const biB = buildBigrams(tokensB);
  let biInter = 0;
  for (const b of biA) {
    if (biB.has(b)) biInter++;
  }
  const biUnion = biA.size + biB.size - biInter;
  const biJaccard = biUnion === 0 ? tokenJaccard : biInter / biUnion;

  return Number((tokenJaccard * 0.7 + biJaccard * 0.3).toFixed(4));
}

export function detectVideoFormat(candidate: VideoCandidate): VideoFormat {
  if (candidate.format) return candidate.format;
  if (candidate.url.includes('/shorts/')) return 'short';
  if (candidate.url.includes('list=')) return 'playlist';
  if (candidate.durationSeconds !== undefined && candidate.durationSeconds > 0 && candidate.durationSeconds <= 60) {
    return 'short';
  }
  return 'standard';
}

export interface PenaltyEvaluation {
  value: number;
  reasons: string[];
}

/**
 * Evaluates repetition penalty against already-selected feed candidates
 * and current-topic suppression settings.
 */
export function computeRepetitionPenalty(
  candidate: VideoCandidate,
  candidateTopics: string[],
  alreadySelected: Array<{ candidate: VideoCandidate; topics: string[] }>,
  diversity: DiversityConfig,
  currentContextTopic: string | null
): PenaltyEvaluation {
  let penalty = 0;
  const reasons: string[] = [];

  const normTopics = new Set(candidateTopics.map((t) => t.toLowerCase()));
  const normChannel = candidate.channelName.trim().toLowerCase();
  const candFormat = detectVideoFormat(candidate);

  let sameTopicCount = 0;
  let sameChannelCount = 0;
  let maxTitleSim = 0;
  let sameFormatCount = 0;

  for (const item of alreadySelected) {
    if (item.candidate.channelName.trim().toLowerCase() === normChannel && normChannel) {
      sameChannelCount++;
    }
    const overlap = item.topics.some((t) => normTopics.has(t.toLowerCase()));
    if (overlap) {
      sameTopicCount++;
    }
    const sim = computeTitleSimilarity(candidate.title, item.candidate.title);
    if (sim > maxTitleSim) maxTitleSim = sim;

    if (candFormat !== 'standard' && detectVideoFormat(item.candidate) === candFormat) {
      sameFormatCount++;
    }
  }

  if (sameTopicCount > 0) {
    const topicPen = Math.min(1, sameTopicCount * 0.25) * diversity.topicRepetitionSensitivity;
    penalty += topicPen;
    reasons.push(`Topic repeated ${sameTopicCount}x in feed (-${topicPen.toFixed(2)})`);
  }

  if (sameChannelCount > 0) {
    const chanPen = Math.min(1, sameChannelCount * 0.4) * diversity.channelRepetitionSensitivity;
    penalty += chanPen;
    reasons.push(`Channel "${candidate.channelName}" repeated ${sameChannelCount}x (-${chanPen.toFixed(2)})`);
  }

  if (maxTitleSim >= 0.45) {
    const simPen = maxTitleSim * 0.55;
    penalty += simPen;
    reasons.push(`High title similarity (${Math.round(maxTitleSim * 100)}%) (-${simPen.toFixed(2)})`);
  }

  if (sameFormatCount >= 2) {
    const fmtPen = Math.min(0.35, sameFormatCount * 0.1);
    penalty += fmtPen;
    reasons.push(`Repeated "${candFormat}" format (-${fmtPen.toFixed(2)})`);
  }

  if (
    currentContextTopic &&
    normTopics.has(currentContextTopic.toLowerCase()) &&
    diversity.currentTopicSuppression > 0
  ) {
    const supPen = diversity.currentTopicSuppression * 0.6;
    penalty += supPen;
    reasons.push(`Current-topic suppression on "${currentContextTopic}" (-${supPen.toFixed(2)})`);
  }

  return {
    value: Number(Math.min(1.5, penalty).toFixed(4)),
    reasons,
  };
}

/**
 * Evaluates penalty for recently exposed videos, channels, and topics.
 */
export function computeRecentExposurePenalty(
  candidate: VideoCandidate,
  candidateTopics: string[],
  exposureHistory: ExposureRecord[],
  now: number
): PenaltyEvaluation {
  if (exposureHistory.length === 0) {
    return { value: 0, reasons: [] };
  }

  let penalty = 0;
  const reasons: string[] = [];
  const normChannel = candidate.channelName.trim().toLowerCase();
  const normTopics = new Set(candidateTopics.map((t) => t.toLowerCase()));

  // Exact video exposure (strongest penalty, decays over 48 hours)
  const exact = exposureHistory.find((r) => r.videoId === candidate.videoId);
  if (exact) {
    const hoursAgo = Math.max(0, (now - exact.exposedAt) / MS_PER_HOUR);
    if (hoursAgo < 48) {
      const recency = 1 - hoursAgo / 48;
      const countFactor = Math.min(1, 0.5 + exact.count * 0.2);
      const exactPen = recency * countFactor;
      penalty += exactPen;
      reasons.push(`Shown ${exact.count}x recently (-${exactPen.toFixed(2)})`);
    }
  }

  // Recent channel saturation (within 12 hours)
  let recentChannelHits = 0;
  let recentTopicHits = 0;
  for (const rec of exposureHistory) {
    const hoursAgo = Math.max(0, (now - rec.exposedAt) / MS_PER_HOUR);
    if (hoursAgo > 12) continue;
    if (rec.channelName.trim().toLowerCase() === normChannel && normChannel) {
      recentChannelHits++;
    }
    if (rec.topics.some((t) => normTopics.has(t.toLowerCase()))) {
      recentTopicHits++;
    }
  }

  if (recentChannelHits >= 3) {
    const chPen = Math.min(0.4, (recentChannelHits - 2) * 0.1);
    penalty += chPen;
    reasons.push(`Channel recently over-exposed (-${chPen.toFixed(2)})`);
  }

  if (recentTopicHits >= 5) {
    const tpPen = Math.min(0.35, (recentTopicHits - 4) * 0.07);
    penalty += tpPen;
    reasons.push(`Topic recently over-exposed (-${tpPen.toFixed(2)})`);
  }

  return {
    value: Number(Math.min(1.2, penalty).toFixed(4)),
    reasons,
  };
}

/**
 * Rewards introducing an underrepresented topic or new channel into the current feed.
 */
export function computeDiversityBonus(
  candidate: VideoCandidate,
  candidateTopics: string[],
  alreadySelected: Array<{ candidate: VideoCandidate; topics: string[] }>,
  diversity: DiversityConfig
): PenaltyEvaluation {
  if (alreadySelected.length === 0) {
    return { value: 0, reasons: [] };
  }

  const seenTopics = new Set<string>();
  const seenChannels = new Set<string>();
  for (const item of alreadySelected) {
    for (const t of item.topics) seenTopics.add(t.toLowerCase());
    if (item.candidate.channelName) {
      seenChannels.add(item.candidate.channelName.trim().toLowerCase());
    }
  }

  let bonus = 0;
  const reasons: string[] = [];

  const hasNewTopic =
    candidateTopics.length > 0
      ? candidateTopics.some((t) => !seenTopics.has(t.toLowerCase()))
      : true;
  if (hasNewTopic) {
    const tBonus = 0.35 * (0.5 + diversity.discoveryLevel * 0.5);
    bonus += tBonus;
    reasons.push(`Introduces underrepresented topic (+${tBonus.toFixed(2)})`);
  }

  const normChannel = candidate.channelName.trim().toLowerCase();
  if (normChannel && !seenChannels.has(normChannel)) {
    const cBonus = 0.2 * (0.5 + diversity.channelRepetitionSensitivity * 0.5);
    bonus += cBonus;
    reasons.push(`New channel in feed (+${cBonus.toFixed(2)})`);
  }

  return {
    value: Number(clamp01(bonus).toFixed(4)),
    reasons,
  };
}
