import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  type Config,
  type Interest,
  arabic,
  tr,
  label,
  modes,
  rpc,
  phase,
  limits,
  labels,
  clean,
  day,
} from "./shared.ts";
import "./app.css";
const popup = document.body.id === "popup";
const pct = (x?: number) => (x == null ? "—" : Math.round(100 * x) + "%");
function Range({ title, value, onSet, min = 0, max = 100, unit = "%" }: any) {
  const [n, set] = useState(value),
    timer = useRef(0);
  useEffect(() => set(value), [value]);
  return (
    <label className="range">
      <span>
        {title}
        <strong>
          {n}
          {unit}
        </strong>
      </span>
      <input
        type="range"
        aria-label={title}
        min={min}
        max={max}
        value={n}
        onChange={(e) => {
          const v = +e.target.value;
          set(v);
          clearTimeout(timer.current);
          timer.current = window.setTimeout(async () => {
            const ok = await onSet(v);
            if (ok === false) set(value);
          }, 180);
        }}
      />
    </label>
  );
}
function App() {
  const [s, config] = useState<Config>(),
    [d, data] = useState<any>({}),
    [page, go] = useState(0),
    [notice, tell] = useState(""),
    [presets, save] = useState<Record<string, Config>>({}),
    [busy, setBusy] = useState(false);
  const note = useRef(0);
  function show(msg: string) {
    tell(msg);
    clearTimeout(note.current);
    note.current = window.setTimeout(() => tell(""), 4200);
  }
  async function load() {
    try {
      const [cfg, state, p] = await Promise.all([
        rpc("settings"),
        rpc("get"),
        chrome.storage.local.get("presets"),
      ]);
      config(cfg);
      data(state);
      save(p.presets || {});
    } catch (e) {
      tell(String(e));
    }
  }
  useEffect(() => {
    load();
    const listener = (changes: any) => {
      if (
        changes.cfg ||
        changes.revision ||
        changes.presets ||
        changes.statsTime
      )
        load();
    };
    chrome.storage.onChanged.addListener(listener);
    return () => chrome.storage.onChanged.removeListener(listener);
  }, []);
  const ar = s ? arabic(s) : false;
  useEffect(() => {
    if (!s) return;
    document.documentElement.dir = ar ? "rtl" : "ltr";
    document.documentElement.lang = ar ? "ar" : "en";
    document.documentElement.className = s.theme;
  }, [ar, s?.theme]);
  if (!s) return <main>{notice || "Nawwe…"}</main>;
  const t = tr(ar),
    stats = d.stats;
  const update = (patch: Partial<Config>) =>
    rpc("configure", { patch })
      .then(config)
      .catch((e) => show(String(e)));
  const change = (topic: string, patch: Interest = {}, remove = false) =>
    rpc("profile", { topic, patch, remove }).catch((e) => show(String(e)));
  const pages = [
    t("Overview", "نظرة عامة"),
    t("Interests", "الاهتمامات"),
    t("Ranking", "الترتيب"),
    t("Discovery", "الاكتشاف"),
    t("Preferences", "التفضيلات"),
    t("Privacy", "الخصوصية"),
  ];
  const hints = [
    t(
      "How your last selection changed.",
      "كيف تغيّرت آخر مجموعة من الاقتراحات.",
    ),
    t("Keep your favorites in reach.", "خلّ اهتماماتك المفضلة قريبة."),
    t("Balance relevance and variety.", "وازن بين اهتماماتك والتنوّع."),
    t("Choose what to explore next.", "اختر وش تبي تكتشف."),
    t(
      "Appearance, languages and saved setups.",
      "المظهر واللغات وإعداداتك المحفوظة.",
    ),
    t("Your profile stays in this browser.", "بياناتك تبقى في هذا المتصفح."),
  ];
  const toggle = (
    key: "enabled" | "learn" | "model" | "watched" | "debug" | "sidebar",
    title: string,
  ) => (
    <label className="row">
      {title}
      <input
        role="switch"
        type="checkbox"
        checked={s[key]}
        onChange={(e) => update({ [key]: e.target.checked })}
      />
    </label>
  );
  const range = (key: keyof Config, title: string, unit = "%") => (
    <Range
      key={key}
      title={title}
      value={s[key]}
      min={limits[key]?.[0]}
      max={limits[key]?.[1]}
      unit={unit}
      onSet={(v: number) => update({ [key]: v })}
    />
  );
  const select = (
    key: "theme" | "ui" | "language",
    title: string,
    options: string[],
    names: string[],
  ) => (
    <label className="row">
      {title}
      <select
        value={s[key]}
        onChange={(e) => update({ [key]: e.target.value })}
      >
        {options.map((x, i) => (
          <option key={x} value={x}>
            {names[i]}
          </option>
        ))}
      </select>
    </label>
  );
  const brand = (
    <div className="brand">
      <img src="/48.png" width="36" height="36" alt="" />
      {t("Nawwe", "نوّع")}
      <small>2.0</small>
    </div>
  );
  const mode = (
    <label className="row">
      {t("Mode", "الوضع")}
      <select
        value={s.mode}
        onChange={(e) => update({ mode: +e.target.value })}
      >
        {modes.map((x, i) => (
          <option key={i} value={i}>
            {x[+ar]}
          </option>
        ))}
      </select>
    </label>
  );
  const quick = (
    <>
      {mode}
      {range("diversity", t("Diversity", "التنوّع"))}
      {range("surprise", t("Surprise level", "المفاجأة"))}
      {range("recent", t("Recent influence", "تأثير المشاهدات الأخيرة"))}
    </>
  );
  const metric = (title: string, n: string | number, description?: string) => (
    <div className="metric">
      <small>{title}</small>
      <b dir="ltr">{n}</b>
      {description && <p>{description}</p>}
    </div>
  );
  const top = (
    <div className="metrics">
      {metric(t("Diversity", "التنوّع"), pct(stats?.after.entropy))}
      {metric(t("Refresh novelty", "تجديد المقاطع"), pct(stats?.novelty))}
      {metric(t("In pool", "المخزون"), d.total ?? 0)}
    </div>
  );
  const toast = notice && (
    <div role="status" className="toast">
      {notice}
    </div>
  );
  const badge = (
    <div className="badge">
      <i />{" "}
      {d.model
        ? t("Local · Bilingual LSA", "محلي · تحليل دلالي ثنائي اللغة")
        : t("Local · Rules only", "محلي · قواعد فقط")}
    </div>
  );
  if (popup)
    return (
      <div className="mini">
        <header>
          {brand}
          {toggle("enabled", t("Enabled", "التفعيل"))}
        </header>
        {top}
        <section>{quick}</section>
        <button
          className="primary full"
          disabled={busy || !s.enabled}
          onClick={async () => {
            setBusy(true);
            try {
              const r = await rpc("refresh");
              show(
                r.ok
                  ? t("Feed refreshed", "تم التحديث")
                  : t("Open YouTube Home first", "افتح رئيسية يوتيوب أولًا"),
              );
              await load();
            } finally {
              setBusy(false);
            }
          }}
        >
          ↻　{t("Refresh recommendations", "تحديث الاقتراحات")}
        </button>
        <button className="full plain" onClick={() => rpc("open")}>
          {t("Open dashboard", "لوحة التحكم")} ↗
        </button>
        {toast}
      </div>
    );
  const dist = (x: any) => Object.keys(x?.topics || {}).length;
  const rows = stats
    ? [
        ...new Set([
          ...Object.keys(stats.before.topics),
          ...Object.keys(stats.after.topics),
        ]),
      ].sort(
        (a, b) =>
          Math.max(stats.before.topics[b] || 0, stats.after.topics[b] || 0) -
          Math.max(stats.before.topics[a] || 0, stats.after.topics[a] || 0),
      )
    : [];
  const overview = (
    <>
      {top}
      {!stats ? (
        <section className="empty">
          <h2>
            {t("Your first mix starts on YouTube", "ابدأ من رئيسية يوتيوب")}
          </h2>
          <p>
            {t(
              "Open Home to build your first local selection and see its breakdown here.",
              "افتح الصفحة الرئيسية عشان تظهر إحصائيات أول مجموعة هنا.",
            )}
          </p>
          <a href="https://www.youtube.com/" target="_blank" rel="noreferrer">
            YouTube ↗
          </a>
        </section>
      ) : (
        <>
          <section>
            <h2>{t("Topic balance", "توزيع المواضيع")}</h2>
            <p>
              {t(
                "Most recommended first. A dot marks an original share above your topic limit.",
                "الأكثر اقتراحًا أولًا. النقطة تدل على تجاوز الحد في القائمة الأصلية.",
              )}
            </p>
            <div className="legend">
              <span>● YouTube ({stats.before.n})</span>
              <span>
                ● {t("Nawwe", "نوّع")} ({stats.after.n})
              </span>
            </div>
            <div className="chart">
              {rows.map((k) => {
                const a = (stats.before.topics[k] || 0) / (stats.before.n || 1),
                  b = (stats.after.topics[k] || 0) / (stats.after.n || 1);
                return (
                  <div className="bars" key={k}>
                    <span>
                      {a > s.topicMax / 10 ? "● " : ""}
                      {label(k, ar)}
                    </span>
                    <div>
                      <i style={{ width: pct(a) }} />
                      <i style={{ width: pct(b) }} />
                    </div>
                    <small dir="ltr">
                      {pct(a)} → {pct(b)}
                    </small>
                  </div>
                );
              })}
            </div>
            <p>
              {t(
                "Diversity uses normalized Shannon entropy. Higher means more topics with a more even split.",
                "التنوّع محسوب بإنتروبيا شانون المعيارية. يرتفع مع تعدد المواضيع وتوازن حصصها.",
              )}{" "}
              {pct(stats.before.entropy)} → {pct(stats.after.entropy)}
            </p>
          </section>
          <div className="metrics grid">
            {metric(
              t("Topics", "المواضيع"),
              dist(stats.before) + " → " + dist(stats.after),
              t("Distinct labels", "عدد التصنيفات المختلفة"),
            )}
            {metric(
              t("Top channel", "أكبر قناة"),
              pct(stats.before.channel) + " → " + pct(stats.after.channel),
              t("Largest share by one channel", "أعلى حصة لقناة واحدة"),
            )}
            {metric(
              t("Creators", "القنوات"),
              stats.after.creators,
              t("Different channel names", "أسماء قنوات مختلفة"),
            )}
            {metric(
              t("New creators", "قنوات جديدة"),
              stats.unique,
              t("Absent from local exposures", "لم تظهر في السجل المحلي"),
            )}
            {metric(
              t("Repetition", "التكرار"),
              pct(stats.repeated),
              t("Cards previously visible", "بطاقات ظهرت لك سابقًا"),
            )}
            {metric(
              t("Discovery", "الاكتشاف"),
              pct(stats.discovery),
              t(
                "Unseen related, exploratory or creator slots",
                "اقتراحات جديدة مرتبطة أو استكشافية أو لقنوات غير مألوفة",
              ),
            )}
            {metric(
              t("Similarity", "التشابه"),
              pct(stats.similarity),
              t(
                "Mean pair similarity across titles",
                "متوسط التشابه بين أزواج العناوين",
              ),
            )}
            {metric(
              t("Overlap", "التداخل"),
              pct(stats.jaccard),
              t(
                "Shared IDs divided by the union",
                "المشترك بين التحديثين من إجمالي المعرّفات الفريدة",
              ),
            )}
            {metric(
              t("Ranking time", "وقت الترتيب"),
              stats.ms.toFixed(1) + " ms",
              new Date(stats.at).toLocaleString(),
            )}
          </div>
          <p>
            {t(
              "Refresh novelty counts cards missing from the preceding selection. A dash means there is no comparison yet.",
              "التجديد هو نسبة المقاطع الغائبة عن المجموعة السابقة. الشرطة تعني عدم توفّر مقارنة.",
            )}
          </p>
        </>
      )}
      <section>
        <h2>{t("Forgotten interests", "اهتمامات قديمة")}</h2>
        {Object.keys(d.profile)
          .filter((k) => phase(d.profile[k]) === 4)
          .map((x) => label(x, ar))
          .join(" · ") || "—"}
      </section>
    </>
  );
  const status = [
    t("Muted", "مكتوم"),
    t("Pinned", "مثبّت"),
    t("Less often", "أقل تكرارًا"),
    t("Curiosity", "فضول"),
    t("Forgotten", "قديم"),
    t("Long-term", "طويل المدى"),
    t("Recent", "حديث"),
    t("Unconfirmed", "غير مؤكد"),
  ];
  const interest = (
    <>
      <section>
        <h2>{t("My topics", "مواضيعي")}</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const field = e.currentTarget.elements.namedItem(
              "topic",
            ) as HTMLInputElement;
            const val = field.value.trim();
            if (val) {
              const low = val.toLowerCase();
              const canonical =
                labels.find(
                  ([, en, arName]) =>
                    en.toLowerCase() === low || arName.toLowerCase() === low,
                )?.[1] || val;
              change(canonical, {
                pin: true,
                last: Date.now(),
              });
            }
            field.value = "";
          }}
        >
          <input
            name="topic"
            placeholder={t("Pin a topic", "ثبّت موضوعًا")}
            maxLength={80}
            list="topics"
            required
          />
          <button className="primary">{t("Pin", "تثبيت")}</button>
        </form>
        <p>
          {t(
            "A single playback stays recent. Three distinct days can establish a long-term interest.",
            "المشاهدة الواحدة اهتمام حديث. المشاهدة في ثلاثة أيام مختلفة قد تجعله اهتمامًا طويل المدى.",
          )}
        </p>
        {Object.keys(d.profile).map((k) => {
          const v = d.profile[k];
          return (
            <div className="entry" key={k}>
              <h3>
                {label(k, ar)}{" "}
                <small>
                  {status[phase(v)]} · {v.days?.length || 0} {t("days", "أيام")}
                </small>
              </h3>
              <Range
                title={t("Weight", "الوزن")}
                value={v.weight ?? Math.round((v.passive || 0) * 100)}
                onSet={(weight: number) =>
                  change(k, { weight, last: Date.now(), negative: 0 })
                }
              />
              <div className="flex">
                <button onClick={() => change(k, { pin: !v.pin })}>
                  {v.pin ? t("Unpin", "إلغاء التثبيت") : t("Pin", "تثبيت")}
                </button>
                <button
                  onClick={() =>
                    change(k, {
                      mute: v.mute > Date.now() ? 0 : Date.now() + day,
                    })
                  }
                >
                  {v.mute > Date.now()
                    ? t("Unmute", "إلغاء الكتم")
                    : t("Mute 24h", "كتم يوم")}
                </button>
                <button
                  onClick={() =>
                    change(k, {
                      curious:
                        v.curious > Date.now() ? 0 : Date.now() + 7 * day,
                    })
                  }
                >
                  {v.curious > Date.now()
                    ? t("End curiosity", "إنهاء الفضول")
                    : t("Just curious", "مجرد فضول")}
                </button>
                <button onClick={() => change(k, {}, true)}>
                  {t("Remove", "حذف")}
                </button>
              </div>
            </div>
          );
        })}
      </section>
      <section>
        <h2>{t("Saved videos", "المقاطع المحفوظة")}</h2>
        {!(d.saved || []).length
          ? "—"
          : (d.saved || []).map((v: any) => (
              <div key={"s:" + v.id} className="row">
                <a
                  href={"https://www.youtube.com/watch?v=" + v.id}
                  target="_blank"
                  rel="noreferrer"
                >
                  {v.title}
                </a>
                <button
                  onClick={() =>
                    rpc("unsave", { id: v.id }).catch((e) => show(String(e)))
                  }
                >
                  {t("Remove", "حذف")}
                </button>
              </div>
            ))}
      </section>
      <section>
        <h2>{t("Hidden channels & videos", "القنوات والمقاطع المخفية")}</h2>
        {[...(d.blocked || []), ...(d.hidden || [])].length === 0
          ? "—"
          : [true, false].map((channel) =>
              (channel ? d.blocked || [] : d.hidden || []).map(
                (value: string) => (
                  <div key={(channel ? "c:" : "v:") + value} className="row">
                    <span>
                      <small>
                        {channel ? t("Channel", "قناة") : t("Video", "مقطع")} ·{" "}
                      </small>
                      {value}
                    </span>
                    <button
                      onClick={() =>
                        rpc("unblock", { value, channel }).catch((e) =>
                          show(String(e)),
                        )
                      }
                    >
                      {t("Restore", "استعادة")}
                    </button>
                  </div>
                ),
              ),
            )}
      </section>
    </>
  );
  const sliders = (key: "weights" | "mix", names: string[]) => {
    const sum = s[key].reduce((a, b) => a + b, 0);
    return names.map((name, i) => (
      <Range
        key={i}
        title={name + " · " + pct(s[key][i] / sum)}
        value={s[key][i]}
        unit=""
        onSet={async (v: number) => {
          const a = [...(await rpc("settings"))[key]];
          a[i] = v;
          if (a.some(Boolean)) {
            await update({ [key]: a, mode: 6 });
            return true;
          }
          show(t("Keep one weight above zero", "اختر وزنًا واحدًا على الأقل"));
          return false;
        }}
      />
    ));
  };
  const ranking = (
    <>
      <section>{quick}</section>
      <section>
        <h2>{t("Scoring weights", "أوزان التقييم")}</h2>
        <p>
          {t(
            "Relative weights normalize automatically. Editing activates Custom.",
            "الأوزان النسبية تُحسب تلقائيًا. التعديل يفعّل الوضع المخصّص.",
          )}
        </p>
        {sliders(
          "weights",
          ar
            ? [
                "اهتمامات قديمة",
                "اهتمامات حديثة",
                "الجِدّة",
                "تنوع المواضيع",
                "تنوع القنوات",
                "المفاجأة",
                "حداثة النشر",
              ]
            : [
                "Long-term",
                "Recent",
                "Novelty",
                "Topic diversity",
                "Channel diversity",
                "Serendipity",
                "Freshness",
              ],
        )}
      </section>
      <section>
        <h2>{t("Repetition limits", "حدود التكرار")}</h2>
        {range("topicMax", t("Per topic", "للموضوع"), " / 10")}
        {range("channelMax", t("Per channel", "للقناة"), " / 10")}
        {range("broad", t("Broad category", "التصنيف العام"))}
        {range("near", t("Near-duplicate threshold", "حد النسخ المتشابهة"))}
        {range(
          "adjacent",
          t("Adjacent similarity threshold", "حد التشابه المتجاور"),
        )}
        <p>
          {t(
            "100% disables a similarity restriction. Category limits round down per ten.",
            "١٠٠٪ تعطل قيد التشابه. حد الفئة يُقرّب للأسفل لكل عشرة.",
          )}
        </p>
        {range("cooldown", t("Displayed", "سبق عرضه"), " h")}
        {range("repeat", t("Repeated", "متكرر"), " h")}
        {range("topicHours", t("Topic cooldown", "تهدئة الموضوع"), " h")}
        {toggle("watched", t("Hide watched videos", "إخفاء المقاطع المشاهدة"))}
      </section>
    </>
  );
  const discovery = (
    <>
      <section>
        <h2>{t("Target mix", "توزيع الاقتراحات")}</h2>
        <p>
          {t(
            "Targets adapt to available videos. Edits activate Custom.",
            "النسب تتكيف مع المقاطع المتاحة. التعديل يفعّل الوضع المخصّص.",
          )}
        </p>
        {sliders(
          "mix",
          ar
            ? [
                "مألوف",
                "مواضيع قريبة",
                "اكتشاف جديد",
                "اهتمامات قديمة",
                "قنوات جديدة أو مشاهدات أقل",
              ]
            : [
                "Established",
                "Related",
                "New",
                "Forgotten",
                "New or lower-view creators",
              ],
        )}
        {range(
          "size",
          t("Maximum cards per selection", "أقصى عدد مقاطع في المجموعة"),
          "",
        )}
      </section>
      <section>
        <h2>{t("Focus on one topic", "ركّز على موضوع واحد")}</h2>
        <p>
          {t(
            "Matches only, if available. Clear the field to return to variety.",
            "يعرض المطابق فقط عند توفره. امسح الحقل للعودة للتنوّع.",
          )}
        </p>
        <form
          key={s.focus}
          onSubmit={async (e) => {
            e.preventDefault();
            await update({
              focus: String(new FormData(e.currentTarget).get("focus")).trim(),
            });
            show(t("Applied", "تم التطبيق"));
          }}
        >
          <input
            name="focus"
            list="topics"
            defaultValue={s.focus}
            placeholder="Fortnite"
          />
          <button>{t("Apply", "تطبيق")}</button>
        </form>
        <h3>{t("Topics to explore locally", "مواضيع للاستكشاف محليًا")}</h3>
        <div className="flex">
          {labels.map(([, name]) => (
            <button
              key={name}
              aria-pressed={s.interests.includes(name)}
              onClick={() =>
                update({
                  interests: s.interests.includes(name)
                    ? s.interests.filter((x) => x !== name)
                    : [...s.interests, name],
                })
              }
            >
              {label(name, ar)}
            </button>
          ))}
        </div>
        <h3>{t("Topic aliases", "مرادفات المواضيع")}</h3>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await update({
              synonyms: String(new FormData(e.currentTarget).get("synonyms")),
            });
            show(t("Saved", "تم الحفظ"));
          }}
        >
          <textarea
            name="synonyms"
            maxLength={3000}
            key={s.synonyms}
            defaultValue={s.synonyms}
            placeholder="Fortnite = FNBR, فورتنايت"
          />
          <button>{t("Save", "حفظ")}</button>
        </form>
      </section>
      <section>
        <h2>{t("Optional sources", "مصادر اختيارية")}</h2>
        <p>
          {t(
            "Only on request. RSS sends the public channel ID to YouTube. API sends your topic and key to Google, uses quota (100 units/search, cached 30 min) and never saves the key. No cookies. Wait 10 seconds between requests.",
            "عند طلبك فقط. يرسل RSS معرّف القناة العام ليوتيوب. البحث يرسل الموضوع والمفتاح إلى Google ويستهلك حصتك (١٠٠ وحدة لكل بحث مع تخزين مؤقت ٣٠ دقيقة) دون حفظ المفتاح أو إرسال ملفات الارتباط. انتظر ١٠ ثوانٍ بين الطلبات.",
          )}
        </p>
        <p>
          {t("Today's API quota used: ", "استهلاك الحصة اليومي: ")}
          <strong dir="ltr">
            {d.quota?.used ?? 0} / {s.apiBudget}
          </strong>
        </p>
        {range(
          "apiBudget",
          t("Daily API quota budget", "حد الحصة اليومي لـ API"),
          "",
        )}
        {["rss", "api"].map((kind) => (
          <form
            key={kind}
            onSubmit={async (e) => {
              e.preventDefault();
              const f = e.currentTarget,
                values = new FormData(f);
              try {
                if (
                  kind === "api" &&
                  !(await chrome.permissions.request({
                    origins: ["https://www.googleapis.com/*"],
                  }))
                )
                  return show(t("Permission denied", "لم يُمنح الإذن"));
                setBusy(true);
                const r = await rpc("source", {
                  kind,
                  query: String(values.get("q")).trim(),
                  key: values.get("key"),
                });
                show(t("In pool: ", "في المخزون ") + r.added);
                f.reset();
              } catch (err) {
                show(
                  t("Source unavailable · ", "المصدر غير متاح · ") +
                    String(err),
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            <input
              name="q"
              required
              placeholder={
                kind === "rss"
                  ? "UC… (Channel ID)"
                  : t("Discovery topic", "موضوع البحث")
              }
            />
            {kind === "api" && (
              <input
                name="key"
                type="password"
                autoComplete="off"
                required
                placeholder="YouTube Data API key"
              />
            )}
            <button disabled={busy || !s.enabled}>
              {kind === "rss" ? "+ RSS" : "+ API"}
            </button>
          </form>
        ))}
      </section>
    </>
  );
  const prefs = (
    <>
      <section>
        {select(
          "ui",
          t("Interface", "الواجهة"),
          ["auto", "en", "ar"],
          [t("System", "النظام"), "English", "العربية"],
        )}
        {select(
          "theme",
          t("Theme", "المظهر"),
          ["auto", "light", "dark"],
          ar ? ["تلقائي", "فاتح", "داكن"] : ["Auto", "Light", "Dark"],
        )}
        {select(
          "language",
          t("Prefer titles in", "تفضيل لغة العناوين"),
          ["any", "en", "ar"],
          [t("Any", "الكل"), "English", "العربية"],
        )}
        {toggle(
          "sidebar",
          t("Balance Watch sidebar", "موازنة المقترحات الجانبية"),
        )}
        {toggle(
          "debug",
          t("Show scoring debug badge", "إظهار شارة تفاصيل التقييم"),
        )}
      </section>
      <section>
        <h2>{t("Custom presets", "إعدادات محفوظة")}</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const n = String(new FormData(e.currentTarget).get("name")).trim();
            if (n && !Object.hasOwn(Object.prototype, n))
              chrome.storage.local.set({ presets: { ...presets, [n]: s } });
            e.currentTarget.reset();
          }}
        >
          <input
            name="name"
            maxLength={36}
            required
            placeholder={t("Preset name", "اسم الإعداد")}
          />
          <button>{t("Save", "حفظ")}</button>
        </form>
        {Object.keys(presets).map((n) => (
          <div className="row" key={n}>
            {n}
            <span>
              <button onClick={() => update(clean(presets[n]))}>
                {t("Apply", "تطبيق")}
              </button>{" "}
              <button
                onClick={() => {
                  const a = { ...presets };
                  delete a[n];
                  chrome.storage.local.set({ presets: a });
                }}
              >
                {t("Delete", "حذف")}
              </button>
            </span>
          </div>
        ))}
      </section>
      <section>
        <h2>{t("Transfer settings", "نقل الإعدادات")}</h2>
        <p>
          {t(
            "Excludes history, feedback and keys.",
            "لا يشمل السجل أو التقييمات أو المفاتيح.",
          )}
        </p>
        <div className="flex">
          <button
            onClick={() => {
              const a = document.createElement("a");
              a.href = URL.createObjectURL(
                new Blob(
                  [
                    JSON.stringify(
                      { version: 2, settings: s, presets },
                      null,
                      2,
                    ),
                  ],
                  { type: "application/json" },
                ),
              );
              a.download = "Nawwe-settings.json";
              a.click();
              setTimeout(() => URL.revokeObjectURL(a.href), 2000);
            }}
          >
            {t("Export", "تصدير")}
          </button>
          <label className="file">
            {t("Import", "استيراد")}
            <input
              type="file"
              accept=".json"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                try {
                  if (f.size > 500000) throw Error();
                  const o = JSON.parse(await f.text());
                  if (o.version !== 2 || !o.settings) throw Error();
                  await update(clean(o.settings));
                  const rawPresets =
                    o.presets &&
                    typeof o.presets === "object" &&
                    !Array.isArray(o.presets)
                      ? o.presets
                      : {};
                  await chrome.storage.local.set({
                    presets: Object.fromEntries(
                      Object.entries(rawPresets)
                        .filter(([n]) => n && !Object.hasOwn(Object.prototype, n))
                        .slice(0, 80)
                        .map(([n, v]) => [n, clean(v as Config)]),
                    ),
                  });
                  show(t("Imported", "تم الاستيراد"));
                } catch {
                  show(t("Invalid settings", "ملف غير صالح"));
                } finally {
                  e.target.value = "";
                }
              }}
            />
          </label>
        </div>
      </section>
    </>
  );
  const privacy = (
    <>
      <section>
        {toggle("learn", t("Learn from playback", "التعلّم من التشغيل"))}
        {toggle("model", t("Local semantic model", "النموذج الدلالي المحلي"))}
        {range(
          "retention",
          t("Behavior retention", "حفظ سجل السلوك"),
          t(" days", " يوم"),
        )}
        {range("limit", t("Max stored videos", "حد المقاطع المحفوظة"), "")}
        <p>
          {t(
            "Storage holds preferences and local history. A hidden extension document runs ranking and parses requested feeds. Access to YouTube reads visible cards and playback progress. No searches, account actions or telemetry. Metadata expires within 29 days.",
            "التخزين يحفظ الإعدادات والسجل محليًا. صفحة إضافة مخفية ترتّب المقاطع وتحلل المصادر المطلوبة. الوصول ليوتيوب يقرأ البطاقات والتشغيل. لا نجمع عمليات البحث ولا نعدّل حسابك ولا نرسل إحصائيات. تنتهي صلاحية بيانات المقاطع خلال ٢٩ يومًا.",
          )}
        </p>
        {badge}
      </section>
      <section>
        <h2>{t("Reset local data", "تصفير البيانات المحلية")}</h2>
        <div className="flex">
          {["profile", "history", "blocks", "all"].map((part, i) => (
            <button
              key={part}
              className={i === 3 ? "danger" : ""}
              onClick={async () => {
                if (
                  confirm(
                    i === 3
                      ? t(
                          "Erase all Nawwe data and disable it?",
                          "مسح كل البيانات وتعطيل الإضافة؟",
                        )
                      : t("Reset this section?", "تصفير هذا القسم؟"),
                  )
                ) {
                  await rpc(i === 3 ? "clear" : "reset", { part });
                  await load();
                  show(t("Cleared", "تم المسح"));
                }
              }}
            >
              {
                (ar
                  ? [
                      "الاهتمامات",
                      "السجل والمخزون",
                      "المحظورات",
                      "مسح الكل والتعطيل",
                    ]
                  : [
                      "Interests",
                      "History & pool",
                      "Blocks",
                      "Clear all & disable",
                    ])[i]
              }
            </button>
          ))}
        </div>
      </section>
    </>
  );
  return (
    <div className="layout">
      <nav>
        {brand}
        <div>
          {pages.map((p, i) => (
            <button
              key={i}
              aria-current={page === i ? "page" : undefined}
              onClick={() => {
                go(i);
                window.scrollTo(0, 0);
              }}
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinejoin="round"
                strokeLinecap="round"
              >
                <path
                  d={
                    [
                      "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
                      "M12 21 3 12C-3 4 7 0 12 7 17 0 27 4 21 12Z",
                      "M4 5h16M4 12h16M4 19h16M8 3v4M16 10v4M9 17v4",
                      "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M8 16l2-6 6-2-2 6z",
                      "M4 3v18M12 3v18M20 3v18M2 8h4M10 16h4M18 6h4",
                      "M12 2l9 4v6q0 6-9 10-9-4-9-10V6z M8 12l3 3 5-6",
                    ][i]
                  }
                />
              </svg>
              {p}
            </button>
          ))}
        </div>
        {badge}
      </nav>
      <main>
        <header>
          <div>
            <h1>{pages[page]}</h1>
            <p>{hints[page]}</p>
          </div>
          {toggle("enabled", t("Enabled", "تفعيل"))}
        </header>
        {[overview, interest, ranking, discovery, prefs, privacy][page]}
        <datalist id="topics">
          {labels.map(([, en]) => (
            <option key={en} value={en}>
              {label(en, ar)}
            </option>
          ))}
        </datalist>
      </main>
      {toast}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
