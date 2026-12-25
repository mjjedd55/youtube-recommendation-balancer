import test from "node:test";
import assert from "node:assert/strict";
import { rank, empty, feedback, learn } from "../src/engine.ts";
import { createClassifier, similarity } from "../src/classifier.ts";
import { defaults, labels, day, clean, phase } from "../src/shared.ts";
import { published } from "../src/youtube.ts";
const now = Date.UTC(2026, 11, 10);
const make = (n, topic = labels[n % labels.length][1]) => ({
  id: "v" + String(n).padStart(10, "0"),
  title:
    topic +
    " " +
    ["voyage", "new", "check", "story", "inside", "best", "guide", "talks"][
      n % 8
    ] +
    " clip " +
    n,
  channel: "Studio " + n,
  source: "Home",
});
const many = (n) => Array.from({ length: n }, (_, i) => make(i));
const mix = [
  ...Array.from({ length: 70 }, (_, i) => make(i, "Fortnite")),
  ...many(31)
    .slice(1)
    .map((v, i) => make(i + 70, labels[i + 1][1])),
];
function seed() {
  let n = 23;
  return () => (n = (n * 16807) % 2147483647) / 2147483647;
}
function run(pool, m = empty(), patch = {}) {
  return rank(
    pool,
    pool.map((x) => x.id),
    m,
    { ...defaults, ...patch },
    now,
    seed(),
  );
}
test("A · 70 Fortnite cards in 100", () => {
  const { stats, items, relax } = run(mix);
  console.log("A", JSON.stringify(stats), relax);
  assert.equal(stats.before.topics.Fortnite, 70);
  assert.ok((stats.after.topics.Fortnite || 0) <= 4);
  assert.ok(stats.after.entropy > stats.before.entropy);
  assert.equal(items.length, 20);
  for (let i = 0; i <= 10; i++) {
    const w = items.slice(i, i + 10);
    for (const x of w) {
      assert.ok(w.filter((y) => x.topic === y.topic).length <= 2);
      assert.ok(w.filter((y) => x.group === y.group).length <= 3);
    }
  }
});
test("B · single curiosity cannot overwrite established topics", () => {
  const m = empty();
  for (const t of ["Space", "History", "Robotics"])
    for (let i = 0; i < 4; i++)
      m.profile[t] = learn(m.profile[t] || {}, "play", now + i * day);
  const orig = structuredClone(m.profile);
  for (let i = 0; i < 50; i++) feedback(m, { topic: "Minecraft" }, "play", now);
  assert.equal(phase(m.profile.Minecraft, now), 6);
  assert.equal(m.profile.Minecraft.days.length, 1);
  delete m.profile.Minecraft;
  assert.deepEqual(m.profile, orig);
});
test("C · duplicate titles across channels", () => {
  const cards = many(100);
  for (let i = 0; i < 33; i++)
    cards[i].title = "How to build a walking robot with servo motors " + i;
  const r = run(cards);
  assert.ok(r.items.filter((v) => v.title.includes("walking")).length <= 1);
});
test("D · five smart refreshes", () => {
  const m = empty(),
    rows = many(250),
    results = [];
  for (let i = 0; i < 6; i++) {
    const { stats, items } = run(rows, m);
    if (i) {
      assert.ok(stats.novelty >= 0.8);
      results.push([stats.novelty, stats.jaccard]);
    }
    for (const v of items) feedback(m, v, "seen", now);
  }
  console.log("D [novelty,Jaccard]", JSON.stringify(results));
});
test("E · bilingual, mixed and semantic classification", () => {
  const c = createClassifier();
  const cases = {
    Fortnite: [
      "Fortnite",
      "فورتنايت",
      "فورت نايت",
      "فورت",
      "Fortnite Battle Royale",
      "تحديات فورتنايت",
      "السيزون الجديد في فورتنايت",
      "vbucks سكنات",
      "victory royale battle bus",
      "فووورت نايت",
      "فورتنايت ranked",
    ],
    Minecraft: [
      "minecraft",
      "ماين كرافت",
      "ماينكرافت",
      "كيف تسوي ريدستون",
      "creeper vs villagers",
    ],
    History: [
      "ancient Rome",
      "تاريخ الحضارات",
      "حضارات قديمة",
      "medieval empire",
    ],
    Robotics: ["walking robots", "روبوت يمشي", "servo gripper actuators"],
    Space: ["ناسا", "تلسكوب الفضاء", "moon planets stars", "كواكب مجرة"],
    Electronics: [
      "دائرة اردوينو",
      "transistor circuits",
      "تجربتي مع الرازبري باي",
    ],
    "Game development": ["صنعت لعبة", "Unity بالعربي", "devlog shaders"],
    "Resident Evil": ["ريزي 4", "resident evil 7"],
    "Gaming documentaries": ["gaming documentary", "وثائقي ألعاب"],
    Music: ["كيف اعزف قيتار", "piano cover"],
    Cinema: ["تحليل فيلم", "behind a movie"],
    Physics: ["الجاذبية والطاقة", "quantum particles"],
  };
  let n = 0,
    ok = 0;
  for (const [topic, examples] of Object.entries(cases))
    for (const title of examples) {
      const r = c.classify({ ...make(0), title });
      n++;
      if (r.topic === topic) ok++;
      else console.log("miss", title, r.topic);
    }
  console.log("E", ok, "/", n);
  assert.ok(ok / n > 0.84);
  assert.equal(c.classify(make(1, "جربت بفورتنايت")).topic, "Fortnite");
  assert.notEqual(
    c.classify({ ...make(0), title: "رحلة إلى فورت نوكس" }).topic,
    "Fortnite",
  );
});
test("F · cold start, no fabricated candidates", () => {
  const rows = many(70),
    r = run(rows);
  assert.equal(r.stats.novelty, null);
  assert.equal(r.items.length, 20);
  assert.ok(r.items.every((x) => rows.some((y) => x.id === y.id)));
  assert.deepEqual(run([]).items, []);
});
test("G · scarce candidates relax soft caps, hard blocks stay", () => {
  const rows = many(12).map((v) => ({
    ...v,
    channel: "One",
    title: "Fortnite",
  }));
  const m = empty();
  m.hidden = [rows[2].id];
  rows[0].watched = true;
  const r = run(rows, m);
  assert.equal(r.items.length, 10);
  assert.ok(r.relax.length);
  m.blocked = ["One"];
  assert.equal(run(rows, m).items.length, 0);
});
test("H · failed model load and alias rules", () => {
  const c = createClassifier("Fortnite = fnbr", true, () => {
    throw Error("fail");
  });
  assert.equal(c.active, false);
  assert.equal(c.classify(make(1, "fnbr")).topic, "Fortnite");
  assert.equal(c.classify(make(1, "ماين كرافت")).topic, "Minecraft");
});
test("K · explicit focus supersedes category cap", () => {
  const r = run(mix, empty(), { mode: 4, focus: "فورت نايت" });
  assert.equal(r.items.length, 20);
  assert.ok(r.items.every((v) => v.topic === "Fortnite"));
});
test("profile, mute, watched, expiry and settings normalization", () => {
  const m = empty(),
    v = { ...make(1), topic: "Minecraft" };
  for (const action of ["more", "less", "too", "curious", "mute1", "mute7"])
    feedback(m, v, action, now);
  assert.equal(phase(m.profile.Minecraft, now), 0);
  assert.equal(run([v], m).items.length, 0);
  feedback(m, v, "watched", now);
  m.profile = {};
  assert.equal(run([v], m).items.length, 0);
  assert.equal(run([v], m, { watched: false }).items.length, 1);
  assert.equal(clean({ mode: 400, size: -2 }).size, 5);
  assert.ok(published("منذ ٣ أيام") < Date.now() - day * 2);
});
test("Arabic singular/dual/plural dates, compound prefixes, short focus boundaries and cost tiers", () => {
  const tNow = Date.now();
  // Singular, dual, plural Arabic dates
  assert.ok(published("قبل ساعة") < tNow - 30 * 60_000);
  assert.ok(published("قبل ساعتين") < tNow - 90 * 60_000);
  assert.ok(published("قبل يومين") < tNow - day * 1.5);
  assert.ok(published("قبل أسبوعين") < tNow - day * 12);
  assert.ok(published("قبل شهرين") < tNow - day * 50);
  assert.ok(published("قبل سنتين") < tNow - day * 700);
  assert.ok(published("قبل ٥ دقائق") < tNow - 4 * 60_000);
  assert.equal(published("days without number"), undefined);

  // Compound Arabic prefix & case-insensitive alias group
  const c = createClassifier("fortnite = fnbr", true);
  assert.equal(c.classify({ ...make(1), title: "تعلم بالبرمجة من الصفر" }).topic, "Programming");
  assert.equal(c.classify({ ...make(2), title: "fnbr highlights" }).group, "Gaming");

  // Short focus term "AI" should NOT match "paint" or "train"
  const pool = [
    { ...make(1), title: "How to paint a sunset landscape", channel: "Artist 1" },
    { ...make(2), title: "Fastest train in Japan", channel: "Rail 1" },
    { ...make(3), title: "New AI model explained", channel: "Tech 1" },
  ];
  const focused = run(pool, empty(), { focus: "AI" });
  assert.equal(focused.items.length, 1);
  assert.equal(focused.items[0].id, pool[2].id);

  // Negative phase expires after 15 days
  const negProfile = { weight: 80, negative: now - 20 * day, last: now - day };
  assert.equal(phase(negProfile, now), 5);
  assert.equal(phase({ ...negProfile, negative: now - day }, now), 2);

  // New merged config fields sanitize cleanly
  const cfg = clean({ debug: true, sidebar: false, apiBudget: 50000 });
  assert.equal(cfg.debug, true);
  assert.equal(cfg.sidebar, false);
  assert.equal(cfg.apiBudget, 10000);
});
test("modes and weighted personalization", () => {
  const m = empty();
  m.profile.History = { pin: true };
  const results = new Set();
  for (let i = 0; i < 7; i++) {
    const r = run(many(110), structuredClone(m), {
      mode: i,
      mix: i === 6 ? [0, 100, 0, 0, 0] : defaults.mix,
    });
    results.add(r.items.map((v) => v.id).join());
  }
  console.log("distinct mode sequences", results.size);
  assert.ok(results.size >= 5);
});
test("reserve candidates on a small first visit", () => {
  const rows = many(20),
    m = empty();
  const first = run(rows, m),
    second = run(rows, m);
  assert.equal(first.items.length, 10);
  assert.ok(first.relax.includes(7));
  assert.ok(second.stats.novelty >= 0.8);
});
test("separate cooldowns and deliberate negatives", () => {
  const rows = many(80),
    m = empty();
  for (const v of rows.slice(0, 35)) {
    feedback(m, { ...v, topic: "Old" }, "seen", now - day * 4);
    feedback(m, { ...v, topic: "Old" }, "seen", now - day * 4);
  }
  assert.ok(run(rows, m).items.every((x) => !m.seen[x.id]));
  const p = learn({}, "curious", now);
  assert.deepEqual(learn(p, "play", now + day), p);
});
test("bounded performance sample", () => {
  const c = createClassifier(),
    pool = many(1500),
    m = empty(),
    times = [];
  for (let i = 0; i < 8; i++)
    times.push(
      rank(
        pool,
        pool.slice(0, 100).map((x) => x.id),
        m,
        defaults,
        now,
        seed(),
        c,
      ).stats.ms,
    );
  console.log(
    "timings ms",
    JSON.stringify(times),
    "node peak RSS KiB",
    process.resourceUsage().maxRSS,
    "heap used",
    process.memoryUsage().heapUsed,
  );
});
