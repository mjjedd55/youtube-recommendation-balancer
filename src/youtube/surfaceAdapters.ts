import type { ScoreBreakdown, VideoCandidate } from '../core/types';

export type YouTubeSurface = 'home' | 'watch' | 'ignored';

export interface SurfaceCardEntry {
  element: HTMLElement;
  candidate: VideoCandidate;
}

export interface SurfaceExtractionResult {
  surface: YouTubeSurface;
  supported: boolean;
  container: HTMLElement | null;
  entries: SurfaceCardEntry[];
  skippedAdsCount: number;
}

const AD_TAG_NAMES = new Set([
  'YTD-AD-SLOT-RENDERER',
  'YTD-IN-FEED-AD-LAYOUT-RENDERER',
  'YTD-PROMOTED-SPARKLES-WEB-RENDERER',
  'YTD-DISPLAY-AD-RENDERER',
  'YTD-COMPACT-PROMOTED-VIDEO-RENDERER',
  'YTD-STATEMENT-BANNER-RENDERER',
  'YTD-BRAND-VIDEO-SHELF-RENDERER',
]);

const AD_SELECTORS = [
  'ytd-ad-slot-renderer',
  'ytd-in-feed-ad-layout-renderer',
  'ytd-promoted-sparkles-web-renderer',
  'ytd-badge-supported-renderer[is-ad]',
  '.ytd-ad-slot-renderer',
  '[data-is-ad="true"]',
  'ad-badge-view-model',
].join(', ');

/**
 * Determines which YouTube surface the URL represents.
 * Strictly ignores search results (/results), subscriptions, channel pages, etc.
 */
export function detectSurface(url: URL): YouTubeSurface {
  const path = url.pathname.replace(/\/+$/, '') || '/';
  if (path === '/') return 'home';
  if (path === '/watch') return 'watch';
  return 'ignored';
}

/**
 * Strictly identifies advertisements and protected/non-organic elements
 * so they are never modified, reordered, or hidden.
 */
export function isAdOrProtectedElement(el: Element): boolean {
  if (AD_TAG_NAMES.has(el.tagName.toUpperCase())) return true;
  if (el.hasAttribute('is-ad') || el.getAttribute('data-is-ad') === 'true') return true;
  if (el.querySelector(AD_SELECTORS)) return true;

  // Check for explicit "Sponsored" / "Ad" badge text inside badge elements
  const badges = el.querySelectorAll('ytd-badge-supported-renderer, .badge-shape-wiz__text, [class*="ad-badge"]');
  for (const badge of Array.from(badges)) {
    const txt = (badge.textContent ?? '').trim().toLowerCase();
    if (txt === 'ad' || txt === 'sponsored') return true;
  }

  return false;
}

export function extractVideoIdFromHref(href: string | null): string | null {
  if (!href) return null;
  try {
    const parsed = new URL(href, 'https://www.youtube.com');
    if (parsed.pathname === '/watch') {
      const v = parsed.searchParams.get('v');
      return v && v.length >= 6 ? v : null;
    }
    const shortsMatch = parsed.pathname.match(/^\/shorts\/([A-Za-z0-9_-]{6,})/);
    if (shortsMatch) return shortsMatch[1];
  } catch {
    return null;
  }
  return null;
}

export function parseDurationText(raw: string | null): number | undefined {
  if (!raw) return undefined;
  const cleaned = raw.trim();
  const parts = cleaned.split(':').map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return undefined;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return undefined;
}

function extractCardCandidate(
  card: HTMLElement,
  source: 'youtube_home' | 'youtube_watch',
  originalIndex: number
): VideoCandidate | null {
  const link =
    card.querySelector<HTMLAnchorElement>('a#video-title-link[href]') ??
    card.querySelector<HTMLAnchorElement>('a#thumbnail[href]') ??
    Array.from(card.querySelectorAll<HTMLAnchorElement>('a[href]')).find(
      (a) => extractVideoIdFromHref(a.getAttribute('href')) !== null
    ) ??
    null;

  const href = link?.getAttribute('href') ?? null;
  const videoId = extractVideoIdFromHref(href);
  if (!videoId) return null;

  const titleEl =
    card.querySelector<HTMLElement>('#video-title') ??
    card.querySelector<HTMLElement>('h3 a') ??
    card.querySelector<HTMLElement>('[aria-label]');
  const title = (titleEl?.textContent ?? titleEl?.getAttribute('title') ?? '').trim();
  if (!title) return null;

  const channelEl =
    card.querySelector<HTMLElement>('ytd-channel-name #text') ??
    card.querySelector<HTMLElement>('ytd-channel-name a') ??
    card.querySelector<HTMLElement>('#channel-name #text') ??
    card.querySelector<HTMLElement>('.ytd-channel-name');
  const channelName = (channelEl?.textContent ?? 'Unknown Channel').trim();

  const durationEl =
    card.querySelector<HTMLElement>('ytd-thumbnail-overlay-time-status-renderer #text') ??
    card.querySelector<HTMLElement>('.badge-shape-wiz__text');
  const durationSeconds = parseDurationText(durationEl?.textContent ?? null);

  const imgEl = card.querySelector<HTMLImageElement>('img');
  const thumbnailUrl = imgEl?.src || undefined;

  return {
    videoId,
    title,
    channelName,
    url: `https://www.youtube.com/watch?v=${videoId}`,
    thumbnailUrl,
    durationSeconds,
    format: href?.includes('/shorts/') ? 'short' : 'standard',
    source,
    originalIndex,
  };
}

/**
 * Feature-detected extraction for YouTube Home recommendations.
 */
export function extractHomeCandidates(doc: Document): SurfaceExtractionResult {
  const container =
    doc.querySelector<HTMLElement>('ytd-browse[page-subtype="home"] ytd-rich-grid-renderer #contents') ??
    doc.querySelector<HTMLElement>('ytd-rich-grid-renderer #contents');

  if (!container) {
    return { surface: 'home', supported: false, container: null, entries: [], skippedAdsCount: 0 };
  }

  const rawCards = Array.from(container.querySelectorAll<HTMLElement>('ytd-rich-item-renderer'));
  const entries: SurfaceCardEntry[] = [];
  let skippedAdsCount = 0;

  rawCards.forEach((card, idx) => {
    if (isAdOrProtectedElement(card)) {
      skippedAdsCount++;
      return;
    }
    const candidate = extractCardCandidate(card, 'youtube_home', idx);
    if (candidate) {
      entries.push({ element: card, candidate });
    }
  });

  return {
    surface: 'home',
    supported: true,
    container,
    entries,
    skippedAdsCount,
  };
}

/**
 * Feature-detected extraction for YouTube Watch sidebar related recommendations.
 */
export function extractWatchSidebarCandidates(doc: Document): SurfaceExtractionResult {
  const container =
    doc.querySelector<HTMLElement>('#secondary ytd-watch-next-secondary-results-renderer #items') ??
    doc.querySelector<HTMLElement>('ytd-watch-next-secondary-results-renderer #items');

  if (!container) {
    return { surface: 'watch', supported: false, container: null, entries: [], skippedAdsCount: 0 };
  }

  const rawCards = Array.from(
    container.querySelectorAll<HTMLElement>('ytd-compact-video-renderer, yt-lockup-view-model')
  );
  const entries: SurfaceCardEntry[] = [];
  let skippedAdsCount = 0;

  rawCards.forEach((card, idx) => {
    if (isAdOrProtectedElement(card)) {
      skippedAdsCount++;
      return;
    }
    const candidate = extractCardCandidate(card, 'youtube_watch', idx);
    if (candidate) {
      entries.push({ element: card, candidate });
    }
  });

  return {
    surface: 'watch',
    supported: true,
    container,
    entries,
    skippedAdsCount,
  };
}

const BADGE_ATTR = 'data-yt-balancer-badge';
const ORDER_ATTR = 'data-yt-balancer-managed';

/**
 * Non-destructively applies visual ordering via CSS `order` on organic cards only.
 * Never touches ads or YouTube's internal DOM hierarchy.
 */
export function applyCardOrdering(
  entries: SurfaceCardEntry[],
  orderedVideoIds: string[],
  breakdowns?: Map<string, ScoreBreakdown>,
  debugMode = false
): void {
  const rankMap = new Map<string, number>();
  orderedVideoIds.forEach((id, index) => rankMap.set(id, index + 1));

  for (const entry of entries) {
    const rank = rankMap.get(entry.candidate.videoId);
    if (rank !== undefined) {
      entry.element.style.order = String(rank);
      entry.element.setAttribute(ORDER_ATTR, 'true');
    }

    const existingBadge = entry.element.querySelector(`[${BADGE_ATTR}]`);
    if (!debugMode) {
      existingBadge?.remove();
      continue;
    }

    const bd = breakdowns?.get(entry.candidate.videoId);
    if (!bd) continue;

    const badge = existingBadge ?? entry.element.ownerDocument.createElement('div');
    badge.setAttribute(BADGE_ATTR, 'true');
    badge.setAttribute(
      'style',
      [
        'font-family: ui-monospace, SFMono-Regular, Menlo, monospace',
        'font-size: 11px',
        'line-height: 1.35',
        'background: #111111',
        'color: #F5F5F4',
        'border: 1px solid #333333',
        'border-left: 3px solid #D9381E',
        'padding: 4px 6px',
        'margin: 4px 0',
        'border-radius: 0',
      ].join(';')
    );
    badge.textContent = `#${rank ?? '-'} | ${bd.bucket.toUpperCase()} | score ${bd.finalScore.toFixed(2)} | LT:${bd.longTermScore.toFixed(2)} TMP:${bd.temporaryScore.toFixed(2)} DIV:${bd.diversityBonus.toFixed(2)} REP:-${bd.repetitionPenalty.toFixed(2)}`;
    if (!existingBadge) {
      entry.element.prepend(badge);
    }
  }
}

export function clearCardOrdering(doc: Document): void {
  const managed = doc.querySelectorAll<HTMLElement>(`[${ORDER_ATTR}]`);
  for (const el of Array.from(managed)) {
    el.style.order = '';
    el.removeAttribute(ORDER_ATTR);
  }
  const badges = doc.querySelectorAll(`[${BADGE_ATTR}]`);
  for (const b of Array.from(badges)) {
    b.remove();
  }
}
