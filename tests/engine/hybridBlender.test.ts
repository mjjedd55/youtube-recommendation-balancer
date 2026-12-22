import { describe, expect, it } from 'vitest';
import type { VideoCandidate } from '../../src/core/types';
import { rankHybridRecommendations } from '../../src/engine/hybridBlender';
import {
  createRealisticCandidates,
  createRealisticState,
  FIXED_NOW,
} from '../fixtures/dataset';

describe('Hybrid Mode Blender (Mode C)', () => {
  const customCandidates: VideoCandidate[] = [
    {
      videoId: 'custom-1',
      title: 'Distributed Systems Consensus Visualized',
      channelName: 'Paper Club',
      url: 'https://www.youtube.com/watch?v=custom-1',
      source: 'youtube_api',
      inferredTopics: ['Programming'],
    },
    {
      videoId: 'custom-2',
      title: 'Deep Ocean Hydrothermal Vents Documentary',
      channelName: 'Marine Science',
      url: 'https://www.youtube.com/watch?v=custom-2',
      source: 'youtube_api',
      inferredTopics: ['Science'],
    },
    {
      videoId: 'custom-3',
      title: 'Analog Synthesizer Design Fundamentals',
      channelName: 'Audio Circuits',
      url: 'https://www.youtube.com/watch?v=custom-3',
      source: 'local_saved',
    },
    {
      videoId: 'custom-4',
      title: 'History of Swiss Grid Typography',
      channelName: 'Design Archive',
      url: 'https://www.youtube.com/watch?v=custom-4',
      source: 'local_saved',
    },
  ];

  it('blends YouTube and Custom sources using configured percentage split', () => {
    const state = createRealisticState(FIXED_NOW);
    state.mode = 'hybrid';
    state.hybridSplit = { youtubePercent: 60, customPercent: 40 };

    const result = rankHybridRecommendations(
      createRealisticCandidates(),
      customCandidates,
      state,
      { now: FIXED_NOW, maxItems: 10 }
    );

    expect(result.plan.ordered).toHaveLength(10);
    expect(result.hybridReport.youtubeActualCount).toBe(6);
    expect(result.hybridReport.customActualCount).toBe(4);
    expect(result.hybridReport.fallbackNotice).toBeNull();
  });

  it('falls back cleanly to YouTube candidates and reports notice when Custom discovery is empty', () => {
    const state = createRealisticState(FIXED_NOW);
    state.mode = 'hybrid';
    state.hybridSplit = { youtubePercent: 50, customPercent: 50 };

    const result = rankHybridRecommendations(createRealisticCandidates(), [], state, {
      now: FIXED_NOW,
      maxItems: 8,
    });

    expect(result.plan.ordered).toHaveLength(8);
    expect(result.hybridReport.youtubeActualCount).toBe(8);
    expect(result.hybridReport.customActualCount).toBe(0);
    expect(result.hybridReport.fallbackNotice).toContain('Custom discovery provided 0/4');
  });

  it('deduplicates videos present in both YouTube and Custom pools', () => {
    const state = createRealisticState(FIXED_NOW);
    state.mode = 'hybrid';
    const yt = createRealisticCandidates();
    const overlappingCustom: VideoCandidate[] = [
      { ...yt[0], source: 'local_saved' },
      ...customCandidates,
    ];

    const result = rankHybridRecommendations(yt, overlappingCustom, state, {
      now: FIXED_NOW,
      maxItems: 10,
    });
    const ids = result.plan.ordered.map((s) => s.candidate.videoId);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
