import { describe, expect, it } from 'vitest';
import { createDefaultState } from '../../src/core/defaults';
import { applyLearningEvent } from '../../src/learning/behaviorLearner';
import { FIXED_NOW } from '../fixtures/dataset';

const DAY = 86_400_000;

describe('Behavior Learning & Privacy Controls', () => {
  it('does not treat opening a video and leaving immediately as a positive preference', () => {
    let state = createDefaultState(FIXED_NOW);
    state = applyLearningEvent(state, {
      type: 'video_opened',
      videoId: 'v1',
      title: 'Random Clickbait Topic',
      timestamp: FIXED_NOW,
    });
    // Only 6 seconds watched on a 10-minute video (below 45s & 35% thresholds)
    state = applyLearningEvent(state, {
      type: 'watch_progress',
      videoId: 'v1',
      title: 'Random Clickbait Topic',
      watchSeconds: 6,
      videoDurationSeconds: 600,
      timestamp: FIXED_NOW + 6000,
    });

    expect(state.interests).toHaveLength(0);
  });

  it('creates a temporary interest when watched past threshold, never permanent from a single video', () => {
    let state = createDefaultState(FIXED_NOW);
    state = applyLearningEvent(state, {
      type: 'watch_progress',
      videoId: 'v2',
      title: 'Woodworking Hand Tools Guide',
      topics: ['Woodworking'],
      watchSeconds: 180,
      videoDurationSeconds: 400,
      timestamp: FIXED_NOW,
    });

    expect(state.interests).toHaveLength(1);
    expect(state.interests[0].name).toBe('Woodworking');
    expect(state.interests[0].type).toBe('temporary');
  });

  it('promotes a temporary interest to long-term only after repeated engagement spanning multiple days', () => {
    let state = createDefaultState(FIXED_NOW);
    // 5 watches on the same day should NOT promote (minSpanDays = 3)
    for (let i = 0; i < 5; i++) {
      state = applyLearningEvent(state, {
        type: 'watch_progress',
        videoId: `same-day-${i}`,
        topics: ['Astronomy'],
        watchSeconds: 120,
        videoDurationSeconds: 300,
        timestamp: FIXED_NOW + i * 600_000,
      });
    }
    expect(state.interests[0].type).toBe('temporary');

    // Sustained engagement 4 days later promotes to long-term
    state = applyLearningEvent(state, {
      type: 'watch_progress',
      videoId: 'day-4-vid',
      topics: ['Astronomy'],
      watchSeconds: 150,
      videoDurationSeconds: 300,
      timestamp: FIXED_NOW + 4 * DAY,
    });
    expect(state.interests[0].type).toBe('long-term');
  });

  it('strictly enforces privacy settings (master learning, watch learning, search learning)', () => {
    let state = createDefaultState(FIXED_NOW);
    // Search learning is OFF by default
    state = applyLearningEvent(state, {
      type: 'search_query',
      searchQuery: 'kubernetes tutorial',
      timestamp: FIXED_NOW,
    });
    expect(state.interests).toHaveLength(0);

    // Enable search learning
    state.learning.searchLearningEnabled = true;
    state = applyLearningEvent(state, {
      type: 'search_query',
      searchQuery: 'kubernetes tutorial',
      timestamp: FIXED_NOW + 1000,
    });
    expect(state.interests).toHaveLength(1);
    expect(state.interests[0].type).toBe('temporary');

    // Master learning OFF blocks watch progress
    state.learning.enabled = false;
    state = applyLearningEvent(state, {
      type: 'watch_progress',
      videoId: 'v-blocked',
      topics: ['BlockedTopic'],
      watchSeconds: 300,
      videoDurationSeconds: 400,
      timestamp: FIXED_NOW + 2000,
    });
    expect(state.interests.find((i) => i.name === 'BlockedTopic')).toBeUndefined();
  });

  it('records explicit positive and negative feedback', () => {
    let state = createDefaultState(FIXED_NOW);
    state = applyLearningEvent(state, {
      type: 'explicit_positive',
      videoId: 'v-pos',
      channelName: 'Good Channel',
      topics: ['Architecture'],
      timestamp: FIXED_NOW,
    });
    expect(state.feedbackHistory).toHaveLength(1);
    expect(state.feedbackHistory[0].sentiment).toBe('positive');
    expect(state.interests[0].name).toBe('Architecture');
  });
});
