import type { Video } from "./shared.ts";
import { day } from "./shared.ts";
export const containers =
  "ytd-rich-item-renderer,ytd-compact-video-renderer,ytd-grid-video-renderer,ytd-video-renderer,yt-lockup-view-model";
const AD_TAGS = new Set([
  "YTD-AD-SLOT-RENDERER",
  "YTD-IN-FEED-AD-LAYOUT-RENDERER",
  "YTD-PROMOTED-SPARKLES-WEB-RENDERER",
  "YTD-DISPLAY-AD-RENDERER",
  "YTD-COMPACT-PROMOTED-VIDEO-RENDERER",
  "YTD-PROMOTED-VIDEO-RENDERER",
  "YTD-STATEMENT-BANNER-RENDERER",
  "YTD-BRAND-VIDEO-SHELF-RENDERER",
]);
const AD_SELECTOR =
  'ytd-ad-slot-renderer,ytd-in-feed-ad-layout-renderer,ytd-promoted-sparkles-web-renderer,ytd-promoted-video-renderer,ytd-badge-supported-renderer[is-ad],[data-is-ad="true"],ad-badge-view-model';
export function isAdOrProtected(el: Element): boolean {
  if (
    AD_TAGS.has(el.tagName.toUpperCase()) ||
    el.hasAttribute("is-ad") ||
    el.getAttribute("data-is-ad") === "true" ||
    el.closest("[hidden]," + AD_SELECTOR) ||
    el.querySelector(AD_SELECTOR)
  )
    return true;
  const badges = el.querySelectorAll(
    'ytd-badge-supported-renderer,.badge-shape-wiz__text,[class*="ad-badge"]',
  );
  for (const b of badges) {
    const t = (b.textContent || "").trim().toLowerCase();
    if (
      t === "ad" ||
      t === "sponsored" ||
      t === "إعلان" ||
      t === "اعلان" ||
      t === "مموّل" ||
      t === "ممول"
    )
      return true;
  }
  return false;
}
const digits = (s: string) =>
  s
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632))
    .replace(/\u066b/g, ".");
export function published(meta: string) {
  const s = digits(meta);
  const m = s.match(
    /(?:(\d+|a|an)\s*)?(hours?|days?|weeks?|months?|years?|minutes?|ساعتين|ساعات|ساعة|ساعه|يومين|أيام|ايام|يوم|أسبوعين|اسبوعين|أسابيع|اسابيع|أسبوع|اسبوع|شهرين|أشهر|اشهر|شهور|شهر|سنتين|سنوات|سنة|سنه|عامين|أعوام|اعوام|عام|دقيقتين|دقائق|دقيقة|دقيقه)/i,
  );
  if (!m) return;
  const u = m[2];
  // Require a leading number/article for English units, while Arabic allows bare singular/dual
  if (/^[a-z]/i.test(u) && !m[1]) return;
  const dual = /(ساعتين|يومين|أسبوعين|اسبوعين|شهرين|سنتين|عامين|دقيقتين)/.test(
    u,
  );
  const n = m[1] ? Number(m[1]) || 1 : dual ? 2 : 1;
  return (
    Date.now() -
    n *
      day *
      (/year|سن|عام|اعوام|أعوام/i.test(u)
        ? 365
        : /month|شه/i.test(u)
          ? 30
          : /week|سبوع|سابيع/i.test(u)
            ? 7
            : /hour|ساع/i.test(u)
              ? 1 / 24
              : /minute|دقيق|دقائق/i.test(u)
                ? 1 / 1440
                : 1)
  );
}
export function extract(root: ParentNode, source: string) {
  const videos = new Map<string, Video>();
  for (const node of root.querySelectorAll(containers)) {
    if (
      node.tagName === "YT-LOCKUP-VIEW-MODEL" &&
      node.closest("ytd-rich-item-renderer")
    )
      continue;
    if (isAdOrProtected(node)) continue;
    const link =
      node.querySelector<HTMLAnchorElement>(
        'a#video-title,a#video-title-link,a.yt-lockup-metadata-view-model__title,a[href*="watch?v="][title]',
      ) || node.querySelector<HTMLAnchorElement>('a[href*="/watch?"]');
    if (!link) continue;
    let id;
    try {
      const url = new URL(link.href);
      if (url.hostname !== "www.youtube.com" || url.pathname !== "/watch")
        continue;
      id = url.searchParams.get("v");
    } catch {
      continue;
    }
    if (!id || !/^[-\w]{11}$/.test(id) || videos.has(id)) continue;
    const text = (q: string) =>
      node.querySelector(q)?.textContent?.trim() || "";
    const title =
      link.title ||
      text(
        "#video-title,#video-title-link,.yt-lockup-metadata-view-model__title,h3",
      ) ||
      link.textContent?.trim();
    if (!title) continue;
    const channelSelectors = [
      "ytd-channel-name #text",
      "ytd-channel-name a",
      "#channel-name #text",
      "#channel-name a",
      ".yt-content-metadata-view-model__metadata-row:first-child",
      'a[href^="/@"]',
      'a[href^="/channel/"]',
      "#channel-name",
    ];
    let channel = "";
    for (const q of channelSelectors) {
      const val = text(q);
      if (val) {
        channel = val;
        break;
      }
    }
    const duration = text(
      "ytd-thumbnail-overlay-time-status-renderer,.yt-badge-shape__text,.yt-thumbnail-overlay-badge-view-model__badge",
    );
    const meta = [
      ...node.querySelectorAll(
        "#metadata-line span,.yt-content-metadata-view-model__metadata-row:last-child,.inline-metadata-item",
      ),
    ]
      .map((x) => x.textContent)
      .join(" · ")
      .slice(0, 160);
    const viewNorm = digits(meta)
      .replace(/(\d),(\d{1,2})\s*(?=(?:K|M|B|ألف|الف|آلاف|الاف|مليون|ملايين|مليار))/gi, "$1.$2 ")
      .replaceAll(",", "");
    const view = viewNorm.match(
      /([\d.]+)\s*(K|M|B|ألف|الف|آلاف|الاف|مليون|ملايين|مليار)?\s*(?:views?|مشاهد)/i,
    );
    const views = view
      ? Number(view[1]) *
        (/M|مليون|ملايين/i.test(view[2] || "")
          ? 1e6
          : /B|مليار/i.test(view[2] || "")
            ? 1e9
            : view[2]
              ? 1000
              : 1)
      : undefined;
    const progress =
      (
        node.querySelector(
          "#progress,.yt-thumbnail-overlay-progress-bar-view-model__progress-bar",
        ) as HTMLElement
      )?.style.width || "";
    videos.set(id, {
      id,
      channel,
      title,
      source,
      duration,
      desc: text("#description-text,.metadata-snippet-text").slice(0, 450),
      meta,
      date: published(meta),
      views,
      watched: progress.endsWith("%") && parseFloat(progress) >= 95,
    });
    if (videos.size === 250) break;
  }
  return [...videos.values()];
}
const SIDEBAR_ORDER_ATTR = "data-nawwe-sidebar-order";
const SIDEBAR_BADGE_ATTR = "data-nawwe-debug-badge";
export function applySidebarOrdering(
  root: ParentNode,
  ranked: Array<{ id: string; topic: string; band: number; score?: number; similarity?: number }>,
  debug: boolean,
) {
  const rankMap = new Map(ranked.map((item, idx) => [item.id, { item, rank: idx + 1 }]));
  const items = root.querySelectorAll<HTMLElement>(
    "ytd-compact-video-renderer, yt-lockup-view-model",
  );
  const parent = items[0]?.parentElement;
  if (parent && getComputedStyle(parent).display === "block") {
    parent.style.display = "flex";
    parent.style.flexDirection = "column";
    parent.setAttribute(SIDEBAR_ORDER_ATTR, "container");
  }
  for (const el of items) {
    if (isAdOrProtected(el)) continue;
    const link = el.querySelector<HTMLAnchorElement>('a[href*="/watch?"]');
    if (!link) continue;
    let id: string | null = null;
    try {
      const u = new URL(link.href);
      if (u.hostname === "www.youtube.com" && u.pathname === "/watch")
        id = u.searchParams.get("v");
    } catch {}
    if (!id) continue;
    const hit = rankMap.get(id);
    if (hit) {
      el.style.order = String(hit.rank);
      el.setAttribute(SIDEBAR_ORDER_ATTR, "item");
    }
    const existing = el.querySelector(`[${SIDEBAR_BADGE_ATTR}]`);
    if (!debug || !hit) {
      existing?.remove();
      continue;
    }
    const badge = existing || document.createElement("div");
    badge.setAttribute(SIDEBAR_BADGE_ATTR, "true");
    badge.setAttribute(
      "style",
      "font:600 11px/1.35 ui-monospace,Consolas,monospace;background:#16161b;color:#f6f5ff;border-inline-start:3px solid #7c60ff;padding:3px 6px;margin:0 0 4px;border-radius:4px;",
    );
    const sc = hit.item.score != null ? hit.item.score.toFixed(2) : "—";
    const sim = hit.item.similarity != null ? Math.round(hit.item.similarity * 100) + "%" : "—";
    badge.textContent = `#${hit.rank} · ${hit.item.topic} · score ${sc} · sim ${sim}`;
    if (!existing) el.prepend(badge);
  }
}
export function clearSidebarOrdering(doc: Document = document) {
  for (const el of doc.querySelectorAll<HTMLElement>(`[${SIDEBAR_ORDER_ATTR}]`)) {
    if (el.getAttribute(SIDEBAR_ORDER_ATTR) === "container") {
      el.style.display = "";
      el.style.flexDirection = "";
    } else {
      el.style.order = "";
    }
    el.removeAttribute(SIDEBAR_ORDER_ATTR);
  }
  for (const b of doc.querySelectorAll(`[${SIDEBAR_BADGE_ATTR}]`)) b.remove();
}
