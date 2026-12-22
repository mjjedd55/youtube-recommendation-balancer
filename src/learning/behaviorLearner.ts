import type {
  ExposureRecord,
  ExtensionState,
  FeedbackRecord,
  InterestTopic,
  LearningEvent,
} from '../core/types';
import {
  clamp01,
  createInterestTopic,
  normalizeTopicName,
  tokenizeText,
} from '../profiler/interestProfiler';

const MS_PER_DAY = 86_400_000;
const MAX_EXPOSURE_RECORDS = 300;
const MAX_FEEDBACK_RECORDS = 200;

function resolveTopicsForEvent(
  event: LearningEvent,
  existingInterests: InterestTopic[]
): string[] {
  if (event.topics && event.topics.length > 0) {
    return Array.from(new Set(event.topics.map(normalizeTopicName).filter(Boolean)));
  }

  const rawText = event.searchQuery || event.title || '';
  if (!rawText.trim()) return [];

  const lowerText = rawText.toLowerCase();
  const tokens = new Set(tokenizeText(rawText));

  // Match against existing interests first to avoid creating noisy duplicates
  const matchedExisting: string[] = [];
  for (const interest of existingInterests) {
    if (
      lowerText.includes(interest.name.toLowerCase()) ||
      interest.keywords.some((kw) => tokens.has(kw))
    ) {
      matchedExisting.push(interest.name);
    }
  }
  if (matchedExisting.length > 0) {
    return matchedExisting.slice(0, 3);
  }

  // For explicit search queries, treat the normalized query (up to 3 words) as a temporary topic
  if (event.searchQuery) {
    const cleanQuery = normalizeTopicName(event.searchQuery)
      .split(' ')
      .slice(0, 3)
      .join(' ');
    return cleanQuery ? [cleanQuery] : [];
  }

  // Fallback for video titles: pick first 2 meaningful tokens joined
  const topTokens = tokenizeText(rawText).slice(0, 2);
  return topTokens.length > 0 ? [topTokens.join(' ')] : [];
}

function maybePromoteToLongTerm(
  topic: InterestTopic,
  state: ExtensionState,
  now: number
): InterestTopic {
  if (topic.type === 'long-term') return topic;
  const spanDays = (now - topic.createdAt) / MS_PER_DAY;
  const meetsInteractions =
    topic.interactionCount >= state.learning.longTermPromotionThresholdInteractions;
  const meetsTimeSpan = spanDays >= state.learning.longTermPromotionMinSpanDays;

  if (meetsInteractions && meetsTimeSpan) {
    return {
      ...topic,
      type: 'long-term',
      importance: Math.max(0.55, topic.importance),
      updatedAt: now,
    };
  }
  return topic;
}

function upsertTemporarySignal(
  interests: InterestTopic[],
  topicName: string,
  importanceDelta: number,
  watchSecondsDelta: number,
  countInteraction: boolean,
  state: ExtensionState,
  now: number
): InterestTopic[] {
  const cleanName = normalizeTopicName(topicName);
  if (!cleanName) return interests;

  const existingIdx = interests.findIndex(
    (i) => i.name.toLowerCase() === cleanName.toLowerCase()
  );

  if (existingIdx === -1) {
    if (importanceDelta <= 0) return interests;
    const initialImportance = clamp01(Math.min(0.45, importanceDelta));
    const created = createInterestTopic(cleanName, 'temporary', initialImportance, now);
    created.totalWatchSeconds = Math.max(0, watchSecondsDelta);
    created.interactionCount = countInteraction ? 1 : 0;
    return [...interests, created];
  }

  const next = [...interests];
  const current = next[existingIdx];
  const updated: InterestTopic = {
    ...current,
    importance: clamp01(current.importance + importanceDelta),
    totalWatchSeconds: current.totalWatchSeconds + Math.max(0, watchSecondsDelta),
    interactionCount: current.interactionCount + (countInteraction ? 1 : 0),
    lastInteractedAt: importanceDelta > 0 ? now : current.lastInteractedAt,
    updatedAt: now,
  };

  next[existingIdx] = maybePromoteToLongTerm(updated, state, now);
  return next;
}

function recordExposure(
  history: ExposureRecord[],
  event: LearningEvent
): ExposureRecord[] {
  if (!event.videoId) return history;
  const idx = history.findIndex((r) => r.videoId === event.videoId);
  const next = [...history];

  if (idx >= 0) {
    next[idx] = {
      ...next[idx],
      exposedAt: event.timestamp,
      count: next[idx].count + 1,
      topics: Array.from(new Set([...next[idx].topics, ...(event.topics ?? [])])),
    };
  } else {
    next.unshift({
      videoId: event.videoId,
      channelName: event.channelName ?? '',
      topics: event.topics ?? [],
      exposedAt: event.timestamp,
      count: 1,
    });
  }

  return next.slice(0, MAX_EXPOSURE_RECORDS);
}

/**
 * Pure state transition applying an authorized local learning event.
 * Strictly respects privacy settings:
 * - Passive watch signals require `learning.enabled && learning.watchLearningEnabled`.
 * - Search signals require `learning.enabled && learning.searchLearningEnabled`.
 * - Opening a video and leaving immediately never establishes or boosts a permanent interest.
 */
export function applyLearningEvent(
  state: ExtensionState,
  event: LearningEvent
): ExtensionState {
  const now = event.timestamp || Date.now();

  if (event.type === 'exposure') {
    if (!state.enabled) return state;
    return {
      ...state,
      exposureHistory: recordExposure(state.exposureHistory, event),
      lastUpdatedAt: now,
    };
  }

  if (event.type === 'explicit_positive' || event.type === 'explicit_negative') {
    const topics = resolveTopicsForEvent(event, state.interests);
    const sentiment = event.type === 'explicit_positive' ? 'positive' : 'negative';
    const fbRecord: FeedbackRecord = {
      videoId: event.videoId ?? '',
      topics,
      channelName: event.channelName ?? '',
      sentiment,
      timestamp: now,
    };

    let nextInterests = state.interests;
    const delta = sentiment === 'positive' ? 0.14 : -0.18;
    for (const topic of topics) {
      nextInterests = upsertTemporarySignal(
        nextInterests,
        topic,
        delta,
        0,
        sentiment === 'positive',
        state,
        now
      );
    }

    return {
      ...state,
      interests: nextInterests,
      feedbackHistory: [fbRecord, ...state.feedbackHistory].slice(0, MAX_FEEDBACK_RECORDS),
      lastUpdatedAt: now,
    };
  }

  // All passive behavioral signals are strictly gated by master learning toggle
  if (!state.learning.enabled) {
    return state;
  }

  if (event.type === 'search_query') {
    if (!state.learning.searchLearningEnabled) {
      return state;
    }
    const topics = resolveTopicsForEvent(event, state.interests);
    if (topics.length === 0) return state;

    let nextInterests = state.interests;
    for (const topic of topics) {
      // A single search only creates/nudges a temporary interest, never permanent
      nextInterests = upsertTemporarySignal(
        nextInterests,
        topic,
        0.18,
        0,
        true,
        state,
        now
      );
    }
    return {
      ...state,
      interests: nextInterests,
      currentContextTopic: topics[0],
      lastUpdatedAt: now,
    };
  }

  if (event.type === 'video_opened') {
    if (!state.learning.watchLearningEnabled) {
      return state;
    }
    // Opening a video alone is a weak, tentative context signal; do NOT treat a click as strong preference
    const topics = resolveTopicsForEvent(event, state.interests);
    return {
      ...state,
      currentContextTopic: topics[0] ?? state.currentContextTopic,
      lastUpdatedAt: now,
    };
  }

  if (event.type === 'watch_progress') {
    if (!state.learning.watchLearningEnabled) {
      return state;
    }
    const watchSeconds = Math.max(0, event.watchSeconds ?? 0);
    const duration = Math.max(0, event.videoDurationSeconds ?? 0);
    const completionRatio = duration > 0 ? watchSeconds / duration : 0;

    const metDuration = watchSeconds >= state.learning.watchDurationThresholdSeconds;
    const metCompletion =
      duration > 0 && completionRatio >= state.learning.watchCompletionRatioThreshold;

    // Immediate bounce / short glance does NOT strengthen interest
    if (!metDuration && !metCompletion) {
      return state;
    }

    const topics = resolveTopicsForEvent(event, state.interests);
    if (topics.length === 0) return state;

    // Scale weight by engagement depth (capped so a single watch cannot max out importance)
    const engagementWeight = Math.min(
      0.22,
      0.08 + (metCompletion ? completionRatio * 0.12 : 0.06)
    );

    let nextInterests = state.interests;
    for (const topic of topics) {
      nextInterests = upsertTemporarySignal(
        nextInterests,
        topic,
        engagementWeight,
        watchSeconds,
        true,
        state,
        now
      );
    }

    return {
      ...state,
      interests: nextInterests,
      currentContextTopic: topics[0],
      lastUpdatedAt: now,
    };
  }

  return state;
}
