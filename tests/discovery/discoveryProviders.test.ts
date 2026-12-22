import { describe, expect, it, vi } from 'vitest';
import {
  runDiscovery,
  YOUTUBE_SEARCH_QUOTA_COST,
} from '../../src/discovery/discoveryProviders';
import {
  createMemoryBackend,
  getUtcDateKey,
  StateRepository,
} from '../../src/storage/storage';
import { createRealisticState, FIXED_NOW } from '../fixtures/dataset';

describe('Discovery Providers & Quota Guard', () => {
  it('returns honest empty state with clear provider reasons when unconfigured (never fake videos)', async () => {
    const state = createRealisticState(FIXED_NOW);
    const repo = new StateRepository(createMemoryBackend());
    const sessionBackend = createMemoryBackend();

    const result = await runDiscovery(state, {
      sessionBackend,
      loadQuota: (d) => repo.loadQuota(d),
      saveQuota: (q) => repo.saveQuota(q),
      now: () => FIXED_NOW,
    });

    expect(result.candidates).toEqual([]);
    expect(result.statuses.every((s) => !s.available)).toBe(true);
    expect(result.statuses.some((s) => s.reason?.includes('No local saved videos'))).toBe(true);
  });

  it('serves local saved videos offline with zero API key', async () => {
    const state = createRealisticState(FIXED_NOW);
    state.savedVideos = [
      {
        videoId: 'saved-1',
        title: 'Offline Saved Architecture Lecture',
        channelName: 'MIT OCW',
        url: 'https://www.youtube.com/watch?v=saved-1',
        source: 'local_saved',
        inferredTopics: ['Programming'],
      },
    ];
    const repo = new StateRepository(createMemoryBackend());
    const sessionBackend = createMemoryBackend();

    const result = await runDiscovery(state, {
      sessionBackend,
      loadQuota: (d) => repo.loadQuota(d),
      saveQuota: (q) => repo.saveQuota(q),
      now: () => FIXED_NOW,
    });

    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0].source).toBe('local_saved');
  });

  it('fetches YouTube Data API v3, tracks quota, and caches in transient session storage', async () => {
    const state = createRealisticState(FIXED_NOW);
    state.discovery.youtubeApiEnabled = true;
    state.discovery.youtubeApiKey = 'test-user-key-local-only';
    state.discovery.dailyQuotaBudgetUnits = 500;

    const repo = new StateRepository(createMemoryBackend());
    const sessionBackend = createMemoryBackend();

    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        items: [
          {
            id: { videoId: 'api-vid-1' },
            snippet: {
              title: 'TypeScript &amp; Systems Design',
              channelTitle: 'Engineering Talk',
              channelId: 'ch-1',
              publishedAt: '2026-12-20T00:00:00Z',
            },
          },
        ],
      }),
    })) as unknown as typeof fetch;

    const first = await runDiscovery(
      state,
      {
        fetchImpl: fetchMock,
        sessionBackend,
        loadQuota: (d) => repo.loadQuota(d),
        saveQuota: (q) => repo.saveQuota(q),
        now: () => FIXED_NOW,
      },
      { maxQueries: 2 }
    );

    expect(first.fromCache).toBe(false);
    expect(first.candidates).toHaveLength(1);
    expect(first.candidates[0].title).toBe('TypeScript & Systems Design');
    const quotaAfterFirst = await repo.loadQuota(getUtcDateKey(FIXED_NOW));
    expect(quotaAfterFirst.unitsUsed).toBe(2 * YOUTUBE_SEARCH_QUOTA_COST);

    // Second call within TTL hits session cache and uses zero additional quota
    const second = await runDiscovery(
      state,
      {
        fetchImpl: fetchMock,
        sessionBackend,
        loadQuota: (d) => repo.loadQuota(d),
        saveQuota: (q) => repo.saveQuota(q),
        now: () => FIXED_NOW + 60_000,
      },
      { maxQueries: 2 }
    );
    expect(second.fromCache).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('handles HTTP 403 quotaExceeded and blocks further requests once budget is exhausted', async () => {
    const state = createRealisticState(FIXED_NOW);
    state.discovery.youtubeApiEnabled = true;
    state.discovery.youtubeApiKey = 'test-key';
    state.discovery.dailyQuotaBudgetUnits = 200;

    const repo = new StateRepository(createMemoryBackend());
    const sessionBackend = createMemoryBackend();

    const fetch403 = vi.fn(async () => ({
      ok: false,
      status: 403,
      json: async () => ({
        error: {
          code: 403,
          message: 'The request cannot be completed because you have exceeded your quota.',
          errors: [{ reason: 'quotaExceeded' }],
        },
      }),
    })) as unknown as typeof fetch;

    const result = await runDiscovery(
      state,
      {
        fetchImpl: fetch403,
        sessionBackend,
        loadQuota: (d) => repo.loadQuota(d),
        saveQuota: (q) => repo.saveQuota(q),
        now: () => FIXED_NOW,
      },
      { maxQueries: 1 }
    );

    expect(result.candidates).toEqual([]);
    expect(result.errors.some((e) => e.includes('quota exceeded'))).toBe(true);

    // Subsequent call should be blocked pre-flight without invoking fetch
    const fetchSpy = vi.fn() as unknown as typeof fetch;
    const blocked = await runDiscovery(
      state,
      {
        fetchImpl: fetchSpy,
        sessionBackend,
        loadQuota: (d) => repo.loadQuota(d),
        saveQuota: (q) => repo.saveQuota(q),
        now: () => FIXED_NOW + 5000,
      },
      { maxQueries: 1 }
    );
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(blocked.statuses.find((s) => s.providerId === 'youtube_api')?.available).toBe(false);
  });
});
