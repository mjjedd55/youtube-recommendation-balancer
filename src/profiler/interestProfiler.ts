import type { InterestTopic, InterestType, VideoCandidate } from '../core/types';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'your', 'about',
  'into', 'over', 'what', 'when', 'where', 'which', 'while', 'how', 'why',
  'are', 'was', 'were', 'been', 'have', 'has', 'had', 'not', 'but', 'you',
  'all', 'can', 'will', 'just', 'more', 'most', 'very', 'new', 'best',
  'video', 'official', 'full', 'part', 'episode', 'ep', 'hd', '4k',
]);

const MS_PER_DAY = 86_400_000;
const MS_PER_HOUR = 3_600_000;

export function normalizeTopicName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

export function slugifyTopic(name: string): string {
  return normalizeTopicName(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || `topic-${Date.now()}`;
}

export function tokenizeText(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s#+.-]/g, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/^[.-]+|[.-]+$/g, ''))
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

/**
 * Computes effective importance of an interest at `now`.
 * - Long-term interests do not time-decay.
 * - Temporary interests decay exponentially with configurable half-life.
 * - Temporarily suppressed interests are attenuated (0.15x) until `suppressedUntil`.
 */
export function computeEffectiveImportance(
  topic: InterestTopic,
  now: number,
  defaultHalfLifeDays: number
): number {
  let effective = clamp01(topic.importance);

  if (topic.type === 'temporary') {
    const elapsedDays = Math.max(0, (now - topic.lastInteractedAt) / MS_PER_DAY);
    const halfLife = Math.max(0.25, topic.decayHalfLifeDays ?? defaultHalfLifeDays);
    effective = effective * Math.pow(0.5, elapsedDays / halfLife);
  }

  if (topic.suppressedUntil && now < topic.suppressedUntil) {
    effective *= 0.15;
  }

  return Number(effective.toFixed(4));
}

export function isTopicSuppressed(topic: InterestTopic, now: number): boolean {
  return Boolean(topic.suppressedUntil && now < topic.suppressedUntil);
}

export function createInterestTopic(
  name: string,
  type: InterestType,
  importance: number,
  now: number = Date.now(),
  extraKeywords: string[] = []
): InterestTopic {
  const cleanName = normalizeTopicName(name);
  const baseKeywords = tokenizeText(cleanName);
  const keywords = Array.from(
    new Set([cleanName.toLowerCase(), ...baseKeywords, ...extraKeywords.map((k) => k.toLowerCase().trim())])
  ).filter(Boolean);

  return {
    id: `${slugifyTopic(cleanName)}-${Math.random().toString(36).slice(2, 7)}`,
    name: cleanName,
    type,
    importance: clamp01(importance),
    keywords,
    createdAt: now,
    updatedAt: now,
    lastInteractedAt: now,
    interactionCount: 1,
    totalWatchSeconds: 0,
  };
}

export function addInterest(
  interests: InterestTopic[],
  name: string,
  type: InterestType,
  importance: number,
  now: number = Date.now(),
  extraKeywords: string[] = []
): InterestTopic[] {
  const cleanName = normalizeTopicName(name);
  if (!cleanName) return interests;

  const existing = interests.find(
    (item) => item.name.toLowerCase() === cleanName.toLowerCase()
  );
  if (existing) {
    return interests.map((item) =>
      item.id === existing.id
        ? {
            ...item,
            type,
            importance: clamp01(importance),
            keywords: Array.from(
              new Set([...item.keywords, ...extraKeywords.map((k) => k.toLowerCase().trim())])
            ).filter(Boolean),
            updatedAt: now,
            lastInteractedAt: now,
          }
        : item
    );
  }

  return [...interests, createInterestTopic(cleanName, type, importance, now, extraKeywords)];
}

export function renameInterest(
  interests: InterestTopic[],
  id: string,
  newName: string,
  now: number = Date.now()
): InterestTopic[] {
  const cleanName = normalizeTopicName(newName);
  if (!cleanName) return interests;

  return interests.map((item) => {
    if (item.id !== id) return item;
    const newTokens = tokenizeText(cleanName);
    return {
      ...item,
      name: cleanName,
      keywords: Array.from(new Set([cleanName.toLowerCase(), ...newTokens, ...item.keywords])),
      updatedAt: now,
    };
  });
}

export function mergeInterests(
  interests: InterestTopic[],
  sourceId: string,
  targetId: string,
  now: number = Date.now()
): InterestTopic[] {
  if (sourceId === targetId) return interests;
  const source = interests.find((i) => i.id === sourceId);
  const target = interests.find((i) => i.id === targetId);
  if (!source || !target) return interests;

  const merged: InterestTopic = {
    ...target,
    importance: clamp01(Math.max(target.importance, source.importance)),
    keywords: Array.from(
      new Set([...target.keywords, ...source.keywords, source.name.toLowerCase()])
    ),
    interactionCount: target.interactionCount + source.interactionCount,
    totalWatchSeconds: target.totalWatchSeconds + source.totalWatchSeconds,
    createdAt: Math.min(target.createdAt, source.createdAt),
    lastInteractedAt: Math.max(target.lastInteractedAt, source.lastInteractedAt),
    updatedAt: now,
  };

  return interests
    .filter((i) => i.id !== sourceId)
    .map((i) => (i.id === targetId ? merged : i));
}

export function removeInterest(interests: InterestTopic[], id: string): InterestTopic[] {
  return interests.filter((i) => i.id !== id);
}

export function setInterestImportance(
  interests: InterestTopic[],
  id: string,
  importance: number,
  now: number = Date.now()
): InterestTopic[] {
  return interests.map((item) =>
    item.id === id ? { ...item, importance: clamp01(importance), updatedAt: now } : item
  );
}

export function promoteToLongTerm(
  interests: InterestTopic[],
  id: string,
  now: number = Date.now()
): InterestTopic[] {
  return interests.map((item) =>
    item.id === id
      ? {
          ...item,
          type: 'long-term',
          importance: Math.max(0.5, item.importance),
          updatedAt: now,
        }
      : item
  );
}

export function demoteToTemporary(
  interests: InterestTopic[],
  id: string,
  now: number = Date.now()
): InterestTopic[] {
  return interests.map((item) =>
    item.id === id
      ? {
          ...item,
          type: 'temporary',
          lastInteractedAt: now,
          updatedAt: now,
        }
      : item
  );
}

export function suppressTopicTemporarily(
  interests: InterestTopic[],
  id: string,
  cooldownHours: number,
  now: number = Date.now()
): InterestTopic[] {
  const until = now + Math.max(1, cooldownHours) * MS_PER_HOUR;
  return interests.map((item) =>
    item.id === id ? { ...item, suppressedUntil: until, updatedAt: now } : item
  );
}

export function clearTopicSuppression(
  interests: InterestTopic[],
  id: string,
  now: number = Date.now()
): InterestTopic[] {
  return interests.map((item) => {
    if (item.id !== id) return item;
    const { suppressedUntil: _removed, ...rest } = item;
    return { ...rest, updatedAt: now };
  });
}

export function clearTemporaryInterests(interests: InterestTopic[]): InterestTopic[] {
  return interests.filter((item) => item.type !== 'temporary');
}

export function pruneExpiredTemporaryInterests(
  interests: InterestTopic[],
  now: number,
  defaultHalfLifeDays: number,
  minEffectiveImportance = 0.03
): InterestTopic[] {
  return interests.filter((item) => {
    if (item.type === 'long-term') return true;
    return computeEffectiveImportance(item, now, defaultHalfLifeDays) >= minEffectiveImportance;
  });
}

export interface TopicMatchResult {
  matchedInterests: InterestTopic[];
  relevanceScore: number;
  matchedTopicNames: string[];
}

/**
 * Matches a video candidate against the user's interest profile using title,
 * channel name, and inferred/tagged topics.
 */
export function matchCandidateToInterests(
  candidate: VideoCandidate,
  interests: InterestTopic[]
): TopicMatchResult {
  if (interests.length === 0) {
    return { matchedInterests: [], relevanceScore: 0, matchedTopicNames: [] };
  }

  const combinedText = [
    candidate.title,
    candidate.channelName,
    ...(candidate.inferredTopics ?? []),
  ]
    .join(' ')
    .toLowerCase();

  const textTokens = new Set(tokenizeText(combinedText));
  const matchedInterests: InterestTopic[] = [];
  let bestMatchStrength = 0;

  for (const interest of interests) {
    const nameLower = interest.name.toLowerCase();
    let strength = 0;

    // Exact phrase match on interest name or inferred topics
    if (
      combinedText.includes(nameLower) ||
      (candidate.inferredTopics ?? []).some((t) => t.toLowerCase() === nameLower)
    ) {
      strength = 1.0;
    } else {
      let keywordHits = 0;
      for (const kw of interest.keywords) {
        if (kw.includes(' ')) {
          if (combinedText.includes(kw)) keywordHits += 1.5;
        } else if (textTokens.has(kw)) {
          keywordHits += 1;
        }
      }
      if (keywordHits > 0) {
        strength = Math.min(0.95, 0.45 + keywordHits * 0.25);
      }
    }

    if (strength > 0) {
      matchedInterests.push(interest);
      if (strength > bestMatchStrength) {
        bestMatchStrength = strength;
      }
    }
  }

  return {
    matchedInterests,
    relevanceScore: Number(bestMatchStrength.toFixed(4)),
    matchedTopicNames: matchedInterests.map((i) => i.name),
  };
}
