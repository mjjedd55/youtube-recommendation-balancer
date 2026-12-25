import { labels, type Video } from "./shared.ts";
import trained from "./model.json" with { type: "json" };
export const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKC")
    .replace(/[أآإ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[\u064b-\u065fـ]/g, "")
    .replace(/(.)\1{2,}/gu, "$1$1")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
const stop = new Set(
  "at is it i of the a in on this to and vs with you for from how why what was my new video official full part episode hd عن هذا وش علي في كيف من و مع هل الي ليش بعد قبل اكثر اول جديد الجديد تجربه شرح تحدي افضل بدون كل يوم فيديو مقطع حلقه الحلقه".split(
    " ",
  ),
);
const tokens = (s: string) =>
  norm(s)
    .split(" ")
    .filter((w) => w.length > 1 && !stop.has(w));
export const unit = (a: number[]) => {
  const d = Math.hypot(...a) || 1;
  return a.map((x) => x / d);
};
export function dot(a: number[], b: number[]) {
  let d = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) d += a[i] * b[i];
  return Math.max(0, Math.min(1, d));
}
const entries = labels.map(([group, topic, , names]) => ({
  group,
  topic,
  names: names.split(",").map(norm),
}));
export function topicGroup(topic: string) {
  const low = topic.toLowerCase();
  return entries.find((x) => x.topic.toLowerCase() === low)?.group || topic;
}
export function aliases(s: string) {
  return s.split("\n").flatMap((line) => {
    const [key, list] = line.split("=");
    if (!key?.trim() || !list?.trim()) return [];
    const raw = key.trim().slice(0, 80);
    const match = entries.find(
      (x) => x.topic.toLowerCase() === raw.toLowerCase(),
    );
    const topic = match?.topic || raw;
    return [
      {
        topic,
        group: match?.group || topic,
        names: [topic, ...list.split(/[,،]/)].map(norm).filter(Boolean),
      },
    ];
  });
}
export function createClassifier(
  synonyms = "",
  use = true,
  load = () => trained,
) {
  let model: typeof trained | undefined;
  try {
    if (use) {
      const m = load();
      if (m?.centers?.length === entries.length && m.words) model = m;
    }
  } catch {}
  const centers = model?.centers.map(unit),
    rules = [...aliases(synonyms), ...entries];
  const cache = new Map<string, ReturnType<typeof compute>>();
  function compute(v: Video) {
    const title = norm(v.title),
      desc = norm(v.desc || ""),
      ch = norm(v.channel),
      words = tokens(title);
    const vec = Array(centers?.[0]?.length || 0).fill(0);
    let hits = 0,
      best = 0,
      topic = "",
      group = "";
    for (const [source, weight] of [
      [title, 1],
      [desc, 0.23],
      [ch, 0.18],
    ] as const) {
      if (model)
        for (const word of tokens(source).slice(0, 60)) {
          const dict = model.words as Record<string, number[]>;
          const w =
            dict[word] ||
            dict[word.replace(/^و?ال/, "")] ||
            dict[word.replace(/^و/, "")];
          if (!Array.isArray(w)) continue;
          hits += weight;
          for (let j = 0; j < vec.length; j++) vec[j] += weight * w[j];
        }
      const padded = " " + source + " ";
      const stripped = padded
        .replace(/ ([وبلفك])(?=[\u0621-\u064a]{4,})/gu, " ")
        .replace(/ ال(?=[\u0621-\u064a]{3,})/gu, " ");
      for (const rule of rules)
        for (const name of rule.names) {
          if (
            !padded.includes(" " + name + " ") &&
            !(
              /^\p{Script=Arabic}/u.test(name) &&
              (padded.includes(" ال" + name + " ") ||
                stripped.includes(" " + name + " "))
            )
          )
            continue;
          if (
            name === "فورت" &&
            /فورت (لاودرديل|لوردر|نوكس|وورث|نايتس|بويار|واين)/.test(source)
          )
            continue;
          const score = weight * (0.78 + Math.min(0.21, name.length * 0.017));
          if (score > best) {
            best = score;
            topic = rule.topic;
            group = rule.group;
          }
        }
    }
    const emb = unit(vec);
    if (centers && hits >= 0.8)
      centers.forEach((center, i) => {
        const score = dot(center, emb) * Math.min(0.86, 0.53 + hits * 0.115);
        if (score > Math.max(best, 0.42)) {
          best = score;
          topic = entries[i].topic;
          group = entries[i].group;
        }
      });
    return { topic, group, confidence: best, emb, words, title };
  }
  function classify(v: Video) {
    const k = JSON.stringify([v.title, v.desc, v.channel]);
    if (!cache.has(k)) {
      if (cache.size >= 4000) cache.delete(cache.keys().next().value!);
      cache.set(k, compute(v));
    }
    return { ...v, ...cache.get(k)! };
  }
  function cluster(pool: Video[]) {
    const rows = pool.map(classify),
      freq = new Map<string, number>(),
      channels = new Map<string, string[]>();
    for (const r of rows) {
      if (r.topic && r.confidence > 0.62) {
        const a = channels.get(r.channel) || [];
        a.push(r.topic);
        channels.set(r.channel, a);
      }
      for (const w of new Set(r.words)) freq.set(w, 1 + (freq.get(w) || 0));
    }
    for (const r of rows)
      if (!r.topic) {
        const c = channels.get(r.channel) || [];
        if (r.channel && c.length >= 2 && c.every((t) => t === c[0])) {
          r.topic = c[0];
          r.group = entries.find((x) => x.topic === r.topic)?.group || r.topic;
          r.confidence = 0.41;
        } else {
          const key = r.words
            .filter((w) => w.length > 2 && !/^\d+$/.test(w))
            .sort((a, b) => freq.get(b)! - freq.get(a)!)[0];
          r.topic = key || r.title.slice(0, 32) || r.id;
          r.group = r.topic;
          r.confidence = key && freq.get(key)! > 1 ? 0.32 : 0.1;
        }
      }
    return rows;
  }
  return { classify, cluster, active: !!model, clear: () => cache.clear() };
}
export type Row = ReturnType<ReturnType<typeof createClassifier>["classify"]>;
export function similarity(a: Row, b: Row) {
  if (a.title === b.title) return 1;
  let common = 0;
  for (const w of a.words) if (b.words.includes(w)) common++;
  const lex = Math.min(
    1,
    (2 * common) / Math.max(1, a.words.length + b.words.length),
  );
  return Math.max(
    lex,
    0.56 * dot(a.emb, b.emb) + 0.28 * lex + (a.topic === b.topic ? 0.16 : 0),
  );
}
