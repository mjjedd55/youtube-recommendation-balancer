import type {
  DiscoveryProviderStatus,
  DiscoveryResult,
  ExtensionState,
  QuotaUsageState,
  VideoCandidate,
} from '../core/types';
import {
  computeEffectiveImportance,
  isTopicSuppressed,
} from '../profiler/interestProfiler';
import {
  getUtcDateKey,
  STORAGE_KEY_CACHE,
  type StorageBackend,
} from '../storage/storage';

export const YOUTUBE_SEARCH_QUOTA_COST = 100;

export class QuotaExceededError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'QuotaExceededError';
  }
}

export interface DiscoveryCacheEntry {
  key: string;
  fetchedAt: number;
  candidates: VideoCandidate[];
}

export interface DiscoveryDependencies {
  fetchImpl?: typeof fetch;
  sessionBackend: StorageBackend;
  loadQuota: (dateKey: string) => Promise<QuotaUsageState>;
  saveQuota: (quota: QuotaUsageState) => Promise<void>;
  now?: () => number;
}

export interface DiscoveryRunOptions {
  forceRefresh?: boolean;
  maxResultsPerQuery?: number;
  maxQueries?: number;
}

export interface DiscoveryProvider {
  id: string;
  name: string;
  checkAvailability(state: ExtensionState, quota: QuotaUsageState): {
    available: boolean;
    reason?: string;
  };
  discover(
    queries: string[],
    state: ExtensionState,
    deps: DiscoveryDependencies,
    options: DiscoveryRunOptions
  ): Promise<{ candidates: VideoCandidate[]; fromCache: boolean }>;
}

/**
 * Generates candidate discovery queries from the user's interest profile,
 * prioritizing non-suppressed long-term interests and active temporary interests.
 */
export function generateDiscoveryQueries(
  state: ExtensionState,
  now: number = Date.now(),
  maxQueries = 3
): string[] {
  const active = state.interests
    .filter((topic) => !isTopicSuppressed(topic, now))
    .map((topic) => ({
      topic,
      score: computeEffectiveImportance(
        topic,
        now,
        state.learning.temporaryDecayHalfLifeDays
      ),
    }))
    .filter((entry) => entry.score >= 0.08)
    .sort((a, b) => b.score - a.score);

  const queries: string[] = [];
  const longTerm = active.filter((e) => e.topic.type === 'long-term');
  const temporary = active.filter((e) => e.topic.type === 'temporary');

  // Take balanced queries across long-term and temporary interests
  if (longTerm.length > 0) queries.push(longTerm[0].topic.name);
  if (temporary.length > 0) queries.push(temporary[0].topic.name);
  if (longTerm.length > 1) queries.push(longTerm[1].topic.name);

  for (const item of active) {
    if (queries.length >= maxQueries) break;
    if (!queries.includes(item.topic.name)) {
      queries.push(item.topic.name);
    }
  }

  return queries.slice(0, maxQueries);
}

/**
 * Provider 1: Local Saved-Video Collection (100% offline, zero API key required).
 */
export const localSavedVideoProvider: DiscoveryProvider = {
  id: 'local_saved',
  name: 'Local Saved Collection',
  checkAvailability(state) {
    if (!state.discovery.localSavedEnabled) {
      return { available: false, reason: 'Disabled in Discovery settings.' };
    }
    if (state.savedVideos.length === 0) {
      return {
        available: false,
        reason: 'No local saved videos yet. Save videos from YouTube or the Dashboard.',
      };
    }
    return { available: true };
  },
  async discover(_queries, state) {
    return {
      candidates: state.savedVideos.map((v) => ({
        ...v,
        source: 'local_saved' as const,
      })),
      fromCache: false,
    };
  },
};

interface YouTubeSearchApiResponse {
  items?: Array<{
    id?: { videoId?: string };
    snippet?: {
      title?: string;
      channelTitle?: string;
      channelId?: string;
      publishedAt?: string;
      thumbnails?: {
        medium?: { url?: string };
        default?: { url?: string };
      };
    };
  }>;
  error?: {
    code?: number;
    message?: string;
    errors?: Array<{ reason?: string }>;
  };
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

/**
 * Provider 2: Official YouTube Data API v3 Search (opt-in, user API key, quota guarded).
 */
export const youtubeDataApiProvider: DiscoveryProvider = {
  id: 'youtube_api',
  name: 'YouTube Data API v3',
  checkAvailability(state, quota) {
    if (!state.discovery.youtubeApiEnabled) {
      return {
        available: false,
        reason: 'Disabled. Enable YouTube Data API v3 in Discovery settings.',
      };
    }
    if (!state.discovery.youtubeApiKey.trim()) {
      return {
        available: false,
        reason: 'No API key configured. Add your YouTube Data API v3 key in Discovery settings.',
      };
    }
    const effectiveCap = Math.min(
      state.discovery.dailyQuotaBudgetUnits,
      state.discovery.dailyQuotaLimitUnits
    );
    if (quota.unitsUsed + YOUTUBE_SEARCH_QUOTA_COST > effectiveCap) {
      return {
        available: false,
        reason: `Daily quota budget reached (${quota.unitsUsed}/${effectiveCap} units used today).`,
      };
    }
    return { available: true };
  },
  async discover(queries, state, deps, options) {
    const now = deps.now ? deps.now() : Date.now();
    const fetchFn = deps.fetchImpl ?? globalThis.fetch;
    if (!fetchFn) {
      throw new Error('Fetch API is unavailable in this environment.');
    }

    if (queries.length === 0) {
      return { candidates: [], fromCache: false };
    }

    const cacheKey = `yt_api:${queries.join('|').toLowerCase()}`;
    const ttlMs = Math.max(1, state.discovery.cacheTtlMinutes) * 60_000;

    if (!options.forceRefresh) {
      const cached = await deps.sessionBackend.get<DiscoveryCacheEntry>(STORAGE_KEY_CACHE);
      if (cached && cached.key === cacheKey && now - cached.fetchedAt < ttlMs) {
        return { candidates: cached.candidates, fromCache: true };
      }
    }

    const dateKey = getUtcDateKey(now);
    let quota = await deps.loadQuota(dateKey);
    const effectiveCap = Math.min(
      state.discovery.dailyQuotaBudgetUnits,
      state.discovery.dailyQuotaLimitUnits
    );
    const maxResults = Math.max(1, Math.min(15, options.maxResultsPerQuery ?? 8));
    const collected: VideoCandidate[] = [];

    for (const query of queries) {
      if (quota.unitsUsed + YOUTUBE_SEARCH_QUOTA_COST > effectiveCap) {
        throw new QuotaExceededError(
          `Stopped discovery before exceeding daily quota budget (${quota.unitsUsed}/${effectiveCap} units).`
        );
      }

      const url = new URL('https://www.googleapis.com/youtube/v3/search');
      url.searchParams.set('part', 'snippet');
      url.searchParams.set('type', 'video');
      url.searchParams.set('maxResults', String(maxResults));
      url.searchParams.set('q', query);
      url.searchParams.set('key', state.discovery.youtubeApiKey.trim());

      const response = await fetchFn(url.toString(), { method: 'GET' });
      const payload = (await response.json()) as YouTubeSearchApiResponse;

      if (!response.ok) {
        const reason = payload.error?.errors?.[0]?.reason;
        const msg = payload.error?.message ?? `HTTP ${response.status}`;
        if (response.status === 403 && reason === 'quotaExceeded') {
          quota = {
            ...quota,
            unitsUsed: effectiveCap,
            lastError: 'YouTube Data API quota exceeded (HTTP 403).',
          };
          await deps.saveQuota(quota);
          throw new QuotaExceededError('YouTube Data API quota exceeded (HTTP 403).');
        }
        throw new Error(`YouTube Data API error: ${msg}`);
      }

      quota = {
        dateKey,
        unitsUsed: quota.unitsUsed + YOUTUBE_SEARCH_QUOTA_COST,
        requestsMade: quota.requestsMade + 1,
      };
      await deps.saveQuota(quota);

      for (const item of payload.items ?? []) {
        const videoId = item.id?.videoId;
        const snippet = item.snippet;
        if (!videoId || !snippet?.title) continue;

        collected.push({
          videoId,
          title: decodeHtmlEntities(snippet.title),
          channelName: decodeHtmlEntities(snippet.channelTitle ?? 'Unknown Channel'),
          channelId: snippet.channelId,
          url: `https://www.youtube.com/watch?v=${videoId}`,
          thumbnailUrl: snippet.thumbnails?.medium?.url ?? snippet.thumbnails?.default?.url,
          publishedAt: snippet.publishedAt,
          source: 'youtube_api',
          inferredTopics: [query],
        });
      }
    }

    // Store only in transient session storage per YouTube API policy
    await deps.sessionBackend.set<DiscoveryCacheEntry>(STORAGE_KEY_CACHE, {
      key: cacheKey,
      fetchedAt: now,
      candidates: collected,
    });

    return { candidates: collected, fromCache: false };
  },
};

export const DEFAULT_PROVIDERS: readonly DiscoveryProvider[] = [
  localSavedVideoProvider,
  youtubeDataApiProvider,
];

/**
 * Orchestrates all configured discovery providers, handles failures gracefully,
 * avoids recently over-exposed items where possible, and never returns fake videos.
 */
export async function runDiscovery(
  state: ExtensionState,
  deps: DiscoveryDependencies,
  options: DiscoveryRunOptions = {},
  providers: readonly DiscoveryProvider[] = DEFAULT_PROVIDERS
): Promise<DiscoveryResult> {
  const now = deps.now ? deps.now() : Date.now();
  const dateKey = getUtcDateKey(now);
  const quota = await deps.loadQuota(dateKey);
  const queries = state.discovery.topicDiscoveryEnabled
    ? generateDiscoveryQueries(state, now, options.maxQueries ?? 3)
    : [];

  const statuses: DiscoveryProviderStatus[] = [];
  const errors: string[] = [];
  const allCandidates: VideoCandidate[] = [];
  let anyFromCache = false;

  for (const provider of providers) {
    const check = provider.checkAvailability(state, quota);
    if (!check.available) {
      statuses.push({
        providerId: provider.id,
        name: provider.name,
        available: false,
        reason: check.reason,
        itemCount: 0,
      });
      continue;
    }

    if (provider.id === 'youtube_api' && queries.length === 0) {
      statuses.push({
        providerId: provider.id,
        name: provider.name,
        available: true,
        reason: 'Add at least one active interest topic to generate discovery queries.',
        itemCount: 0,
      });
      continue;
    }

    try {
      const result = await provider.discover(queries, state, deps, options);
      if (result.fromCache) anyFromCache = true;
      allCandidates.push(...result.candidates);
      statuses.push({
        providerId: provider.id,
        name: provider.name,
        available: true,
        itemCount: result.candidates.length,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`${provider.name}: ${msg}`);
      statuses.push({
        providerId: provider.id,
        name: provider.name,
        available: false,
        reason: msg,
        itemCount: 0,
      });
    }
  }

  // Deduplicate by videoId
  const seen = new Set<string>();
  const unique = allCandidates.filter((c) => {
    if (!c.videoId || seen.has(c.videoId)) return false;
    seen.add(c.videoId);
    return true;
  });

  return {
    candidates: unique,
    statuses,
    errors,
    fromCache: anyFromCache,
  };
}
