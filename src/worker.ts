import { rank, empty, feedback, type Memory } from "./engine.ts";
import { type Video, type Config, day } from "./shared.ts";
import { createClassifier } from "./classifier.ts";
type State = {
  pool: Video[];
  saved?: Video[];
  memory: Memory;
  stats?: ReturnType<typeof rank>["stats"];
};
const db = new Promise<IDBDatabase>((resolve, reject) => {
  const op = indexedDB.open("nawwe", 1);
  op.onupgradeneeded = () => op.result.createObjectStore("local");
  op.onsuccess = () => resolve(op.result);
  op.onerror = () => reject(op.error);
});
let data: State | undefined,
  key = "",
  engine: ReturnType<typeof createClassifier>;
async function store(value?: State, clear = false) {
  const database = await db;
  return new Promise<State>((resolve, reject) => {
    const tx = database.transaction(
        "local",
        value || clear ? "readwrite" : "readonly",
      ),
      table = tx.objectStore("local");
    const req = clear
      ? table.clear()
      : value
        ? table.put(value, "state")
        : table.get("state");
    tx.oncomplete = () => resolve(req.result as State);
    tx.onabort = () => reject(tx.error);
  });
}
async function run(msg: any, cfg: Config) {
  const now = Date.now(),
    cut = now - cfg.retention * day;
  if (msg.type === "clear") {
    data = undefined;
    engine?.clear();
    key = "";
    await store(undefined, true);
    return {};
  }
  if (!data) data = (await store()) || { pool: [], saved: [], memory: empty() };
  if (!Array.isArray(data.saved)) data.saved = [];
  const m = data.memory,
    oldSize = data.pool.length;
  const statsExpired = !!data.stats && data.stats.at < cut;
  const profileSize = Object.keys(m.profile).length,
    seenSize = Object.keys(m.seen).length;
  const videos = new Map(
    data.pool
      .filter((v) => v.stamp! > cut && v.stamp! > now - 29 * day)
      .map((v) => [v.id, v]),
  );
  const incoming: Video[] = msg.videos || [];
  let poolChanged = false;
  for (const raw of incoming.slice(0, 300)) {
    if (!/^[\w-]{11}$/.test(raw.id) || !raw.title) continue;
    const prev = videos.get(raw.id);
    const nextVideo: Video = {
      ...prev,
      ...raw,
      title: String(raw.title).slice(0, 250),
      channel: String(raw.channel || "").slice(0, 120),
      desc: raw.desc?.slice(0, 450) || prev?.desc,
      watched: raw.watched || prev?.watched,
      stamp: now,
    };
    if (
      !prev ||
      prev.title !== nextVideo.title ||
      prev.channel !== nextVideo.channel ||
      prev.watched !== nextVideo.watched ||
      prev.views !== nextVideo.views
    )
      poolChanged = true;
    videos.delete(raw.id);
    videos.set(raw.id, nextVideo);
  }
  data.pool = [...videos.values()].slice(-cfg.limit);
  m.seen = Object.fromEntries(
    Object.entries(m.seen)
      .filter(([, x]) => x.at >= cut)
      .sort((a, b) => b[1].at - a[1].at)
      .slice(0, cfg.limit * 3),
  );
  for (const [t, p] of Object.entries(m.profile)) {
    if (
      !p.pin &&
      p.weight === undefined &&
      (p.last || 0) < cut &&
      (p.mute || 0) < now &&
      (p.curious || 0) < now
    )
      delete m.profile[t];
  }
  if (statsExpired) {
    data.stats = undefined;
    m.previous = [];
    m.priorTopics = [];
  }
  const id = JSON.stringify([cfg.model, cfg.synonyms]);
  if (id !== key) {
    engine = createClassifier(cfg.synonyms, cfg.model);
    key = id;
  }
  let result: any = {};
  switch (msg.type) {
    case "source":
      result = {
        added: data.pool.filter((v) => incoming.some((i) => i.id === v.id))
          .length,
      };
      break;
    case "rank": {
      const combined = [...(data.saved || []), ...data.pool];
      result = rank(
        combined,
        incoming.map((v) => v.id),
        m,
        cfg,
        now,
        Math.random,
        engine,
        msg.surprise,
        msg.avoid,
      );
      data.stats = result.stats;
      break;
    }
    case "rank_sidebar": {
      // Non-destructively rank only the visible watch sidebar cards without mutating Home stats/history.
      const shadowMem: Memory = {
        ...m,
        previous: [],
        priorTopics: [],
      };
      const r = rank(
        incoming,
        incoming.map((v) => v.id),
        shadowMem,
        { ...cfg, size: Math.min(40, Math.max(5, incoming.length)) },
        now,
        Math.random,
        engine,
      );
      result = { items: r.items };
      break;
    }
    case "save": {
      const v = msg.video;
      if (v && /^[\w-]{11}$/.test(v.id) && v.title) {
        data.saved = [
          {
            id: v.id,
            title: String(v.title).slice(0, 250),
            channel: String(v.channel || "").slice(0, 120),
            duration: v.duration,
            meta: v.meta,
            source: "Saved",
            saved: true,
            stamp: now,
          },
          ...(data.saved || []).filter((x) => x.id !== v.id),
        ].slice(0, 200);
      }
      result = { saved: data.saved?.length || 0 };
      break;
    }
    case "unsave":
      data.saved = (data.saved || []).filter((x) => x.id !== msg.id);
      result = { saved: data.saved.length };
      break;
    case "play": {
      if (!cfg.learn) break;
      const v = videos.get(msg.id) || msg.video;
      if (v?.title) {
        const r = engine.cluster([v])[0];
        if (r.confidence >= 0.3) feedback(m, r, "play", now);
        if (msg.complete) feedback(m, r, "watched", now);
      }
      break;
    }
    case "action":
      feedback(m, msg.video, msg.action, now);
      break;
    case "expose":
      for (const v of msg.items) feedback(m, v, "seen", now);
      break;
    case "profile":
      if (msg.topic && !Object.hasOwn(Object.prototype, msg.topic)) {
        if (msg.remove) delete m.profile[msg.topic];
        else m.profile[msg.topic] = { ...m.profile[msg.topic], ...msg.patch };
      }
      break;
    case "unblock":
      m[msg.channel ? "blocked" : "hidden"] = m[
        msg.channel ? "blocked" : "hidden"
      ].filter((x) => x !== msg.value);
      break;
    case "reset":
      if (msg.part === "history") {
        m.seen = {};
        m.previous = [];
        m.priorTopics = [];
        data.stats = undefined;
        data.pool = [];
        engine.clear();
      }
      if (msg.part === "profile") m.profile = {};
      if (msg.part === "blocks") {
        m.blocked = [];
        m.hidden = [];
      }
      break;
    case "get":
      result = {
        profile: m.profile,
        blocked: m.blocked,
        hidden: m.hidden,
        saved: data.saved || [],
        stats: data.stats,
        total: data.pool.length + (data.saved?.length || 0),
        model: engine.active,
      };
      break;
  }
  const shouldWrite =
    (msg.type !== "get" &&
      msg.type !== "rank_sidebar" &&
      (msg.type !== "collect" || poolChanged)) ||
    statsExpired ||
    oldSize !== data.pool.length ||
    profileSize !== Object.keys(m.profile).length ||
    seenSize !== Object.keys(m.seen).length;
  if (shouldWrite) await store(data);
  return result;
}
self.onmessage = async ({ data: { msg, cfg, key } }) => {
  try {
    self.postMessage({ key, result: await run(msg, cfg) });
  } catch (e) {
    data = undefined;
    self.postMessage({ key, result: { error: String(e) } });
  }
};
