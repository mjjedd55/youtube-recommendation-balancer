import {
  createClassifier,
  similarity,
  norm,
  topicGroup,
  type Row,
} from "./classifier.ts";
import {
  day,
  hour,
  phase,
  type Video,
  type Exposure,
  type Profile,
  type Config,
  type Interest,
} from "./shared.ts";
export type Memory = {
  profile: Profile;
  seen: Record<string, Exposure>;
  blocked: string[];
  hidden: string[];
  previous: string[];
  rotation: number;
  priorTopics: string[];
};
export const empty = (): Memory => ({
  profile: {},
  seen: {},
  blocked: [],
  hidden: [],
  previous: [],
  rotation: 0,
  priorTopics: [],
});
const safe = (s: string) => s && !Object.hasOwn(Object.prototype, s);
const hasTerm = (text: string, term: string) => {
  if (!term) return false;
  if (term.length <= 3) return (" " + text + " ").includes(" " + term + " ");
  return text.includes(term);
};
export function learn(p: Interest, action: string, now: number) {
  const next = { ...p },
    today = Math.floor(now / day);
  if (action === "play") {
    if (p.curious && p.curious > now) return p;
    const days = [...new Set([...(p.days || []), today])].slice(-30);
    return { ...p, days, last: now, passive: Math.min(1, 0.16 * days.length) };
  }
  if (action === "more" || action === "less" || action === "too") {
    next.weight = Math.min(
      100,
      Math.max(
        0,
        (p.weight ?? 50) +
          (action === "more" ? 30 : action === "less" ? -30 : -12),
      ),
    );
    next.negative = action === "more" ? 0 : now;
    next.last = now;
  }
  if (action === "curious") next.curious = now + 7 * day;
  if (action === "mute1" || action === "mute7")
    next.mute = now + day * (action === "mute1" ? 1 : 7);
  return next;
}
export function feedback(
  m: Memory,
  v: Pick<Row, "id" | "channel" | "topic">,
  action: string,
  now: number,
) {
  const { id, channel, topic } = v;
  if (action === "hide") {
    m.hidden = [...new Set([...m.hidden, id])];
    return;
  }
  if (action === "block" && channel) {
    m.blocked = [...new Set([...m.blocked, channel])];
    return;
  }
  if (action === "watched" || action === "seen") {
    const old = m.seen[id];
    m.seen[id] = {
      topic,
      channel,
      at: now,
      count: (old?.count || 0) + Number(action === "seen"),
      watched: old?.watched || action === "watched",
    };
    return;
  }
  if (safe(topic))
    m.profile[topic] = learn(m.profile[topic] || {}, action, now);
}
const clamp = (x: number) => Math.max(0, Math.min(1, x));
function affinity(p: Interest, now: number) {
  const elapsed = (now - (p.last || now)) / day,
    distinct = p.days?.length || 0;
  const durable =
    distinct >= 3
      ? Math.min(0.95, 0.45 + 0.055 * distinct) * Math.exp(-elapsed / 160)
      : 0;
  const recent = (p.passive || 0) * Math.exp(-elapsed / 3);
  return {
    long: p.pin ? 1 : p.weight !== undefined ? p.weight / 100 : durable,
    recent: (p.curious || 0) > now ? 0 : recent,
    forgotten: phase(p, now) === 4,
  };
}
function count(list: string[]) {
  const map = new Map<string, number>();
  for (const s of list) map.set(s, (map.get(s) || 0) + 1);
  return Object.fromEntries([...map].sort((a, b) => b[1] - a[1]));
}
function distribution(rows: Row[]) {
  const n = rows.length || 1,
    topics = count(rows.map((x) => x.topic)),
    channels = count(rows.map((x) => x.channel).filter(Boolean));
  const entropy =
    -Object.values(topics).reduce((a, b) => a + (b / n) * Math.log(b / n), 0) /
    Math.log(Math.max(2, n));
  return {
    n: rows.length,
    topics,
    entropy,
    channel: Math.max(0, ...Object.values(channels)) / n,
    creators: Object.keys(channels).length,
    repeat: 1 - Object.keys(topics).length / n,
  };
}
const mixes = [
  [40, 20, 20, 10, 10],
  [15, 20, 25, 20, 20],
  [10, 20, 45, 10, 15],
  [75, 10, 5, 5, 5],
  [35, 45, 5, 5, 10],
  [0, 0, 0, 0, 0],
];
function candidatesForRotation(all: Row[], m: Memory) {
  return all
    .filter((v) => !m.priorTopics.includes(v.topic))
    .map((v) => v.group);
}
export function rank(
  pool: Video[],
  home: string[],
  m: Memory,
  s: Config,
  now = Date.now(),
  random = Math.random,
  classifier = createClassifier(s.synonyms, s.model),
  surprise = false,
  avoid = "",
) {
  const started = performance.now();
  const rawById = new Map(pool.map((v) => [v.id, v]));
  const all = classifier.cluster([...rawById.values()]);
  const orig = new Set(home),
    before = distribution(all.filter((x) => orig.has(x.id)));
  const mix = surprise
    ? [0, 10, 60, 15, 15]
    : s.mode === 6
      ? s.mix
      : mixes[s.mode];
  const div = s.diversity / 100,
    explore = surprise ? 1 : s.surprise / 100;
  const focus = norm(s.focus),
    interests = s.interests.map(norm),
    pins = Object.entries(m.profile)
      .filter(([, p]) => p.pin)
      .map(([k]) => norm(k));
  const familiar = new Set<string>();
  for (const [topic, p] of Object.entries(m.profile)) {
    const strong =
      p.pin ||
      (p.weight !== undefined ? p.weight > 55 : (p.days?.length || 0) >= 3);
    if (strong) familiar.add(topicGroup(topic));
  }
  for (const topic of s.interests) familiar.add(topicGroup(topic));
  for (const v of all) {
    const p = m.profile[v.topic];
    if (
      (p &&
        (p.pin ||
          (p.weight !== undefined
            ? p.weight > 55
            : (p.days?.length || 0) >= 3))) ||
      interests.includes(norm(v.topic))
    )
      familiar.add(v.group);
  }
  const seen = Object.values(m.seen),
    exposure = count(
      seen.filter((x) => now - x.at < s.topicHours * hour).map((x) => x.topic),
    );
  // Rotate among present categories without treating discovery choices as learned preferences.
  const categories = [...new Set(candidatesForRotation(all, m))].sort();
  const rotating = categories[m.rotation % Math.max(1, categories.length)];
  const known = new Set(seen.map((x) => x.channel)),
    prior = new Set(m.previous);
  const mappedFocus = focus
    ? classifier.classify({ title: focus, channel: "", source: "", id: "" })
        .topic
    : "";
  const wanted = (v: Row) =>
    mappedFocus === v.topic ||
    [v.topic, v.title, v.channel].some((x) => hasTerm(norm(x), focus));
  const blocked = new Set(m.blocked),
    hidden = new Set(m.hidden);
  const candidates = all.filter(
    (v) =>
      safe(v.topic) &&
      !hidden.has(v.id) &&
      !blocked.has(v.channel) &&
      (!s.watched || !(v.watched || m.seen[v.id]?.watched)) &&
      !(m.profile[v.topic]?.mute! > now),
  );
  const focused = focus ? candidates.filter(wanted) : [];
  const list = (focused.length ? focused : candidates).map((v) => {
    const hist = m.seen[v.id],
      p = m.profile[v.topic] || {},
      a = affinity(p, now);
    const cooling =
      !!hist &&
      now - hist.at < hour * (hist.count >= 2 ? s.repeat : s.cooldown);
    const fresh = v.date
      ? Math.exp(-Math.max(0, now - v.date) / (day * 45))
      : 0.45;
    const small =
      (v.views !== undefined && v.views < 25000) || !known.has(v.channel);
    const interest = [...interests, ...pins].some(
      (i) => i && (i === norm(v.topic) || hasTerm(v.title, i)),
    );
    const relevance = interest ? Math.max(0.75, a.long) : a.long;
    const band = a.forgotten
      ? 3
      : relevance > 0.39
        ? 0
        : familiar.has(v.group)
          ? 1
          : 2;
    const novelty = hist
      ? clamp((now - hist.at) / (hour * Math.max(1, s.cooldown))) * 0.65
      : 1;
    const penalty =
      (p.negative ? 0.28 * Math.exp(-(now - p.negative) / (15 * day)) : 0) +
      (p.curious! > now ? 0.19 : 0) +
      Math.min(0.28, (exposure[v.topic] || 0) * 0.025) +
      (v.topic === avoid ? 0.7 : 0);
    const quality =
      (v.duration?.includes(":") ? 0.4 : 0) +
      (v.channel ? 0.3 : 0) +
      (v.title.length >= 12 ? 0.3 : 0);
    const lang =
      s.language === "any"
        ? 0
        : /[\u0600-\u06ff]/.test(v.title) === (s.language === "ar")
          ? 0.12
          : -0.06;
    const bonus =
      s.mode === 1
        ? 0.15 * (1 - fresh) +
          0.13 * Number(small) +
          0.12 * Number(a.forgotten) +
          0.09 * Number(["Making", "Stories"].includes(v.group))
        : s.mode === 3
          ? 0.27 * relevance
          : s.mode === 4
            ? 0.25 * Number(familiar.has(v.group))
            : 0;
    const luck = random(),
      shift =
        (m.priorTopics.includes(v.topic) ? 0 : 0.13 * explore) +
        (v.group === rotating ? 0.075 * explore : 0);
    const weights = s.weights.map(
      (w, i) => w * [1, s.recent / 40, 1, div / 0.65, 1, explore * 2, 1][i],
    );
    const values = [
      relevance,
      a.recent,
      novelty,
      0,
      0,
      clamp(
        (1 - relevance) * 0.48 +
          Number(small) * 0.24 +
          Number(band === 1 || a.forgotten) * 0.28,
      ),
      fresh,
    ];
    const scale =
      1 /
      Math.max(
        1,
        weights.reduce((a, b) => a + b, 0),
      );
    const base =
      weights.reduce((a, w, i) => a + w * values[i], 0) * scale +
      bonus +
      shift +
      quality * 0.04 +
      lang +
      luck * (0.045 + explore * 0.14) -
      penalty;
    return {
      v,
      band,
      small,
      cooling,
      base,
      luck,
      scale,
      weights,
      max: 0,
      last: 0,
      used: false,
      previous: prior.has(v.id),
    };
  });
  const selected: Row[] = [],
    items: any[] = [],
    used = [0, 0, 0, 0, 0],
    relax = new Set<number>();
  const total = mix.reduce((a, b) => a + b, 0) || 1;
  if (focus && !focused.length) relax.add(6);
  // Reserve alternatives even when the first Home load holds fewer than two pages.
  const reserve =
    !focused.length && list.length >= 12 && list.length < 2 * s.size;
  const n = Math.min(
    s.size,
    reserve ? Math.ceil(list.length / 2) : list.length,
  );
  if (n < Math.min(s.size, list.length)) relax.add(7);
  for (let i = 0; i < n; i++) {
    const recent = selected.slice(-9),
      topics = count(recent.map((x) => x.topic)),
      groups = count(recent.map((x) => x.group)),
      channels = count(recent.map((x) => x.channel));
    const deficits = mix.map((w, j) => ((i + 1) * w) / total - used[j]);
    let choice: (typeof list)[number] | undefined,
      top = -Infinity,
      bucket = 2,
      level = Infinity;
    for (const c of list) {
      if (c.used) continue;
      const { v, weights: w, scale } = c,
        t = Object.hasOwn(topics, v.topic) ? topics[v.topic] : 0,
        g = Object.hasOwn(groups, v.group) ? groups[v.group] : 0,
        ch =
          v.channel && Object.hasOwn(channels, v.channel)
            ? channels[v.channel]
            : 0;
      const same = s.near < 100 && c.max >= s.near / 100,
        adj = s.adjacent < 100 && c.last >= s.adjacent / 100,
        chOver = ch >= s.channelMax,
        topicOver =
          !focused.length && (t >= s.topicMax || g >= Math.floor(s.broad / 10));
      // Strict bit-ordered soft-cost tiers: channel (64) > topic/broad (32) > near-dup (16) > previous (8) > cooling (4) > adjacent (1).
      const cost =
        (chOver ? 64 : 0) +
        (topicOver ? 32 : 0) +
        (same ? 16 : 0) +
        (c.previous ? 8 : c.cooling ? 4 : 0) +
        (adj ? 1 : 0);
      if (cost > level) continue;
      const b = c.small && deficits[4] > deficits[c.band] ? 4 : c.band;
      const balance = Math.min(1.5, deficits[b]) * 0.17;
      const diversity = (w[3] / (1 + t + g * 0.32) + w[4] / (1 + ch)) * scale;
      const mmr = (s.mode === 2 ? 0.62 : 0.32) * div * c.max;
      const score =
        s.mode === 5
          ? c.luck
          : c.base + diversity + balance - mmr - (t * 0.065 + ch * 0.12) * div;
      if (cost < level || score > top) {
        choice = c;
        level = cost;
        top = score;
        bucket = b;
      }
    }
    if (!choice) break;
    const { v } = choice;
    choice.used = true;
    used[bucket]++;
    selected.push(v);
    if (level & 1) relax.add(1);
    if (level & 32) relax.add(2);
    if (level & 64) relax.add(3);
    if (level & 12) relax.add(4);
    if (level & 16) relax.add(5);
    const { emb, words, ...publicVideo } = v;
    items.push({
      ...publicVideo,
      title: rawById.get(v.id)!.title,
      band: bucket,
      seen: !!m.seen[v.id],
      similarity: choice.max,
      score: top,
    });
    for (const c of list)
      if (!c.used) {
        c.last = similarity(c.v, v);
        c.max = Math.max(c.max, c.last);
      }
  }
  let pairs = 0,
    sim = 0;
  selected.forEach((a, i) =>
    selected.slice(0, i).forEach((b) => {
      pairs++;
      sim += similarity(a, b);
    }),
  );
  const ids = selected.map((v) => v.id),
    overlap = ids.filter((id) => prior.has(id)).length;
  const stats = {
    before,
    after: distribution(selected),
    novelty: prior.size && ids.length ? 1 - overlap / ids.length : null,
    jaccard: prior.size
      ? overlap / new Set([...m.previous, ...ids]).size
      : null,
    unique: new Set(
      selected.map((x) => x.channel).filter((c) => c && !known.has(c)),
    ).size,
    discovery:
      items.filter((x) => !x.seen && x.band >= 1 && x.band !== 3).length /
      Math.max(1, items.length),
    repeated: items.filter((x) => x.seen).length / Math.max(1, items.length),
    similarity: pairs ? sim / pairs : null,
    model: classifier.active,
    pool: pool.length,
    ms: performance.now() - started,
    at: now,
  };
  if (ids.length) {
    m.previous = ids;
    m.priorTopics = Object.keys(stats.after.topics);
    m.rotation++;
  }
  return { items, stats, relax: [...relax] };
}
