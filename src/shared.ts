import labels from "./labels.json" with { type: "json" };
export { labels };
export type Video = {
  id: string;
  title: string;
  channel: string;
  source: string;
  desc?: string;
  meta?: string;
  duration?: string;
  date?: number;
  views?: number;
  watched?: boolean;
  stamp?: number;
  saved?: boolean;
};
export type Quota = {
  date: string;
  used: number;
  requests: number;
};
export type Interest = {
  days?: number[];
  last?: number;
  weight?: number;
  pin?: boolean;
  mute?: number;
  curious?: number;
  negative?: number;
  passive?: number;
};
export type Profile = Record<string, Interest>;
export type Exposure = {
  at: number;
  count: number;
  topic: string;
  channel: string;
  watched?: boolean;
};
export const hour = 3600000,
  day = 24 * hour;
export const modes = [
  ["Balanced", "متوازن"],
  ["Classic Discovery", "الاكتشاف الكلاسيكي"],
  ["Maximum Diversity", "أقصى تنوّع"],
  ["Familiar Interests", "اهتمامات مألوفة"],
  ["Deep Exploration", "تعمّق"],
  ["Completely Random", "عشوائي بالكامل"],
  ["Custom", "مخصّص"],
];
export const defaults = {
  enabled: true,
  learn: true,
  model: true,
  debug: false,
  sidebar: true,
  ui: "auto",
  theme: "auto",
  language: "any",
  mode: 0,
  diversity: 65,
  surprise: 50,
  recent: 40,
  weights: [25, 10, 20, 20, 10, 10, 5],
  mix: [40, 20, 20, 10, 10],
  topicMax: 2,
  channelMax: 1,
  broad: 35,
  near: 84,
  adjacent: 78,
  cooldown: 72,
  repeat: 168,
  topicHours: 24,
  watched: true,
  retention: 90,
  limit: 1500,
  apiBudget: 1000,
  focus: "",
  synonyms: "",
  interests: [] as string[],
  size: 20,
};
export type Config = typeof defaults;
export const limits: Record<string, number[]> = {
  mode: [0, 6],
  topicMax: [1, 10],
  channelMax: [1, 10],
  broad: [10, 100],
  cooldown: [0, 720],
  repeat: [0, 2160],
  topicHours: [0, 720],
  retention: [1, 365],
  limit: [50, 4000],
  apiBudget: [100, 10000],
  size: [5, 40],
};
export function clean(raw: Partial<Config> = {}): Config {
  const o: any = { ...defaults };
  for (const [k, v] of Object.entries(defaults)) {
    const a = (raw as any)?.[k];
    if (typeof a !== typeof v) continue;
    if (typeof v === "number" && Number.isFinite(a)) {
      const [l, h] = limits[k] || [0, 100];
      o[k] = Math.round(Math.min(h, Math.max(l, a)));
    }
    if (typeof v === "boolean") o[k] = a;
    if (typeof v === "string") {
      const allowed: Record<string, string[]> = {
        ui: ["auto", "en", "ar"],
        theme: ["auto", "light", "dark"],
        language: ["any", "ar", "en"],
      };
      if (!allowed[k] || allowed[k].includes(a))
        o[k] = a.slice(0, k === "synonyms" ? 3000 : 100);
    }
    if (Array.isArray(v) && Array.isArray(a)) {
      if (k === "interests")
        o[k] = a
          .filter((x) => typeof x === "string")
          .slice(0, 60)
          .map((x) => x.slice(0, 100));
      else if (
        v.length === a.length &&
        a.every((x) => Number.isFinite(x) && x >= 0 && x <= 100) &&
        a.some(Boolean)
      )
        o[k] = a;
    }
  }
  return o;
}
export const arabic = (s: Config) =>
  s.ui === "ar" || (s.ui === "auto" && navigator.language.startsWith("ar"));
export const label = (name: string, ar: boolean) =>
  ar ? labels.find((x) => x[1] === name)?.[2] || name : name;
export const tr = (ar: boolean) => (en: string, arabic: string) =>
  ar ? arabic : en;
export const rpc = async (type: string, payload: object = {}) => {
  const r = await chrome.runtime.sendMessage({ type, ...payload });
  if (!r || r.error) throw Error(r?.error || "Unavailable");
  return r;
};
export function phase(p: Interest, now = Date.now()) {
  if (p.mute && p.mute > now) return 0;
  if ((p.curious || 0) > now) return 3;
  if (p.pin) return 1;
  const negActive = !!p.negative && now - p.negative < 15 * day;
  if ((p.weight ?? 50) < 40 || negActive) return 2;
  if ((p.days?.length || 0) >= 3 || p.weight !== undefined)
    return now - (p.last || now) > 30 * day ? 4 : 5;
  return p.passive ? 6 : 7;
}
