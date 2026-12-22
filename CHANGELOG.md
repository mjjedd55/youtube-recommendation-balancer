# Changelog

## [1.0.0] — 2026-12-22

### Added
- **Manifest V3 Extension Foundation:** Minimal permissions (`storage`, `youtube.com`, optional `googleapis.com`), Vite multi-entry build (`popup`, `options`, ESM `background.js`, IIFE `content.js`), and Swiss-inspired geometric icons.
- **Deterministic Recommendation Engine:** Modular weighted scoring formula with full per-candidate `ScoreBreakdown`, debug overlay, and listwise diversity/repetition evaluation.
- **Dual-Layer Interest Profiler:** Separate Long-Term and Temporary (exponential half-life decay) interests with full CRUD, merge, promote/demote, and temporary cooldown suppression.
- **Manual Distribution Manager:** 100%-locked percentage editor, Hamilton slot allocation, intelligent fallback redistribution with reporting, and bucket interleaving.
- **Local Behavior Learning:** Privacy-gated watch duration/completion learning, opt-in search query learning, multi-day long-term promotion guard, and explicit feedback recording.
- **YouTube Integration (Mode A):** Resilient Home and Watch Sidebar adapters with strict ad exclusion, SPA lifecycle management, and non-destructive CSS `order`.
- **Discovery Providers (Mode B) & Hybrid Blending (Mode C):** Offline Local Saved-Video Collection, optional Official YouTube Data API v3 provider with daily quota guard and transient session caching, Shadow DOM Balanced Feed Panel, and Hybrid percentage blender.
- **Editorial Minimalism UI:** Compact Popup and full 6-tab Options Dashboard with zero placeholder controls.
- **Automated Test Suite:** 8 Vitest suites (33 tests) covering all core logic, privacy rules, API quota/failure paths, and DOM ad exclusion.
