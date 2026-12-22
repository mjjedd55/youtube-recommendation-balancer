import { createDefaultState } from '../../src/core/defaults';
import type { ExtensionState, InterestTopic, VideoCandidate } from '../../src/core/types';

export const FIXED_NOW = new Date('2026-12-22T12:00:00Z').getTime();
const DAY = 86_400_000;

export function createRealisticInterests(now = FIXED_NOW): InterestTopic[] {
  return [
    {
      id: 'lt-programming',
      name: 'Programming',
      type: 'long-term',
      importance: 0.9,
      keywords: ['programming', 'typescript', 'rust', 'compiler', 'architecture', 'software'],
      createdAt: now - 60 * DAY,
      updatedAt: now - 2 * DAY,
      lastInteractedAt: now - 2 * DAY,
      interactionCount: 28,
      totalWatchSeconds: 18400,
    },
    {
      id: 'lt-science',
      name: 'Science',
      type: 'long-term',
      importance: 0.75,
      keywords: ['science', 'physics', 'astronomy', 'space', 'quantum', 'biology'],
      createdAt: now - 90 * DAY,
      updatedAt: now - 5 * DAY,
      lastInteractedAt: now - 5 * DAY,
      interactionCount: 19,
      totalWatchSeconds: 12100,
    },
    {
      id: 'tmp-elden-ring',
      name: 'Elden Ring',
      type: 'temporary',
      importance: 0.85,
      keywords: ['elden', 'ring', 'boss', 'build', 'fromsoftware'],
      createdAt: now - 1 * DAY,
      updatedAt: now - 3_600_000,
      lastInteractedAt: now - 3_600_000,
      interactionCount: 3,
      totalWatchSeconds: 1900,
    },
    {
      id: 'tmp-coffee',
      name: 'Espresso',
      type: 'temporary',
      importance: 0.55,
      keywords: ['espresso', 'coffee', 'grinder', 'extraction'],
      createdAt: now - 2 * DAY,
      updatedAt: now - 1 * DAY,
      lastInteractedAt: now - 1 * DAY,
      interactionCount: 2,
      totalWatchSeconds: 900,
    },
  ];
}

export function createRealisticCandidates(): VideoCandidate[] {
  return [
    {
      videoId: 'vid-er-1',
      title: 'Elden Ring Best Boss Builds Explained',
      channelName: 'Souls Lab',
      url: 'https://www.youtube.com/watch?v=vid-er-1',
      source: 'youtube_home',
      inferredTopics: ['Elden Ring'],
    },
    {
      videoId: 'vid-er-2',
      title: 'Elden Ring Best Boss Builds Tier List',
      channelName: 'Souls Lab',
      url: 'https://www.youtube.com/watch?v=vid-er-2',
      source: 'youtube_home',
      inferredTopics: ['Elden Ring'],
    },
    {
      videoId: 'vid-er-3',
      title: 'Elden Ring Hidden Boss Lore Deep Dive',
      channelName: 'Lore Archive',
      url: 'https://www.youtube.com/watch?v=vid-er-3',
      source: 'youtube_home',
      inferredTopics: ['Elden Ring'],
    },
    {
      videoId: 'vid-prog-1',
      title: 'Building a TypeScript Compiler From Scratch',
      channelName: 'Systems Craft',
      url: 'https://www.youtube.com/watch?v=vid-prog-1',
      source: 'youtube_home',
      inferredTopics: ['Programming'],
    },
    {
      videoId: 'vid-prog-2',
      title: 'Rust Memory Model and Software Architecture',
      channelName: 'LowLevel Studio',
      url: 'https://www.youtube.com/watch?v=vid-prog-2',
      source: 'youtube_home',
      inferredTopics: ['Programming'],
    },
    {
      videoId: 'vid-sci-1',
      title: 'How James Webb Telescopes Measure Exoplanet Atmospheres',
      channelName: 'Orbital Mechanics',
      url: 'https://www.youtube.com/watch?v=vid-sci-1',
      source: 'youtube_home',
      inferredTopics: ['Science'],
    },
    {
      videoId: 'vid-sci-2',
      title: 'Quantum Interference Explained Visually',
      channelName: 'Physics Frame',
      url: 'https://www.youtube.com/watch?v=vid-sci-2',
      source: 'youtube_home',
      inferredTopics: ['Science'],
    },
    {
      videoId: 'vid-cof-1',
      title: 'Dialing In Espresso Extraction Temperature',
      channelName: 'Brew Science',
      url: 'https://www.youtube.com/watch?v=vid-cof-1',
      source: 'youtube_home',
      inferredTopics: ['Espresso'],
    },
    {
      videoId: 'vid-disc-1',
      title: 'Japanese Joinery Without Nails: Traditional Carpentry',
      channelName: 'Timber Craft',
      url: 'https://www.youtube.com/watch?v=vid-disc-1',
      source: 'youtube_home',
    },
    {
      videoId: 'vid-disc-2',
      title: 'The Engineering Behind Mechanical Watch Escapements',
      channelName: 'Horology Desk',
      url: 'https://www.youtube.com/watch?v=vid-disc-2',
      source: 'youtube_home',
    },
  ];
}

export function createRealisticState(now = FIXED_NOW): ExtensionState {
  const base = createDefaultState(now);
  return {
    ...base,
    interests: createRealisticInterests(now),
    currentContextTopic: 'Elden Ring',
  };
}
