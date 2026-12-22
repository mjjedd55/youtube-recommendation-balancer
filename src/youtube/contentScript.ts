import type { ExtensionMessage, ExtensionResponse } from '../core/messages';
import type {
  DiscoveryResult,
  ExtensionState,
  ScoreBreakdown,
} from '../core/types';
import { rankHybridRecommendations } from '../engine/hybridBlender';
import { rankRecommendations } from '../engine/recommendationEngine';
import { removeBalancedPanel, renderBalancedPanel } from './balancedPanel';
import {
  applyCardOrdering,
  clearCardOrdering,
  detectSurface,
  extractHomeCandidates,
  extractWatchSidebarCandidates,
} from './surfaceAdapters';

declare global {
  interface Window {
    __YT_REC_BALANCER_INIT__?: boolean;
  }
}

async function sendMessage(msg: ExtensionMessage): Promise<ExtensionResponse> {
  return chrome.runtime.sendMessage(msg);
}

class YouTubeBalancerController {
  private state: ExtensionState | null = null;
  private observer: MutationObserver | null = null;
  private debounceTimer: number | null = null;
  private watchTimer: number | null = null;
  private activeVideoId: string | null = null;
  private activeWatchSeconds = 0;
  private lastReportedWatchVideoId: string | null = null;
  private lastSearchQuery: string | null = null;

  async init(): Promise<void> {
    await this.reloadState();
    this.bindEvents();
    this.handleRouteChange();
  }

  private async reloadState(): Promise<void> {
    const res = await sendMessage({ type: 'GET_STATE' });
    if (res.ok && res.state) {
      this.state = res.state;
    }
  }

  private bindEvents(): void {
    window.addEventListener('yt-navigate-start', () => this.cleanupSurface());
    window.addEventListener('yt-navigate-finish', () => this.handleRouteChange());
    window.addEventListener('popstate', () => this.handleRouteChange());

    chrome.storage.onChanged.addListener((_changes, area) => {
      if (area === 'local') {
        void this.reloadState().then(() => this.scheduleRebalance(150));
      }
    });
  }

  private cleanupSurface(): void {
    if (this.observer) {
      this.observer.disconnect();
      this.observer = null;
    }
    if (this.debounceTimer !== null) {
      window.clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    this.flushWatchProgress();
    if (this.watchTimer !== null) {
      window.clearInterval(this.watchTimer);
      this.watchTimer = null;
    }
    clearCardOrdering(document);
    removeBalancedPanel(document);
  }

  private handleRouteChange(): void {
    this.cleanupSurface();
    if (!this.state || !this.state.enabled) return;

    const url = new URL(window.location.href);

    // Optional privacy-gated search query learning (never modifies search DOM!)
    if (
      url.pathname === '/results' &&
      this.state.learning.enabled &&
      this.state.learning.searchLearningEnabled
    ) {
      const q = url.searchParams.get('search_query')?.trim();
      if (q && q !== this.lastSearchQuery) {
        this.lastSearchQuery = q;
        void sendMessage({
          type: 'RECORD_LEARNING_EVENT',
          event: { type: 'search_query', searchQuery: q, timestamp: Date.now() },
        });
      }
      return;
    }

    const surface = detectSurface(url);
    if (surface === 'ignored') return;

    if (surface === 'watch') {
      this.startWatchObserver(url);
    }

    this.scheduleRebalance(500);
    this.attachSurfaceObserver();
  }

  private startWatchObserver(url: URL): void {
    const videoId = url.searchParams.get('v');
    if (!videoId) return;

    this.activeVideoId = videoId;
    this.activeWatchSeconds = 0;
    this.lastReportedWatchVideoId = null;

    const title = document.title.replace(/\s*-\s*YouTube\s*$/i, '').trim();
    void sendMessage({
      type: 'RECORD_LEARNING_EVENT',
      event: {
        type: 'video_opened',
        videoId,
        title,
        timestamp: Date.now(),
      },
    });

    // Read-only watch duration tracker (never interacts with or controls the player)
    this.watchTimer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      const video = document.querySelector<HTMLVideoElement>('video');
      if (!video || video.paused || video.ended) return;
      this.activeWatchSeconds += 2;

      if (
        this.state &&
        this.activeVideoId &&
        this.lastReportedWatchVideoId !== this.activeVideoId &&
        this.activeWatchSeconds >= this.state.learning.watchDurationThresholdSeconds
      ) {
        this.flushWatchProgress();
      }
    }, 2000);
  }

  private flushWatchProgress(): void {
    if (!this.activeVideoId || this.activeWatchSeconds <= 0) return;
    if (this.lastReportedWatchVideoId === this.activeVideoId) return;

    const video = document.querySelector<HTMLVideoElement>('video');
    const duration = video && Number.isFinite(video.duration) ? video.duration : undefined;
    const title = document.title.replace(/\s*-\s*YouTube\s*$/i, '').trim();

    this.lastReportedWatchVideoId = this.activeVideoId;
    void sendMessage({
      type: 'RECORD_LEARNING_EVENT',
      event: {
        type: 'watch_progress',
        videoId: this.activeVideoId,
        title,
        watchSeconds: this.activeWatchSeconds,
        videoDurationSeconds: duration,
        timestamp: Date.now(),
      },
    });
  }

  private attachSurfaceObserver(): void {
    const target =
      document.querySelector('ytd-rich-grid-renderer #contents') ??
      document.querySelector('#secondary ytd-watch-next-secondary-results-renderer #items') ??
      document.body;

    if (!target) return;
    this.observer = new MutationObserver(() => {
      this.scheduleRebalance(450);
    });
    this.observer.observe(target, { childList: true, subtree: false });
  }

  private scheduleRebalance(delayMs: number): void {
    if (this.debounceTimer !== null) {
      window.clearTimeout(this.debounceTimer);
    }
    this.debounceTimer = window.setTimeout(() => {
      this.debounceTimer = null;
      void this.rebalance(false);
    }, delayMs);
  }

  private async rebalance(forceDiscoveryRefresh: boolean): Promise<void> {
    if (!this.state || !this.state.enabled) {
      clearCardOrdering(document);
      removeBalancedPanel(document);
      return;
    }

    const surface = detectSurface(new URL(window.location.href));
    if (surface === 'ignored') return;

    const extraction =
      surface === 'home'
        ? extractHomeCandidates(document)
        : extractWatchSidebarCandidates(document);

    const ytCandidates = extraction.entries.map((e) => e.candidate);

    if (this.state.mode === 'youtube') {
      removeBalancedPanel(document);
      if (!extraction.supported || ytCandidates.length === 0) return;

      const plan = rankRecommendations(ytCandidates, this.state);
      const breakdownMap = new Map<string, ScoreBreakdown>();
      const orderedIds = plan.ordered.map((s) => {
        breakdownMap.set(s.candidate.videoId, s.breakdown);
        return s.candidate.videoId;
      });
      applyCardOrdering(extraction.entries, orderedIds, breakdownMap, this.state.debugMode);
      return;
    }

    // Mode B (Custom) or Mode C (Hybrid)
    clearCardOrdering(document);
    let discovery: DiscoveryResult | undefined;
    const discRes = await sendMessage({
      type: 'FETCH_DISCOVERY',
      forceRefresh: forceDiscoveryRefresh,
    });
    if (discRes.ok && discRes.discovery) {
      discovery = discRes.discovery;
    }
    const customCandidates = discovery?.candidates ?? [];

    const panelCallbacks = {
      onFeedback: (
        item: { candidate: { videoId: string; title: string; channelName: string }; breakdown: { matchedTopics: string[] } },
        sentiment: 'positive' | 'negative'
      ) => {
        void sendMessage({
          type: 'RECORD_LEARNING_EVENT',
          event: {
            type: sentiment === 'positive' ? 'explicit_positive' : 'explicit_negative',
            videoId: item.candidate.videoId,
            title: item.candidate.title,
            channelName: item.candidate.channelName,
            topics: item.breakdown.matchedTopics,
            timestamp: Date.now(),
          },
        }).then(() => this.reloadState().then(() => this.rebalance(false)));
      },
      onSaveVideo: (item: { candidate: Parameters<typeof sendMessage>[0] extends never ? never : any }) => {
        void sendMessage({ type: 'SAVE_VIDEO', video: item.candidate });
      },
      onRefresh: () => void this.rebalance(true),
      onOpenOptions: () => {
        window.open(chrome.runtime.getURL('options.html'), '_blank', 'noopener');
      },
    };

    if (this.state.mode === 'custom') {
      const plan = rankRecommendations(customCandidates, this.state, { maxItems: 12 });
      renderBalancedPanel(
        document,
        { state: this.state, plan, discovery, surfaceSupported: extraction.supported },
        panelCallbacks
      );
      return;
    }

    // Mode C — Hybrid
    const hybrid = rankHybridRecommendations(ytCandidates, customCandidates, this.state, {
      maxItems: 14,
    });
    renderBalancedPanel(
      document,
      {
        state: this.state,
        plan: hybrid.plan,
        discovery,
        hybridReport: hybrid.hybridReport,
        surfaceSupported: extraction.supported,
      },
      panelCallbacks
    );
  }
}

if (!window.__YT_REC_BALANCER_INIT__) {
  window.__YT_REC_BALANCER_INIT__ = true;
  const controller = new YouTubeBalancerController();
  void controller.init();
}
