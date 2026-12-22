import type {
  DistributionPlanResult,
  ExtensionState,
  VideoCandidate,
} from '../core/types';
import { deduplicateCandidates, rankRecommendations } from './recommendationEngine';

export interface HybridBlendReport {
  youtubeTargetCount: number;
  customTargetCount: number;
  youtubeActualCount: number;
  customActualCount: number;
  fallbackNotice: string | null;
}

export interface HybridRankResult {
  plan: DistributionPlanResult;
  hybridReport: HybridBlendReport;
}

function isCustomSource(candidate: VideoCandidate): boolean {
  return (
    candidate.source === 'youtube_api' ||
    candidate.source === 'local_saved' ||
    candidate.source === 'topic_seed'
  );
}

/**
 * Combines Mode A (YouTube surface) and Mode B (Custom discovery) candidates
 * according to the user's configured Hybrid percentage split, preserving the
 * shared interest profile and transparently reporting source fallbacks.
 */
export function rankHybridRecommendations(
  youtubeCandidates: VideoCandidate[],
  customCandidates: VideoCandidate[],
  state: ExtensionState,
  options: { now?: number; maxItems?: number; currentContextTopic?: string | null } = {}
): HybridRankResult {
  const dedupYoutube = deduplicateCandidates(youtubeCandidates);
  const ytIds = new Set(dedupYoutube.map((c) => c.videoId));
  // Avoid duplicating videos already present in the YouTube pool
  const dedupCustom = deduplicateCandidates(customCandidates).filter(
    (c) => !ytIds.has(c.videoId)
  );

  const totalAvailable = dedupYoutube.length + dedupCustom.length;
  const maxItems =
    options.maxItems !== undefined
      ? Math.min(options.maxItems, totalAvailable)
      : totalAvailable;

  if (maxItems === 0) {
    return {
      plan: rankRecommendations([], state, options),
      hybridReport: {
        youtubeTargetCount: 0,
        customTargetCount: 0,
        youtubeActualCount: 0,
        customActualCount: 0,
        fallbackNotice: 'No candidates available from either YouTube or Custom discovery.',
      },
    };
  }

  const ytTarget = Math.round((state.hybridSplit.youtubePercent / 100) * maxItems);
  const customTarget = maxItems - ytTarget;

  // Score each source pool independently first so we select the strongest candidates per source
  const rankedYoutube = rankRecommendations(dedupYoutube, state, {
    now: options.now,
    currentContextTopic: options.currentContextTopic,
  }).ordered.map((s) => s.candidate);

  const rankedCustom = rankRecommendations(dedupCustom, state, {
    now: options.now,
    currentContextTopic: options.currentContextTopic,
  }).ordered.map((s) => s.candidate);

  let ytTake = Math.min(ytTarget, rankedYoutube.length);
  let customTake = Math.min(customTarget, rankedCustom.length);
  let fallbackNotice: string | null = null;

  const ytShortfall = ytTarget - ytTake;
  const customShortfall = customTarget - customTake;

  if (customShortfall > 0 && rankedYoutube.length > ytTake) {
    const fill = Math.min(customShortfall, rankedYoutube.length - ytTake);
    ytTake += fill;
    fallbackNotice = `Custom discovery provided ${rankedCustom.length}/${customTarget} candidates; filled ${fill} slot(s) from YouTube recommendations.`;
  } else if (ytShortfall > 0 && rankedCustom.length > customTake) {
    const fill = Math.min(ytShortfall, rankedCustom.length - customTake);
    customTake += fill;
    fallbackNotice = `YouTube surface provided ${rankedYoutube.length}/${ytTarget} candidates; filled ${fill} slot(s) from Custom discovery.`;
  }

  const blendedPool = [
    ...rankedYoutube.slice(0, ytTake),
    ...rankedCustom.slice(0, customTake),
  ];

  // Run final unified ranking & distribution allocation over the blended pool
  const plan = rankRecommendations(blendedPool, state, {
    now: options.now,
    maxItems,
    currentContextTopic: options.currentContextTopic,
  });

  const youtubeActualCount = plan.ordered.filter((s) => !isCustomSource(s.candidate)).length;
  const customActualCount = plan.ordered.length - youtubeActualCount;

  return {
    plan,
    hybridReport: {
      youtubeTargetCount: ytTarget,
      customTargetCount: customTarget,
      youtubeActualCount,
      customActualCount,
      fallbackNotice,
    },
  };
}
