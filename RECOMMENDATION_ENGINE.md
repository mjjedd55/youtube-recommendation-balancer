# Recommendation Engine Specification

## Scoring Formula

Every candidate video is evaluated deterministically by `scoreCandidate` in `src/engine/recommendationEngine.ts`:

```text
Final Score =
  + (LongTermImportance   * weights.longTermInterest)
  + (DecayedTempImportance * weights.temporaryInterest)
  + (TopicRelevance        * weights.topicRelevance)
  + (DiscoverySignal       * weights.discoveryBonus)
  + (DiversitySignal       * weights.diversityBonus)
  + (UserFeedbackSignal    * weights.userFeedback)
  + (SourcePreference      * weights.sourcePreference)
  - (RepetitionSignal      * weights.repetitionPenalty)
  - (RecentExposureSignal  * weights.recentExposurePenalty)
```

All 9 weights are configurable in the Dashboard (**Behavior & Diversity → Advanced Scoring Engine Weights**).

## Dual-Layer Interest Decay Model

- **Long-Term Interests:** Constant effective importance (`importance ∈ [0, 1]`), unless temporarily placed on cooldown (attenuated to `0.15x` until `suppressedUntil`).
- **Temporary Interests:** Exponential half-life decay:
  $$\text{effective}(t) = \text{importance} \times 0.5^{\frac{\Delta t_{\text{days}}}{\text{halfLifeDays}}}$$
  Default `halfLifeDays = 7` (configurable from 1 to 30 days).
- **Promotion Guard:** A temporary interest is automatically promoted to long-term only when it accumulates at least `5` qualifying interactions spanning at least `3` calendar days. A single search or binge session never permanently creates a long-term interest.

## Diversity & Repetition Signals

`src/diversity/diversityAnalyzer.ts` evaluates candidates iteratively against already-selected feed items:

1. **Topic Repetition:** Scales penalty by `topicRepetitionSensitivity` when a topic recurs in the same feed.
2. **Channel Repetition:** Scales penalty by `channelRepetitionSensitivity` when a channel appears multiple times.
3. **Title Similarity:** Combines token Jaccard (70%) and bigram Jaccard (30%); triggers a penalty at `>= 45%` similarity.
4. **Format Repetition:** Penalizes clusters of non-standard formats (e.g., consecutive Shorts).
5. **Current-Topic Suppression:** Applies configurable attenuation (`currentTopicSuppression`) to the active context topic so one recent rabbit hole cannot monopolize the feed.
6. **Recent Exposure Decay:** Penalizes videos already shown within the last 48 hours and channels/topics over-exposed within the last 12 hours.

## Manual Distribution & Fallback Redistribution

`src/distribution/distributionManager.ts` allocates slots across 4 buckets (*Current Topic*, *Long-Term*, *Related*, *New Discoveries*) using the Hamilton (largest-remainder) method:

- Total percentages are validated to sum strictly to `100%`.
- If a bucket lacks enough eligible candidates to fill its target slots, unused slots are redistributed to buckets with remaining capacity (ordered by configured share, then priority `longTerm → related → discovery → currentTopic`), and every shift is recorded in `fallbackShifts`.
- Final selected items are interleaved across buckets while softly penalizing consecutive same-channel or same-topic streaks.

## Transparency & Debug Mode

Every `ScoredCandidate` returns a complete `ScoreBreakdown` with numeric component scores, assigned bucket, matched topics, and human-readable `reasons`. Enabling **Scoring Debug Mode** displays these exact factors directly on YouTube cards and in the Balanced Feed Panel.
