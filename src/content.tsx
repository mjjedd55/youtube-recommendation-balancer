import React, { useEffect, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { type Config, arabic, tr, label, modes, rpc } from "./shared.ts";
import {
  extract,
  containers,
  applySidebarOrdering,
  clearSidebarOrdering,
} from "./youtube.ts";
import css from "./feed.css?inline";
let cfg: Config,
  host: HTMLElement | undefined,
  grid: HTMLElement | undefined,
  react: Root | undefined;
let native = false,
  feed: any,
  savedDisplay = "",
  savedDisplayPriority = "",
  seq = 0,
  locationKey = "",
  latest = "",
  seen = new Set<string>(),
  played = "",
  completed = "",
  pending = false,
  emptyTimer = 0;
let timer = 0,
  observer: MutationObserver | undefined,
  watching = false;
const wire = (v: any) => ({ id: v.id, channel: v.channel, topic: v.topic });
function showOriginal(value: boolean) {
  if (!grid) return;
  if (value) {
    if (grid.hasAttribute("data-nawwe-hidden")) {
      if (savedDisplay)
        grid.style.setProperty("display", savedDisplay, savedDisplayPriority);
      else grid.style.removeProperty("display");
      grid.removeAttribute("data-nawwe-hidden");
    }
  } else if (!grid.hasAttribute("data-nawwe-hidden")) {
    savedDisplay = grid.style.getPropertyValue("display");
    savedDisplayPriority = grid.style.getPropertyPriority("display");
    grid.setAttribute("data-nawwe-hidden", "");
    grid.style.setProperty("display", "none", "important");
  }
}
function detach() {
  seq++;
  clearTimeout(emptyTimer);
  emptyTimer = 0;
  showOriginal(true);
  clearSidebarOrdering(document);
  react?.unmount();
  host?.remove();
  react = undefined;
  host = undefined;
  grid = undefined;
  feed = undefined;
  latest = "";
  pending = false;
  seen.clear();
}
const actions = [
  "more",
  "less",
  "too",
  "hide",
  "block",
  "mute1",
  "mute7",
  "watched",
  "curious",
  "different",
  "why",
  "save",
];
function Feed({
  data,
  settings,
  busy,
}: {
  data: any;
  settings: Config;
  busy: boolean;
}) {
  const ar = arabic(settings),
    t = tr(ar),
    [menu, setMenu] = useState(""),
    [why, setWhy] = useState(""),
    [balance, setBalance] = useState(false),
    [divVal, setDivVal] = useState(settings.diversity);
  useEffect(() => setDivVal(settings.diversity), [settings.diversity]);
  const names = [
    t("More like this", "أكثر من هذا"),
    t("Less like this", "أقل من هذا"),
    t("Too much of this topic", "تكرر الموضوع كثير"),
    t("Hide video", "إخفاء المقطع"),
    t("Hide channel", "إخفاء القناة"),
    t("Mute for 24 hours", "كتم يوم"),
    t("Mute for 7 days", "كتم أسبوع"),
    t("Already watched", "شاهدته سابقًا"),
    t("Just curious", "مجرد فضول"),
    t("Something different", "أعطني شيئًا مختلفًا"),
    t("Why this video?", "ليش هذا المقطع؟"),
    t("Save locally", "حفظ محليًا"),
  ];
  const ref = useRef<HTMLDivElement>(null);
  const original = native || !data?.items?.length;
  useEffect(() => {
    if (original || !ref.current) return;
    const queue = new Set<string>();
    let wait = 0;
    const flush = () => {
      const items = data.items.filter((v: any) => queue.has(v.id)).map(wire);
      queue.clear();
      if (items.length) rpc("expose", { items }).catch(() => {});
    };
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const id = (e.target as HTMLElement).dataset.id!;
          if (
            e.intersectionRatio >= 0.4 &&
            !seen.has(id) &&
            document.visibilityState === "visible"
          ) {
            queue.add(id);
            seen.add(id);
            io.unobserve(e.target);
            clearTimeout(wait);
            wait = window.setTimeout(flush, 220);
          }
        }
      },
      { threshold: 0.4 },
    );
    ref.current.querySelectorAll("article").forEach((e) => io.observe(e));
    const visible = () => {
      if (!document.hidden)
        ref.current?.querySelectorAll("article").forEach((e) => {
          io.unobserve(e);
          io.observe(e);
        });
    };
    document.addEventListener("visibilitychange", visible);
    return () => {
      io.disconnect();
      clearTimeout(wait);
      document.removeEventListener("visibilitychange", visible);
      flush();
    };
  }, [data, original]);
  useEffect(() => {
    const close = (e: Event) => {
      if (!e.composedPath().includes(host!)) setMenu("");
    };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, []);
  async function act(v: any, action: string) {
    setMenu("");
    if (action === "why") {
      setWhy(why === v.id ? "" : v.id);
      return;
    }
    if (action === "different") {
      refresh(true, v.topic);
      return;
    }
    if (action === "save") {
      await rpc("save", { video: v }).catch(() => {});
      return;
    }
    await rpc("action", { action, video: wire(v) }).catch(() => {});
  }
  const update = (patch: Partial<Config>) =>
    rpc("configure", { patch }).catch(() => {});
  const reasons = [
    "",
    t("Similar neighbors allowed", "سُمح بتجاور مقاطع متشابهة"),
    t("Topic limit relaxed", "خُفّف حد الموضوع"),
    t("Channel limit relaxed", "خُفّف حد القناة"),
    t("Some repeats allowed", "أُعيدت بعض المقاطع"),
    t("Near duplicates allowed", "سُمح بمقاطع شبه متطابقة"),
    t("No focus matches", "ما فيه مقاطع تطابق التركيز"),
    t("Saved some cards for the next refresh", "احتفظنا بمقاطع للتحديث القادم"),
  ];
  const bands = [
    t("Familiar", "مألوف"),
    t("Related", "مرتبط"),
    t("Explore", "استكشاف"),
    t("Rediscovered", "اهتمام قديم"),
    t("New or lower-view creator", "قناة جديدة أو مشاهدات أقل"),
  ];
  return (
    <section
      dir={ar ? "rtl" : "ltr"}
      className={settings.theme}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          setMenu("");
          setBalance(false);
        }
      }}
      onClick={() => setMenu("")}
    >
      <div className="tools">
        <div className="switch">
          {[false, true].map((x) => (
            <button
              key={+x}
              aria-pressed={native === x}
              onClick={() => {
                native = x;
                if (!x && !feed?.items?.length) refresh();
                else paint();
              }}
            >
              {x ? "YouTube" : t("✦ Nawwe", "✦ نوّع")}
            </button>
          ))}
        </div>
        <select
          aria-label={t("Mode", "الوضع")}
          value={settings.mode}
          onChange={(e) => update({ mode: +e.target.value })}
        >
          {modes.map((m, i) => (
            <option key={i} value={i}>
              {m[+ar]}
            </option>
          ))}
        </select>
        <button disabled={busy} onClick={() => refresh()}>
          ↻ {t("Refresh recommendations", "تحديث الاقتراحات")}
        </button>
        <button
          disabled={busy}
          className="accent"
          onClick={() => refresh(true)}
        >
          ✦ {t("Surprise me", "فاجئني")}
        </button>
        <button aria-expanded={balance} onClick={() => setBalance(!balance)}>
          {t("Balance", "التوازن")} ☷
        </button>
        <span role="status">
          {busy
            ? t("Ranking…", "جارٍ الترتيب…")
            : !original && data.stats.novelty != null
              ? Math.round(data.stats.novelty * 100) + t("% new", "٪ مختلفة")
              : ""}
        </span>
      </div>
      {balance && (
        <div className="tools">
          <label>
            {t("Diversity", "التنوع")} ({divVal}%){" "}
            <input
              type="range"
              value={divVal}
              onChange={(e) => {
                const v = +e.target.value;
                setDivVal(v);
                delayed({ diversity: v });
              }}
            />
          </label>
          <label>
            {t("Per topic / 10", "لكل موضوع من ١٠")}{" "}
            <select
              value={settings.topicMax}
              onChange={(e) => update({ topicMax: +e.target.value })}
            >
              {Array.from({ length: 10 }, (_, i) => (
                <option key={i}>{i + 1}</option>
              ))}
            </select>
          </label>
          <button onClick={() => rpc("open").catch(() => {})}>
            {t("Dashboard", "لوحة التحكم")} ↗
          </button>
        </div>
      )}
      {!native && data && !busy && (
        <aside>
          {original
            ? t(
                "No eligible cards. Showing original YouTube.",
                "ما فيه خيارات مناسبة. المعروض هو يوتيوب الأصلي.",
              )
            : data.relax.length
              ? t("Limited pool · ", "خيارات محدودة · ") +
                data.relax.map((i: number) => reasons[i]).join(" · ")
              : ""}
        </aside>
      )}
      {!original && (
        <div ref={ref} className="cards">
          {data.items.map((v: any) => (
            <article key={v.id} data-id={v.id}>
              <a href={"/watch?v=" + v.id}>
                <div className="poster">
                  <img
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    src={"https://i.ytimg.com/vi/" + v.id + "/hqdefault.jpg"}
                    alt=""
                  />
                  {v.duration && <b>{v.duration}</b>}
                </div>
                <h3 dir="auto">{v.title}</h3>
              </a>
              <div className="sub" dir="auto">
                {v.channel}
              </div>
              <div className="sub" dir="auto">
                {v.meta ||
                  [v.date && new Date(v.date).toLocaleDateString(), v.source]
                    .filter(Boolean)
                    .join(" · ")}
              </div>
              {settings.debug && (
                <div className="debug-pill" dir="ltr">
                  {label(v.topic, ar)} · {bands[v.band]} ·{" "}
                  {v.score != null ? v.score.toFixed(2) : "—"} · sim{" "}
                  {Math.round((v.similarity || 0) * 100)}%
                </div>
              )}
              <button
                className="dots"
                aria-label={t("Feedback", "رأيك") + " " + v.title}
                aria-expanded={menu === v.id}
                onClick={(e) => {
                  e.stopPropagation();
                  setMenu(menu === v.id ? "" : v.id);
                }}
              >
                ⋮
              </button>
              {menu === v.id && (
                <div className="menu" onClick={(e) => e.stopPropagation()}>
                  {actions.map((a, i) => (
                    <button
                      key={a}
                      disabled={a === "block" && !v.channel}
                      onClick={() => act(v, a)}
                    >
                      {names[i]}
                    </button>
                  ))}
                </div>
              )}
              {why === v.id && (
                <div className="explain">
                  <button onClick={() => setWhy("")}>×</button>
                  {label(v.topic, ar)} · {Math.round(v.confidence * 100)}%{" "}
                  {t("match", "تطابق")}
                  <br />
                  {settings.mode === 5
                    ? t("Random draw", "اختيار عشوائي")
                    : bands[v.band]}{" "}
                  · {v.source} ·{" "}
                  {v.seen
                    ? t("Previously shown", "سبق عرضه")
                    : t("Unseen locally", "جديد محليًا")}
                  <br />
                  {t(
                    "Closest match in preceding cards",
                    "أعلى تشابه مع المقاطع السابقة",
                  )}{" "}
                  {Math.round(v.similarity * 100)}%
                </div>
              )}
            </article>
          ))}
        </div>
      )}
      {!original && (
        <div className="end">
          <a href="/feed/subscriptions">
            {t("Explore subscriptions", "استكشف الاشتراكات")} ↗
          </a>
          <button
            disabled={busy}
            onClick={() => {
              host?.scrollIntoView({ block: "start" });
              refresh();
            }}
          >
            ↻ {t("Another selection", "مجموعة جديدة")}
          </button>
        </div>
      )}
    </section>
  );
}
let debounce = 0;
function delayed(patch: any) {
  clearTimeout(debounce);
  debounce = window.setTimeout(
    () => rpc("configure", { patch }).catch(() => {}),
    350,
  );
}
function paint() {
  if (!react) return;
  showOriginal(native || !feed?.items?.length);
  react.render(<Feed data={feed} settings={cfg} busy={pending} />);
}
function collect() {
  return grid ? extract(grid, "Home") : [];
}
async function refresh(surprise = false, avoid = "", videos = collect()) {
  if (!grid || !cfg.enabled) return false;
  const ticket = ++seq;
  native = false;
  pending = true;
  paint();
  try {
    const r = await rpc("rank", { videos, surprise, avoid });
    if (ticket !== seq || r.disabled) return false;
    feed = r;
    seen.clear();
    return true;
  } catch {
    if (ticket === seq) {
      feed = undefined;
      native = true;
    }
    return false;
  } finally {
    if (ticket === seq) {
      pending = false;
      paint();
    }
  }
}
function sample() {
  if (!cfg.enabled) return;
  if (!chrome.runtime?.id) {
    observer?.disconnect();
    detach();
    return;
  }
  const path = location.pathname,
    key =
      path +
      (path === "/watch" ? new URLSearchParams(location.search).get("v") : "");
  if (key !== locationKey) {
    detach();
    locationKey = key;
    played = "";
    completed = "";
    native = false;
  }
  if (path === "/") {
    const next = document.querySelector<HTMLElement>(
      'ytd-browse[page-subtype="home"]:not([hidden]) ytd-rich-grid-renderer, ytd-browse:not([hidden]) ytd-rich-grid-renderer,main ytd-rich-grid-renderer',
    );
    if (!next) {
      if (grid) detach();
      return;
    }
    if (grid !== next || !host?.isConnected) {
      detach();
      grid = next;
      host = document.createElement("div");
      host.id = "nawwe-root";
      host.style.cssText =
        "display:block;width:100%;scroll-margin-top:80px;min-width:0";
      next.before(host);
      const shadow = host.attachShadow({ mode: "open" }),
        style = document.createElement("style"),
        mount = document.createElement("div");
      style.textContent = css;
      shadow.append(style, mount);
      react = createRoot(mount);
    }
    const videos = collect(),
      sig = videos.map((v) => v.id).join(",");
    if (!sig) {
      if (!feed && !pending && !emptyTimer) {
        emptyTimer = window.setTimeout(() => {
          emptyTimer = 0;
          if (!latest && !feed && !pending) refresh(false, "", []);
        }, 1200);
      }
      return;
    }
    clearTimeout(emptyTimer);
    emptyTimer = 0;
    if (sig === latest) return;
    const replaced =
      !latest || !videos.slice(0, 6).some((v) => latest.includes(v.id));
    latest = sig;
    if (
      !native &&
      (replaced ||
        !feed?.items?.length ||
        (feed.items.length < cfg.size && !feed.relax.includes(7)))
    )
      refresh(false, "", videos);
    else rpc("collect", { videos }).catch(() => {});
  } else if (path === "/watch" || path === "/feed/subscriptions") {
    const related = path === "/watch";
    const parent = document.querySelector(
      related
        ? "#related, ytd-watch-next-secondary-results-renderer"
        : "ytd-browse:not([hidden])",
    );
    if (!parent) return;
    const videos = extract(parent, related ? "Related" : "Subscriptions"),
      sig = videos.map((v) => v.id).join(",");
    if (sig && sig !== latest) {
      latest = sig;
      rpc("collect", { videos }).catch(() => {});
      if (related && cfg.sidebar && videos.length >= 2) {
        rpc("rank_sidebar", { videos })
          .then((r) => {
            if (r?.items?.length && cfg.enabled && cfg.sidebar)
              applySidebarOrdering(parent, r.items, cfg.debug);
          })
          .catch(() => {});
      }
    }
    if (related && !cfg.sidebar) clearSidebarOrdering(document);
  }
}
function schedule() {
  if (!timer)
    timer = window.setTimeout(() => {
      timer = 0;
      sample();
    }, 350);
}
function progress(e: Event) {
  if (
    !cfg.learn ||
    location.pathname !== "/watch" ||
    !(e.target instanceof HTMLVideoElement) ||
    !e.target.closest("#movie_player") ||
    e.target.closest(".ad-showing") ||
    e.target.closest(".ytp-live") ||
    document.querySelector("#movie_player.ytp-live")
  )
    return;
  const id = new URLSearchParams(location.search).get("v"),
    v = e.target;
  if (
    !id ||
    !Number.isFinite(v.duration) ||
    v.duration <= 0 ||
    v.paused ||
    v.seeking
  )
    return;
  let seconds = 0;
  for (let i = 0; i < v.played.length; i++)
    seconds += v.played.end(i) - v.played.start(i);
  const complete = seconds / v.duration >= 0.9;
  const minPlay = Math.min(
    v.duration * 0.9,
    Math.max(5, Math.min(60, 0.45 * v.duration)),
  );
  if (seconds < minPlay || (played === id && (!complete || completed === id)))
    return;
  const title =
    document.querySelector("ytd-watch-metadata h1")?.textContent?.trim() || "";
  if (!title) return;
  const channel =
    document
      .querySelector(
        "#owner ytd-channel-name yt-formatted-string a, #owner #channel-name a, #owner #channel-name #text",
      )
      ?.textContent?.trim() || "";
  played = id;
  if (complete) completed = id;
  rpc("play", {
    id,
    complete,
    video: {
      id,
      title,
      channel,
      source: "Playback",
    },
  }).catch(() => {});
}
function sync() {
  if (!cfg.enabled) {
    observer?.disconnect();
    observer = undefined;
    clearTimeout(timer);
    timer = 0;
    detach();
    document.removeEventListener("yt-navigate-finish", schedule);
    document.removeEventListener("timeupdate", progress, true);
    watching = false;
    return;
  }
  if (!watching) {
    watching = true;
    observer = new MutationObserver((records) => {
      if (
        records.some(
          (r) =>
            r.target instanceof Element &&
            (r.target.closest(containers) ||
              [...r.addedNodes, ...r.removedNodes].some(
                (n) =>
                  n instanceof Element &&
                  (n.matches(
                    containers + ",ytd-rich-grid-renderer,#nawwe-root",
                  ) ||
                    n.querySelector("ytd-rich-grid-renderer," + containers)),
              )),
        )
      )
        schedule();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    document.addEventListener("yt-navigate-finish", schedule);
    document.addEventListener("timeupdate", progress, true);
    sample();
  } else if (!native && grid) refresh();
  else paint();
}
const uiOnlyKeys = new Set([
  "ui",
  "theme",
  "learn",
  "retention",
  "limit",
  "debug",
  "apiBudget",
]);
function needsRerank(prev: Config | undefined, next: Config) {
  if (!prev || prev.enabled !== next.enabled) return true;
  for (const k of Object.keys(next) as Array<keyof Config>) {
    if (uiOnlyKeys.has(k)) continue;
    if (JSON.stringify(prev[k]) !== JSON.stringify(next[k])) return true;
  }
  return false;
}
chrome.storage.onChanged.addListener((c: any) => {
  if (c.cfg?.newValue) {
    const prev = cfg;
    cfg = c.cfg.newValue;
    if (!cfg.enabled || !watching || needsRerank(prev, cfg)) sync();
    else {
      paint();
      if (location.pathname === "/watch") {
        latest = "";
        sample();
      }
    }
  } else if (c.feedRevision && cfg?.enabled) sync();
});
chrome.runtime.onMessage.addListener((m: any, _: any, reply: any) => {
  if (m.type === "refresh") {
    refresh().then((ok) => reply({ ok }));
    return true;
  }
});
rpc("settings")
  .then((s) => {
    cfg = s;
    sync();
  })
  .catch(() => detach());
