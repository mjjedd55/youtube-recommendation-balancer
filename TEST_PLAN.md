# Test Plan & Verification Report

## Automated Test Runner

- Framework: **Vitest** (`npm test`)
- DOM Environment: **happy-dom** (for YouTube surface adapter & ad-exclusion tests)
- Static Verification: Strict TypeScript (`npm run typecheck`) + Production MV3 Bundle (`npm run build`)

## Test Matrix

| Suite | File | Scenarios & Edge Cases Covered |
|---|---|---|
| Distribution Manager | `tests/distribution/distributionManager.test.ts` | Valid/invalid percentages (sum != 100, negative, float), auto-lock 100% invariant, Hybrid split validation, fallback redistribution when a bucket lacks candidates, empty candidate list |
| Recommendation Engine | `tests/engine/recommendationEngine.test.ts` | Determinism, transparent score breakdowns & reasons, repeated channel/topic/title penalties, recent exposure penalties, deduplication by `videoId`, single-topic-only feed, no long-term/temporary interests, empty list |
| Interest Profiler | `tests/profiler/interestProfiler.test.ts` | Exponential half-life decay for temporary topics, constant long-term weight, temporary cooldown suppression & expiry, add/rename/merge/promote/demote/remove/clear/prune |
| Behavior Learning | `tests/learning/behaviorLearner.test.ts` | Immediate bounce does not boost interest, watch threshold gating, single video/search never creates permanent interest, multi-day sustained promotion to long-term, privacy toggles (master, watch, search), explicit feedback |
| Discovery Providers | `tests/discovery/discoveryProviders.test.ts` | Honest empty state when unconfigured (no fake videos), offline Local Saved Collection, YouTube Data API v3 fetch + session TTL cache, HTTP 403 `quotaExceeded` & pre-flight budget blocking |
| Hybrid Blender | `tests/engine/hybridBlender.test.ts` | Source percentage blending (60/40), cross-source deduplication, graceful fallback & notice when Custom discovery is empty |
| Storage & Persistence | `tests/storage/storage.test.ts` | Persistence across loads, mode switching (A ↔ B ↔ C) preserving interest profile, JSON export stripping API key, JSON import, factory reset & deleteAll |
| YouTube Surface Adapters | `tests/youtube/surfaceAdapters.test.ts` | Surface detection ignoring `/results` and `/feed/subscriptions`, Home & Watch Sidebar organic extraction, strict ad exclusion (`ytd-ad-slot-renderer`, `data-is-ad`), non-destructive CSS `order` & clean DOM teardown |

## Latest Execution Results

- **Test Files:** 8 passed (8)
- **Tests:** 33 passed (33)
- **TypeScript (`tsc --noEmit`):** 0 errors
- **Production MV3 Build (`npm run build`):** Passed (`dist/` ready for Chrome Load Unpacked)
