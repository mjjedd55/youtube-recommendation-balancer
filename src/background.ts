import { clean, type Quota } from "./shared.ts";
import { runWorkerJob } from "./bridge.ts";
let queue = Promise.resolve();
const API_COST = 100;
const API_CACHE_TTL = 30 * 60_000;
const memCache = new Map<string, { at: number; body: string }>();
const utcDay = () => new Date().toISOString().slice(0, 10);
async function getQuota(): Promise<Quota> {
  const date = utcDay();
  const stored = (await chrome.storage.local.get("quota")).quota as
    | Quota
    | undefined;
  if (stored && stored.date === date) return stored;
  return { date, used: 0, requests: 0 };
}
async function readCache(key: string): Promise<string | undefined> {
  try {
    if (chrome.storage?.session) {
      const res = await chrome.storage.session.get("apiCache");
      const entry = res.apiCache?.[key];
      if (entry && Date.now() - entry.at < API_CACHE_TTL) return entry.body;
    }
  } catch {}
  const hit = memCache.get(key);
  if (hit && Date.now() - hit.at < API_CACHE_TTL) return hit.body;
}
async function writeCache(key: string, body: string) {
  memCache.set(key, { at: Date.now(), body });
  try {
    if (chrome.storage?.session) {
      const res = await chrome.storage.session.get("apiCache");
      const map = { ...(res.apiCache || {}), [key]: { at: Date.now(), body } };
      await chrome.storage.session.set({ apiCache: map });
    }
  } catch {}
}
async function relay(msg: any, tab: boolean) {
  if (msg.type === "settings")
    return clean((await chrome.storage.local.get("cfg")).cfg);
  if (msg.type === "quota") return getQuota();
  if (msg.type === "open") {
    await chrome.runtime.openOptionsPage();
    return {};
  }
  if (msg.type === "configure") {
    const cfg = clean({
      ...clean((await chrome.storage.local.get("cfg")).cfg),
      ...msg.patch,
    });
    await chrome.storage.local.set({ cfg });
    return cfg;
  }
  const cfg = clean((await chrome.storage.local.get("cfg")).cfg);
  if (tab && !cfg.enabled) return { disabled: true };
  if (tab && ["clear", "reset", "source"].includes(msg.type))
    throw Error("Forbidden");
  if (msg.type === "refresh") {
    const [current] = await chrome.tabs.query({
      active: true,
      currentWindow: true,
    });
    if (!current?.id) return { ok: false };
    try {
      return await chrome.tabs.sendMessage(current.id, { type: "refresh" });
    } catch {
      return { ok: false };
    }
  }
  if (msg.type === "clear") {
    await chrome.storage.local.clear();
    memCache.clear();
    await chrome.storage.local.set({ cfg: clean({ enabled: false }) });
  }
  const hasOffscreen = Boolean(chrome.offscreen?.createDocument);
  if (hasOffscreen && !(await chrome.offscreen.hasDocument())) {
    await chrome.offscreen.createDocument({
      url: "offscreen.html",
      reasons: ["WORKERS", "DOM_PARSER"],
      justification:
        "Rank locally in a worker and parse user-requested public channel feeds.",
    });
  }
  if (msg.type === "source") {
    if (tab || !cfg.enabled) throw Error("Disabled");
    let url: string;
    let body: string | undefined;
    if (msg.kind === "rss") {
      if (!/^UC[\w-]{22}$/.test(msg.query)) throw Error("Channel ID");
      url = "https://www.youtube.com/feeds/videos.xml?channel_id=" + msg.query;
    } else {
      if (!msg.query || !msg.key) throw Error("API key / topic");
      const cacheKey = "api:" + String(msg.query).trim().toLowerCase();
      body = await readCache(cacheKey);
      if (!body) {
        const quota = await getQuota();
        if (quota.used + API_COST > cfg.apiBudget)
          throw Error(`Daily quota budget reached (${quota.used}/${cfg.apiBudget})`);
      }
      url =
        "https://www.googleapis.com/youtube/v3/search?" +
        new URLSearchParams({
          part: "snippet",
          type: "video",
          maxResults: "25",
          q: msg.query,
          safeSearch: "strict",
          key: msg.key,
        });
    }
    if (!body) {
      const last =
        (await chrome.storage.local.get("lastSource")).lastSource || 0;
      if (Date.now() - last < 10000) throw Error("10 s");
      await chrome.storage.local.set({ lastSource: Date.now() });
      const res = await fetch(url, {
        credentials: "omit",
        redirect: "error",
        referrerPolicy: "no-referrer",
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) {
        if (msg.kind === "api" && res.status === 403) {
          const text = await res.text().catch(() => "");
          if (text.includes("quotaExceeded")) {
            const quota = await getQuota();
            await chrome.storage.local.set({
              quota: { ...quota, used: cfg.apiBudget },
            });
            throw Error("YouTube API quota exceeded (403)");
          }
        }
        throw Error("HTTP " + res.status);
      }
      body = await res.text();
      if (msg.kind === "api") {
        const quota = await getQuota();
        await chrome.storage.local.set({
          quota: {
            date: quota.date,
            used: quota.used + API_COST,
            requests: quota.requests + 1,
          },
        });
        await writeCache("api:" + String(msg.query).trim().toLowerCase(), body);
      }
    }
    msg = { type: "source", kind: msg.kind, body };
  }
  const result = hasOffscreen
    ? await chrome.runtime.sendMessage({ worker: true, msg, cfg })
    : await runWorkerJob(msg, cfg);
  if (msg.type === "get" && result && !result.error)
    result.quota = await getQuota();
  if (msg.type === "rank")
    await chrome.storage.local.set({ statsTime: Date.now() });
  const destructiveAction =
    msg.type === "action" &&
    ["hide", "block", "mute1", "mute7", "watched"].includes(msg.action);
  if (
    ["action", "profile", "clear", "reset", "unblock", "source", "save", "unsave"].includes(
      msg.type,
    )
  ) {
    const patch: Record<string, number> = { revision: Date.now() };
    if (
      destructiveAction ||
      ["clear", "reset", "unblock", "source"].includes(msg.type)
    )
      patch.feedRevision = Date.now();
    await chrome.storage.local.set(patch);
  }
  return result;
}
chrome.runtime.onMessage.addListener((msg: any, sender: any, reply: any) => {
  if (msg.worker || sender.id !== chrome.runtime.id) return;
  // Refresh calls back into rank. Never hold the state queue across that round trip.
  if (msg.type === "refresh") {
    relay(msg, false).then(reply, () => reply({ ok: false }));
    return true;
  }
  queue = queue
    .then(() => relay(msg, sender.origin !== location.origin))
    .then(reply)
    .catch((e) =>
      reply({ error: e instanceof Error ? e.message : String(e) }),
    );
  return true;
});
