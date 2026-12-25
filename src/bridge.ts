import type { Video } from "./shared.ts";

let worker: Worker | undefined;
let counter = 0;

function getWorker() {
  if (!worker) {
    worker = new Worker(new URL("./worker.ts", import.meta.url), {
      type: "module",
    });
  }
  return worker;
}

function safeDate(s: string) {
  const ts = Date.parse(s);
  return Number.isFinite(ts) ? ts : undefined;
}

export function parseSource(kind: string, body: string): Video[] {
  const doc = new DOMParser();
  if (kind === "rss") {
    const xml = doc.parseFromString(body, "application/xml");
    if (xml.getElementsByTagName("parsererror").length)
      throw Error("Invalid RSS feed");
    return [...xml.getElementsByTagName("entry")].map((e) => {
      const val = (s: string) =>
        e.getElementsByTagName(s)[0]?.textContent || "";
      return {
        id: val("yt:videoId"),
        title: val("title"),
        channel: val("name"),
        desc: val("media:description").slice(0, 450),
        date: safeDate(val("published")),
        source: "RSS",
      };
    });
  }
  const parsed = JSON.parse(body);
  if (!Array.isArray(parsed?.items)) throw Error("Invalid API response");
  return parsed.items
    .filter((x: any) => x?.id?.videoId && x?.snippet?.title)
    .map(({ id, snippet: s }: any) => ({
      id: id.videoId,
      title:
        doc.parseFromString(String(s.title).replaceAll("<", "&lt;"), "text/html")
          .body.textContent || "",
      desc: s.description || "",
      channel: s.channelTitle || "",
      date: safeDate(s.publishedAt || ""),
      source: "API",
    }));
}

export function runWorkerJob(msg: any, cfg: any): Promise<any> {
  return new Promise((resolve) => {
    try {
      const payload =
        msg.type === "source"
          ? { type: "source", videos: parseSource(msg.kind, msg.body) }
          : msg;
      const key = ++counter;
      const current = getWorker();
      const receive = (e: MessageEvent) => {
        if (e.data.key === key) finish(e.data.result);
      };
      const fail = () => {
        current.terminate();
        if (worker === current) worker = undefined;
        finish({ error: "Worker crashed" });
      };
      const timer = setTimeout(
        () => finish({ error: "Worker timeout" }),
        18000,
      );
      function finish(result: any) {
        clearTimeout(timer);
        current.removeEventListener("message", receive);
        current.removeEventListener("error", fail);
        resolve(result);
      }
      current.addEventListener("message", receive);
      current.addEventListener("error", fail);
      current.postMessage({ key, msg: payload, cfg });
    } catch {
      resolve({ error: "Invalid response" });
    }
  });
}
