# Nawwe — YouTube Recommendation Balancer (v2.0)

A local-first **Chrome & Firefox (MV3)** extension that breaks YouTube's recommendation bubble by reranking Home and Watch Sidebar videos directly in your browser — with **no external servers, accounts, or tracking**.

## Core Idea

YouTube's feed tends to lock onto a few recent topics or channels. Nawwe collects standard video cards as you browse (Home, Subscriptions, Watch Sidebar), classifies them locally in **English and Arabic** using a built-in lightweight semantic model (LSA) inside a Web Worker, and rebalances your feed using configurable diversity rules, topic/channel caps, and explicit feedback.

### Key Features
- **Local-First & Bilingual (EN / AR + RTL):** Runs 100% locally in IndexedDB and a Web Worker.
- **7 Ranking Modes:** Balanced, Classic Discovery, Maximum Diversity, Familiar Interests, Deep Exploration, Random, and Custom.
- **Home + Watch Sidebar Balancing:** Replaces or toggles the Home grid cleanly and non-destructively reorders Watch Sidebar recommendations while strictly skipping ads.
- **Full User Control:** 11+ card actions (More/Less like this, Hide video/channel, Mute topic, Just curious, Save locally, Why this video?), Topic Focus, Saved Videos, and a live Debug Mode overlay.
- **Optional Imports:** Manual public channel RSS import or YouTube Data API v3 search with a daily quota guard and 30-minute session cache.

---

## Install & Run

### Option 1 — Pre-built Release (Fastest)
Download the latest ZIP from [Releases](https://github.com/mjjedd55/youtube-recommendation-balancer/releases):

- **Chrome / Edge / Brave:**
  1. Unzip `Nawwe-2.0.zip` to a permanent folder.
  2. Open `chrome://extensions` (`edge://extensions` or `brave://extensions`).
  3. Enable **Developer mode** → click **Load unpacked** → select the unzipped folder.
  4. Reload [youtube.com](https://www.youtube.com/).

- **Firefox (121+):**
  1. Unzip `Nawwe-Firefox-2.0.zip`.
  2. Open `about:debugging#/runtime/this-firefox`.
  3. Click **Load Temporary Add-on…** and select `manifest.json` inside the unzipped folder.

### Option 2 — Build From Source
Requires **Node.js 24+** (with npm) and **Python 3.12+** (only for packaging/browser tests).

```bash
npm ci
npm run build
```

This generates:
- `dist/` — Chrome / Chromium MV3 bundle
- `dist-firefox/` — Firefox MV3 bundle

Load `dist/` (Chrome) or `dist-firefox/manifest.json` (Firefox) using the steps above.

### Tests & Packaging
```bash
npm test            # Engine & classifier unit tests
npm run browser     # Real Chromium MV3 integration test (requires Playwright)
npm run package     # Build Chrome, Firefox & source release ZIPs
```

---

## Quick Usage
- Use the toolbar on YouTube Home to switch between **✦ Nawwe** and native **YouTube**, change modes, or click **Refresh** / **Surprise me**.
- Click the extension icon for quick controls, or open the **Dashboard** to manage interests, Saved Videos, Debug Mode, language (English / العربية), and privacy resets.
- Browse **Subscriptions** or a few watch pages to grow your local video pool for stronger variety.

## Docs
[Architecture](docs/ARCHITECTURE.md) · [Privacy](docs/PRIVACY.md) · [Verification](docs/RESULTS.md) · [الدليل العربي](docs/AR.md)
