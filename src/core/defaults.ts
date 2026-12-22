import type {
  DistributionConfig,
  DiscoveryConfig,
  DiversityConfig,
  ExtensionState,
  HybridSourceSplit,
  LearningConfig,
  ScoringWeights,
} from './types';

export const SCHEMA_VERSION = 1;

export const DEFAULT_DISTRIBUTION: DistributionConfig = {
  currentTopic: 30,
  longTerm: 40,
  related: 20,
  discovery: 10,
};

export const DEFAULT_HYBRID_SPLIT: HybridSourceSplit = {
  youtubePercent: 60,
  customPercent: 40,
};

export const DEFAULT_WEIGHTS: ScoringWeights = {
  longTermInterest: 1.0,
  temporaryInterest: 0.75,
  topicRelevance: 0.65,
  discoveryBonus: 0.55,
  diversityBonus: 0.5,
  userFeedback: 0.9,
  sourcePreference: 0.25,
  repetitionPenalty: 0.85,
  recentExposurePenalty: 0.6,
};

export const DEFAULT_DIVERSITY: DiversityConfig = {
  topicRepetitionSensitivity: 0.65,
  channelRepetitionSensitivity: 0.7,
  discoveryLevel: 0.45,
  currentTopicSuppression: 0.25,
  temporaryTopicCooldownHours: 24,
  maxConsecutiveSameTopic: 2,
  maxConsecutiveSameChannel: 1,
};

export const DEFAULT_LEARNING: LearningConfig = {
  enabled: true,
  watchLearningEnabled: true,
  searchLearningEnabled: false, // Opt-in by default for privacy
  watchDurationThresholdSeconds: 45,
  watchCompletionRatioThreshold: 0.35,
  temporaryDecayHalfLifeDays: 7,
  longTermPromotionThresholdInteractions: 5,
  longTermPromotionMinSpanDays: 3,
};

export const DEFAULT_DISCOVERY: DiscoveryConfig = {
  youtubeApiKey: '',
  youtubeApiEnabled: false,
  dailyQuotaLimitUnits: 10000,
  dailyQuotaBudgetUnits: 1000,
  cacheTtlMinutes: 30,
  localSavedEnabled: true,
  topicDiscoveryEnabled: true,
};

export function createDefaultState(now: number = Date.now()): ExtensionState {
  return {
    schemaVersion: SCHEMA_VERSION,
    enabled: true,
    mode: 'youtube',
    debugMode: false,
    distribution: { ...DEFAULT_DISTRIBUTION },
    hybridSplit: { ...DEFAULT_HYBRID_SPLIT },
    weights: { ...DEFAULT_WEIGHTS },
    diversity: { ...DEFAULT_DIVERSITY },
    learning: { ...DEFAULT_LEARNING },
    discovery: { ...DEFAULT_DISCOVERY },
    interests: [],
    savedVideos: [],
    exposureHistory: [],
    feedbackHistory: [],
    currentContextTopic: null,
    lastUpdatedAt: now,
  };
}
