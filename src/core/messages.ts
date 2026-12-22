import type {
  DiscoveryResult,
  ExtensionState,
  LearningEvent,
  QuotaUsageState,
  VideoCandidate,
} from './types';

export type ExtensionMessage =
  | { type: 'GET_STATE' }
  | { type: 'UPDATE_STATE'; patch: Partial<ExtensionState> }
  | { type: 'RECORD_LEARNING_EVENT'; event: LearningEvent }
  | { type: 'FETCH_DISCOVERY'; forceRefresh?: boolean; maxResults?: number }
  | { type: 'GET_QUOTA_STATUS' }
  | { type: 'SAVE_VIDEO'; video: VideoCandidate }
  | { type: 'REMOVE_SAVED_VIDEO'; videoId: string }
  | { type: 'RESET_PROFILE' }
  | { type: 'CLEAR_TEMPORARY_INTERESTS' }
  | { type: 'PING_CONTENT' };

export type ExtensionResponse =
  | { ok: true; state?: ExtensionState; discovery?: DiscoveryResult; quota?: QuotaUsageState }
  | { ok: false; error: string };
