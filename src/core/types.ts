export type BalancerMode = 'youtube' | 'custom' | 'hybrid';

export type InterestType = 'long-term' | 'temporary';

export type DistributionBucket = 'currentTopic' | 'longTerm' | 'related' | 'discovery';

export type CandidateSource =
  | 'youtube_home'
  | 'youtube_watch'
  | 'youtube_api'
  | 'local_saved'
  | 'topic_seed';

export type VideoFormat = 'standard' | 'short' | 'live' | 'playlist';

export interface InterestTopic {
  id: string;
  name: string;
  type: InterestType;
  /** Normalized importance in [0, 1]. */
  importance: number;
  /** Lowercase terms/aliases used for matching titles & tags. */
  keywords: string[];
  createdAt: number;
  updatedAt: number;
  lastInteractedAt: number;
  interactionCount: number;
  totalWatchSeconds: number;
  /** Optional epoch ms until which this topic is temporarily cooled down/suppressed. */
  suppressedUntil?: number;
  /** Optional override for temporary decay half-life in days. */
  decayHalfLifeDays?: number;
}

export interface DistributionConfig {
  currentTopic: number;
  longTerm: number;
  related: number;
  discovery: number;
}

export interface HybridSourceSplit {
  youtubePercent: number;
  customPercent: number;
}

export interface ScoringWeights {
  longTermInterest: number;
  temporaryInterest: number;
  topicRelevance: number;
  discoveryBonus: number;
  diversityBonus: number;
  userFeedback: number;
  sourcePreference: number;
  repetitionPenalty: number;
  recentExposurePenalty: number;
}

export interface DiversityConfig {
  /** 0..1 sensitivity for penalizing repeated topics in the same feed. */
  topicRepetitionSensitivity: number;
  /** 0..1 sensitivity for penalizing repeated channels in the same feed. */
  channelRepetitionSensitivity: number;
  /** 0..1 boost for introducing novel/under-represented topics. */
  discoveryLevel: number;
  /** 0..1 suppression applied to the currently dominant/active topic. */
  currentTopicSuppression: number;
  /** Default cooldown duration in hours when user suppresses a topic. */
  temporaryTopicCooldownHours: number;
  maxConsecutiveSameTopic: number;
  maxConsecutiveSameChannel: number;
}

export interface LearningConfig {
  enabled: boolean;
  watchLearningEnabled: boolean;
  searchLearningEnabled: boolean;
  watchDurationThresholdSeconds: number;
  watchCompletionRatioThreshold: number;
  temporaryDecayHalfLifeDays: number;
  longTermPromotionThresholdInteractions: number;
  longTermPromotionMinSpanDays: number;
}

export interface DiscoveryConfig {
  youtubeApiKey: string;
  youtubeApiEnabled: boolean;
  dailyQuotaLimitUnits: number;
  dailyQuotaBudgetUnits: number;
  cacheTtlMinutes: number;
  localSavedEnabled: boolean;
  topicDiscoveryEnabled: boolean;
}

export interface VideoCandidate {
  videoId: string;
  title: string;
  channelName: string;
  channelId?: string;
  url: string;
  thumbnailUrl?: string;
  durationSeconds?: number;
  format?: VideoFormat;
  source: CandidateSource;
  inferredTopics?: string[];
  publishedAt?: string;
  savedAt?: number;
  originalIndex?: number;
}

export interface ScoreBreakdown {
  longTermScore: number;
  temporaryScore: number;
  relevanceScore: number;
  discoveryBonus: number;
  diversityBonus: number;
  userFeedbackScore: number;
  sourcePreferenceScore: number;
  repetitionPenalty: number;
  recentExposurePenalty: number;
  finalScore: number;
  matchedTopics: string[];
  bucket: DistributionBucket;
  reasons: string[];
}

export interface ScoredCandidate {
  candidate: VideoCandidate;
  breakdown: ScoreBreakdown;
}

export interface FallbackShift {
  fromBucket: DistributionBucket;
  toBucket: DistributionBucket;
  reallocatedSlots: number;
  reason: string;
}

export interface DistributionPlanResult {
  ordered: ScoredCandidate[];
  targetCounts: Record<DistributionBucket, number>;
  actualCounts: Record<DistributionBucket, number>;
  fallbackShifts: FallbackShift[];
}

export interface ExposureRecord {
  videoId: string;
  channelName: string;
  topics: string[];
  exposedAt: number;
  count: number;
}

export interface FeedbackRecord {
  videoId: string;
  topics: string[];
  channelName: string;
  sentiment: 'positive' | 'negative';
  timestamp: number;
}

export interface QuotaUsageState {
  dateKey: string; // YYYY-MM-DD UTC
  unitsUsed: number;
  requestsMade: number;
  lastError?: string;
}

export interface ExtensionState {
  schemaVersion: number;
  enabled: boolean;
  mode: BalancerMode;
  debugMode: boolean;
  distribution: DistributionConfig;
  hybridSplit: HybridSourceSplit;
  weights: ScoringWeights;
  diversity: DiversityConfig;
  learning: LearningConfig;
  discovery: DiscoveryConfig;
  interests: InterestTopic[];
  savedVideos: VideoCandidate[];
  exposureHistory: ExposureRecord[];
  feedbackHistory: FeedbackRecord[];
  currentContextTopic: string | null;
  lastUpdatedAt: number;
}

export interface LearningEvent {
  type:
    | 'video_opened'
    | 'watch_progress'
    | 'search_query'
    | 'explicit_positive'
    | 'explicit_negative'
    | 'exposure';
  timestamp: number;
  videoId?: string;
  title?: string;
  channelName?: string;
  topics?: string[];
  watchSeconds?: number;
  videoDurationSeconds?: number;
  searchQuery?: string;
}

export interface DiscoveryProviderStatus {
  providerId: string;
  name: string;
  available: boolean;
  reason?: string;
  itemCount: number;
}

export interface DiscoveryResult {
  candidates: VideoCandidate[];
  statuses: DiscoveryProviderStatus[];
  errors: string[];
  fromCache: boolean;
}
