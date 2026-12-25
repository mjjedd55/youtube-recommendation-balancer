# Nawwe 2.0 · Verification · 20 December 2026

## ملخص

اجتاز المحرك ١٤ اختبارًا آليًا. حُمّلت الإضافة فعليًا في متصفح Chromium منفصل بعد فك حزمة التثبيت، واستخدم الاختبار صفحات يوتيوب محاكية. تعذّر الاتصال بيوتيوب المباشر بسبب فشل حلّ اسم النطاق. لم يُستخدم حساب حقيقي. لا تمثّل هذه القياسات نتائج مضمونة على حسابك.

| القياس | النتيجة |
| --- | --- |
| فورتنايت ضمن ١٠٠ مرشح ثم ٢٠ بطاقة مختارة | من ٧٠٪ إلى ١٠٪ |
| تنوّع شانون المعياري | من ٣٥٫١٪ إلى ٩٧٫٧٪ |
| خمسة تحديثات بمخزون ٢٥٠ مقطعًا | صفر تداخل بين كل مجموعتين متتاليتين |
| عناوين اختبار الانحدار | ٤٣ من ٤٣ بعد تحسين مرادف عربي |
| فحص إضافي بعد تثبيت النموذج | ٢٠ من ٢٤ مقابل ٣ من ٢٤ بالقواعد وحدها |

## Environment and method

Windows x64, Node 26.13.1, TypeScript 5.6.3, Vite 7.3.8, Python 3.12.10, Playwright 1.65.1 and Chromium 158.0.8127.18. React 18.3.1. Local copies of the pinned public dependency packages were used because registry DNS was unavailable. npm ci was dry-run checked only. Production build, development watcher startup, automated tests, deterministic packaging and ZIP extraction were executed. No unattended watcher is required.

**Live site status** · A separate signed-out smoke visit to www.youtube.com returned net::ERR_NAME_NOT_RESOLVED. No live Home verification, account interactions, browser store review, Google API quota use or live RSS consumption took place. Standard Chrome, Brave and Edge were not separately tested. The integration run uses a real MV3 extension, real Chromium page, shadow DOM, worker and browser storage with fixture HTML and intercepted thumbnails. External responses were tested at the parser boundary with offline fixture data. Optional permission dialogs, actual upstream responses and real player timing remain unverified.

## Measurements

| Case | Result |
| --- | --- |
| A · 70 Fortnite videos plus 30 other candidates | 2 Fortnite in the selected 20. Topical share fell 60 percentage points. 19 distinct selected topic labels. The pool and output are different sizes. |
| Topic repetition proxy | 1 minus distinct topics divided by size fell from 70% to 5%. This measures repeated topic labels, distinct from the dashboard's prior visible ID rate. |
| Entropy and similarity | Shannon entropy divided by log of list length rose from 0.3512 to 0.9769. Mean selected pair similarity was 0.2857. |
| B · Search and short-lived behavior | Simulated search route had no profile effect. Fifty same-day play events produced one day of evidence and left established interests intact. |
| C · Duplicate uploads | At most one of 33 highly similar robot titles survived when alternatives were available. |
| D · Repeated selection | 250 synthetic candidates, initial 20-card page then five more pages. Consecutive novelty 100%, 100%, 100%, 100%, 100%. Consecutive Jaccard overlap 0 each time. This is not a guarantee across all six pages or on small pools. |
| E · Languages | 42/43 initially. Adding Arabic Raspberry Pi spellings brought this regression set to 43/43. It overlaps the hand-authored vocabulary. |
| Additional probe | With weights frozen, 20/24 titles were correctly assigned by the hybrid classifier, 3/24 by the alias-only path. These deliberately context-heavy examples are small and author-selected. Misses covered a game location, Petra, a European rail journey and nostalgia. No representative accuracy claim. |
| F–H | Empty profile, scarce input, strict exclusions, a throwing model loader and rule-only operation passed. |
| I–J | Replacing Home, SPA visits to search, related and subscriptions pages, disabling, re-enabling and clearing restored the expected UI. 241 distinct cards collected across the fixtures. No uncaught page exceptions recorded. |
| K | Focus overrode broad-topic limits. The browser check accepted Arabic and English forms of Fortnite and validated 21 focused cards after changing page size. |
| Performance | The 1,500-card Node sample took 104.3 ms on its first rank and 9.7–19.9 ms on seven cache-warm passes. Node process peak resident memory was 115,804 KiB (113.1 MiB), heap used at sampling 28.0 MiB. These include the test runner. They exclude Chromium, transport, rendering and IndexedDB. |

All 14 Node tests passed. Seven distinct mode sequences were observed with a seeded fixture. The browser exercise covered the two feeds, home refresh and surprise, popup refresh, mode and slider synchronization, all eleven feedback controls, profile actions, blocking and restoration, score and mix inputs, source parsers, focus, aliases, presets, export/import, Arabic RTL, dark mode and partial and full resets. It is a functional test, not an exhaustive browser or accessibility audit.

Run `npm test`, `node tests/probe.mjs` and `npm run browser` from the source root. Raw results accompany this report. The installable ZIP tested was SHA-256 `c2ac4b98d836febbd9d5176bbae451dd1d9a8216d8fd8553cf624b45a5ae4b5f`.

## Remaining limits

The upstream inventory bounds discovery. New accounts, narrow histories and small grids may have few alternatives until additional pages or sources are visited. A changed YouTube DOM can break extraction. Mixed language, irony, indirect descriptions, names outside the vocabulary and very short titles can lead to incorrect buckets. Unknown-topic clustering can overstate diversity. Display-name collisions may conflate channels. Dates and counts parsed from localized text are approximate. Nawwe cannot see all account-level watched status. The local alternatives preserve standard links, thumbnails and playback through YouTube, while native card-only actions require the YouTube toggle.
