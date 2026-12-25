# Nawwe — Rediscover YouTube · 2.0 (Chrome & Firefox MV3)

## أبرز المزايا المدمجة
- **تصنيف محلي ثنائي اللغة (عربي/إنجليزي)** بنموذج LSA مدمج + Web Worker وIndexedDB بدون أي خادم خارجي.
- **موازنة الصفحة الرئيسية + المقترحات الجانبية (`/watch`)** بـ 7 أوضاع، وحدود صارمة لتكرار المواضيع والقنوات، وحماية متقدمة ضد الإعلانات والمحتوى المموّل.
- **مجموعة المقاطع المحفوظة محليًا (Saved Videos)**، و**شارة تفاصيل التقييم (Debug Mode)**، و**حارس الحصة اليومية + التخزين المؤقت (30 دقيقة)** لـ YouTube Data API v3.
- **دعم Chrome / Edge / Brave (`dist/`) وFirefox MV3 (`dist-firefox/`)**.

## التثبيت في دقيقة

1. فك ضغط حزمة الإضافة في مجلد ثابت. إذا عندك مجلد المشروع الجاهز استخدم مجلد `dist` مباشرة.
2. افتح `chrome://extensions` في Chrome، أو `edge://extensions` في Edge، أو `brave://extensions` في Brave.
3. فعّل وضع المطوّر، واضغط **تحميل إضافة غير مضغوطة** (Load unpacked). حدّد المجلد اللي يحتوي `manifest.json` مباشرة. ما تحتاج تثبّت Node أو تدخل مفتاح.
4. حدّث تبويب [يوتيوب](https://www.youtube.com/) المفتوح. ثبّت أيقونة نوّع في شريط المتصفح لسهولة الوصول. إذا ظهر النص بالإنجليزية، افتح **Open dashboard → Preferences → Interface → العربية**.
5. ابدأ بالوضع المتوازن. جرّب «الاكتشاف الكلاسيكي» للمقاطع القديمة والقنوات غير المألوفة. من «الاكتشاف» اختر مواضيع محلية، ومن «الاهتمامات» ثبّت المفضلة. للتعمّق مؤقتًا اكتب اسم موضوع واحد في خانة التركيز، ثم امسح الخانة واضغط تطبيق للعودة للتنوّع.

**كيف تحصل على خيارات أكثر؟** افتح تبويب الاشتراكات وتصفّح المقاطع بشكل طبيعي. تستفيد الإضافة من البطاقات الظاهرة في الرئيسية وفي الاشتراكات وجانب الفيديو. ارجع للرئيسية واضغط «تحديث الاقتراحات». اختيار «فاجئني» يغيّر التوزيع لمرة واحدة. التبديل إلى YouTube يرجّع العرض الأصلي، ومفتاح التفعيل يوقف الإضافة. كل التقييمات في قائمة ⋮ تخص نوّع فقط.

التنويع يعتمد على المخزون. إذا كان يوتيوب يعرض موضوعًا واحدًا فقط، ما تقدر الإضافة تضمن مقاطع عن مواضيع ثانية. تقدر تضيف مقاطع من قناة عامة بإدخال معرّفها الذي يبدأ بـ UC عبر RSS، أو تطلب بحثًا يدويًا بمفتاح YouTube Data API من لوحة الاكتشاف. هذان الخياران اختياريان. التحميل من المصدر الخارجي ما تم التحقق منه عبر الإنترنت هنا.

للمزيد راجع [الدليل العربي](docs/AR.md) و[الاختبارات](docs/RESULTS.md) و[الخصوصية](docs/PRIVACY.md).

## Install and use

1. Extract the extension ZIP to a permanent directory. With this source distribution you can instead use the included **dist** folder.
2. Open `chrome://extensions`, `edge://extensions` or `brave://extensions`. Turn on **Developer mode** and choose **Load unpacked**. Select the folder directly containing `manifest.json`. Keep that folder in place.
3. Reload any existing [YouTube Home](https://www.youtube.com/) tab. Use desktop www.youtube.com. Pin the extension to open its popup. Set the interface language in **Open dashboard → Preferences**. Chrome 116+ or equivalent Chromium APIs are required. See the [test report](docs/RESULTS.md) for verified environments.
4. Start with Balanced. Browse subscriptions or a watch page to expand the pool. Switch to Classic Discovery to emphasize older videos and unfamiliar creators. Refresh compares the new selection with the preceding one. A dash means no comparison. **Surprise me** temporarily favors exploration. **YouTube** restores the native grid. The popup switch disables collection and removes the injected UI.
5. Use **Discovery → Focus** for a single topic. Clear it and apply to resume variety. Topic buttons boost existing candidates. Add synonyms one per line, for example `Fortnite = FNBR, فورتي`. Optional imports run once per press. RSS requires a public UC channel ID. API requires your own YouTube Data API v3 key and quota. Neither source runs automatically.

## Rebuild and validate

Use Node 24+ with npm and Python 3.12. The built extension runs without development dependencies. From the source root on Windows PowerShell run the following commands. On Linux or macOS use npm in place of npm.cmd.

```powershell
npm.cmd ci
npm.cmd run dev
```

Development mode rebuilds dist on edits. Reload the unpacked extension, then reload YouTube. Stop the watcher with Ctrl+C before a clean production build.

```powershell
npm.cmd run build
npm.cmd test
python -m pip install playwright==1.65.1
python -m playwright install chromium
npm.cmd run browser
npm.cmd run package
```

To use an existing Chromium for Testing, set `$env:CHROMIUM_PATH` to its executable path before the browser test. To run a read-only live smoke check in a separate, signed-out browser use `python tests/browser.py --live`. Standard browser tests intercept the site with local fixtures. The build requires no API key. npm ci requires access to the npm registry or a populated cache.

Optional regeneration only. Both model and icons are checked in.

```powershell
python -m pip install numpy==2.5.4
python scripts/train.py
./scripts/icons.ps1
npm.cmd run build
```

## Troubleshooting

- Missing toolbar? Reload the extension and the Home tab. Check site access for www.youtube.com. Pause other feed replacement extensions. If no compatible grid exists, native YouTube remains visible. Mobile, Shorts, search and playlist surfaces have no replacement grid.
- Similar results? Check the pool count, clear Focus, restore blocked channels, then visit subscriptions and watch pages or add a source. A small pool may give shorter selections or relaxed soft caps. All-blocked results display a notice and native YouTube, which does not apply Nawwe rules.
- Source error? Check optional site permissions, public channel ID, API project access and quota. Wait ten seconds between requests. Denied permissions and network errors leave local controls usable.
- Thumbnail unavailable or link expired? The uploader may have changed availability or the network may block YouTube images. Use **Privacy → History & pool**. To remove all local state and disable, choose **Clear all & disable**. After browser-level removal, reload open pages.
- Updates should use the same directory. Avoid enabling two builds together. Browser-managed profiles may restrict unpacked installs.

[Architecture and research](docs/ARCHITECTURE.md) · [Privacy](docs/PRIVACY.md) · [Measurements](docs/RESULTS.md) · [Arabic guide](docs/AR.md)
