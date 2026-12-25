import { runWorkerJob } from "./bridge.ts";

chrome.runtime.onMessage.addListener(
  ({ worker: job, msg, cfg }: any, sender: any, reply: any) => {
    if (!job) return;
    if (
      sender.id !== chrome.runtime.id ||
      (sender.origin && sender.origin !== location.origin)
    )
      return;
    runWorkerJob(msg, cfg).then(reply);
    return true;
  },
);
