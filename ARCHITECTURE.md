# Architecture

## Overview

The Personal YouTube Recommendation Balancer is structured around a strict separation between **pure TypeScript domain logic** (zero DOM or Chrome API dependencies) and **thin platform adapters** (MV3 Service Worker, YouTube Content Script, Chrome Storage, and React UI).

```mermaid
flowchart TD
    Popup["Popup UI (React)"] <--> Storage["StateRepository (chrome.storage.local)"]
    Options["Options Dashboard (React)"] <--> Storage
    Content["YouTube Content Script"] <--> BG["Background Service Worker"]
    BG <--> Storage
    BG --> Discovery["Discovery Providers + Quota Guard"]
    Content --> Adapters["Home & Watch Surface Adapters + Ad Guard"]
    Content --> Panel["Shadow DOM Balanced Feed Panel"]
    Content --> Engine["Recommendation Engine + Hybrid Blender"]
    BG --> Learner["Behavior Learning Engine"]
    Engine --> Profiler["Interest Profiler & Decay"]
    Engine --> Diversity["Diversity & Repetition Analyzer"]
    Engine --> Distribution["Distribution Manager & Fallback"]
```

## Module Structure

| Module | Path | Responsibility |
|---|---|---|
| Core Contracts | `src/core/` | Shared TypeScript interfaces, defaults, message union types |
| Recommendation Engine | `src/engine/` | Deterministic scoring, listwise ranking, Mode C Hybrid blending |
| Interest Profiler | `src/profiler/` | Long-term vs. temporary topics, exponential decay, CRUD, cooldowns |
| Distribution Manager | `src/distribution/` | 100% validation, Hamilton slot allocation, fallback redistribution, interleaving |
| Diversity Analyzer | `src/diversity/` | Topic/channel/format repetition penalties, title similarity, exposure decay |
| Behavior Learning | `src/learning/` | Privacy-gated watch, search, and explicit feedback state transitions |
| Discovery Providers | `src/discovery/` | Provider interface, Local Saved Collection, YouTube Data API v3, Quota Guard |
| Storage Layer | `src/storage/` | Typed Chrome local/session storage wrapper, schema migration, JSON export/import |
| YouTube Integration | `src/youtube/` | SPA navigation lifecycle, feature-detected Home/Watch adapters, Ad Guard, Shadow DOM Panel |
| Background Worker | `src/background/` | Thin MV3 message router delegating to storage, learning, and discovery |
| Design System & UI | `src/ui/`, `src/popup/`, `src/options/` | Swiss Editorial Minimalism design tokens, Popup, and Options Dashboard |

## Build Pipeline

- `vite.config.ts`: Compiles `popup.html`, `options.html`, and `background.js` (ESM service worker).
- `vite.content.config.ts`: Compiles `content.js` as a self-contained IIFE bundle so Chrome MV3 content scripts load with zero external chunk imports.
- `scripts/copy-assets.mjs`: Copies `manifest.json` and generates geometric PNG icons into `dist/icons/`.

## Platform-Policy & Maintenance Safeguards

1. **No Private APIs / No Network Scraping:** The extension never calls undocumented `youtubei` endpoints or intercepts network responses.
2. **Ad Exclusion:** `isAdOrProtectedElement` explicitly skips `ytd-ad-slot-renderer`, `ytd-in-feed-ad-layout-renderer`, promoted badges, and ad-flagged elements. Ads are never reordered, hidden, or modified.
3. **Protected Surfaces:** `detectSurface` restricts DOM interaction strictly to `/` (Home) and `/watch` (Watch Sidebar). Search results (`/results`), subscriptions, channels, and the video player are never modified.
4. **Non-Destructive Reordering:** Mode A uses CSS `order` on organic card elements rather than reparenting Polymer nodes, preventing memory leaks or broken YouTube event listeners, and restores original order cleanly on disable or SPA navigation.
