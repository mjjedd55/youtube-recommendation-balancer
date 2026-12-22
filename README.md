# Personal YouTube Recommendation Balancer

A local-first Chrome Extension (Manifest V3) that reduces repetitive YouTube recommendations and increases content diversity through a transparent, deterministic recommendation engine, dual-layer interest profiling, manual distribution controls, and privacy-first local learning.

## Key Capabilities

- **Three Operating Modes (shared interest profile preserved across switches):**
  - **Mode A — YouTube:** Scores and non-destructively reorders eligible organic recommendation cards on YouTube Home and Watch Sidebar (strictly skipping advertisements and protected surfaces).
  - **Mode B — Custom:** Independent discovery via a provider architecture (Local Saved-Video Collection offline + optional Official YouTube Data API v3 search) rendered in a compact Balanced Feed Panel. Never displays fake recommendations.
  - **Mode C — Hybrid:** Combines YouTube surface candidates and Custom discovery candidates using a user-configurable percentage split with automatic fallback reporting.
- **Transparent Scoring Engine:** Modular deterministic scoring with configurable weights and a live Debug Overlay showing exact scoring factors.
- **Dual-Layer Interest Profiling:** Separate Long-Term and Temporary (time-decaying) interests with full CRUD (add, rename, merge, promote, demote, importance, temporary cooldown/suppression, reset).
- **Manual Distribution Control:** Allocate exact percentages across *Current Topic*, *Long-Term*, *Related*, and *New Discoveries* locked to 100%, with intelligent fallback redistribution when a bucket has insufficient candidates.
- **Local-First Privacy:** Zero external telemetry, minimal MV3 permissions (`storage`, `youtube.com`, optional `googleapis.com`), granular learning toggles, JSON export/import, and full local wipe.

## Installation

### Option 1 — Download Pre-Built Release (Fastest)

Download the latest zip from the **[Releases](https://github.com/mjjedd55/youtube-recommendation-balancer/releases)** page:

- **Chrome / Brave / Edge:**
  1. Download and unzip `youtube-recommendation-balancer-chrome-v1.0.0.zip`.
  2. Open `chrome://extensions` and enable **Developer mode**.
  3. Click **Load unpacked** and select the unzipped folder.
- **Firefox (121+):**
  1. Download and unzip `youtube-recommendation-balancer-firefox-v1.0.0.zip`.
  2. Open `about:debugging#/runtime/this-firefox`.
  3. Click **Load Temporary Add-on…** and select `manifest.json` inside the unzipped folder.
  4. Open the extension popup and click **Grant youtube.com Access** if prompted.

### Option 2 — Build From Source

Prerequisites: Node.js 20+ (LTS) and npm.

```bash
npm install
npm test
npm run build
```

This outputs:
- `dist/` — Chrome / Chromium Manifest V3 bundle
- `dist-firefox/` — Firefox Manifest V3 bundle

## Documentation

- [ARCHITECTURE.md](ARCHITECTURE.md) — System architecture, module boundaries, and MV3 compliance
- [RECOMMENDATION_ENGINE.md](RECOMMENDATION_ENGINE.md) — Scoring formula, decay math, diversity penalties, and distribution allocation
- [PRIVACY.md](PRIVACY.md) — Permissions audit, data storage inventory, and privacy controls
- [API_SETUP.md](API_SETUP.md) — Optional YouTube Data API v3 key setup and quota management
- [TEST_PLAN.md](TEST_PLAN.md) — Automated test matrix and edge-case verification
- [CHANGELOG.md](CHANGELOG.md) — Version history

## Known Limitations

- YouTube does not expose its private recommendation algorithm via public API; Mode A operates only on organic cards already rendered in the user's YouTube Home and Watch Sidebar DOM.
- YouTube periodically updates its web component DOM structure; surface adapters use feature detection and fail safely into passthrough mode if selectors change.
- Official YouTube Data API v3 `search.list` costs 100 quota units per call (default Google Cloud daily limit is 10,000 units/day). The extension enforces a configurable local daily budget and short-TTL session cache.
