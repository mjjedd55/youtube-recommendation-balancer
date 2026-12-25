# Nawwe 2.0 · Privacy / الخصوصية

## English

This build has no developer backend, analytics, advertising SDK, remote code or registration. It operates in the current browser profile. People sharing that profile also share its local preferences. Local extension storage is not a separate encrypted vault.

- The declared content script runs on desktop www.youtube.com to follow navigation. It inspects loaded standard video cards on Home, subscriptions and the related pane. It reads IDs, title, channel display name and available description fragments, duration, visible age, views and progress. Thumbnails are loaded from YouTube's image CDN when displayed. Standard link clicks open YouTube as usual. YouTube and its CDN can receive ordinary web requests, including network addresses.
- No search terms from the YouTube search page, unrelated history, authentication cookies, passwords, account credentials or private messages are collected. No automated watch, search, like, subscription or account feedback actions occur. Local feedback only changes Nawwe.
- When learning is enabled, the player reports a meaningful play and, if detected, completion to the local worker. Played ranges are measured in the page. Turning learning off prevents passive play updates. Ranking still uses explicit feedback, visible watched indicators, saved interests and impression history. Disable Nawwe to stop collection.
- Chrome storage holds configuration, timestamps and named presets. IndexedDB holds candidates, summarized topic activity, last selection, exposure records, block lists and the latest metrics. Default limits are 1,500 candidates and up to three times that many exposure records. Candidate metadata is pruned on use after at most 29 days since collection, or the shorter configured period. The default behavioral retention is 90 days. Expired passive topics, exposures and metrics are pruned on subsequent use. User-set weights, pins, blocks and presets persist until removed. No background alarm runs while idle.
- The offscreen permission provides an extension page for parsing requested feeds and hosting a dedicated worker. Optional permissions allow a user-initiated public RSS request to www.youtube.com or a search request to www.googleapis.com. The latter sends the typed subject and API key to Google. Requests omit cookies and referrers, reject redirects and time out. The key is not persisted or exported. The endpoints may log requests according to [Google's privacy policy](https://policies.google.com/privacy). See [YouTube Terms](https://www.youtube.com/t/terms). Revoke optional host access in the browser's extension settings.
- Settings exports include presets, focus, synonyms and selected topics. They exclude learned history, ratings, API keys and hidden lists. Use Privacy to clear individual areas. Clear all erases stored history, preferences and blocks, resets the classifier cache and leaves the extension disabled. Browser permissions and any exported files remain under your control.

## العربية

لا يوجد خادم خاص بالمطوّر أو تتبع أو حساب مطلوب. البيانات محفوظة في ملف المتصفح المحلي، ويشاركك فيها من يستخدم ملف المتصفح نفسه. التخزين المحلي ليس خزنة مشفّرة مستقلة.

تقرأ الإضافة بطاقات الرئيسية والاشتراكات والمقترحات الجانبية وبيانات التقدم في المشاهدة عند إتاحة التعلّم. يجري تحميل الصور المصغرة من خوادم يوتيوب. لا تقرأ الرسائل الخاصة أو كلمات المرور أو ملفات ارتباط تسجيل الدخول أو نتائج بحثك. التقييمات محلية ولا تغيّر الحساب. إيقاف التعلّم يمنع التحديث السلوكي من المشغّل، وتستمر الإضافة في استخدام التفضيلات الصريحة وسجل العرض حتى تعطّلها.

الإعدادات محفوظة في Chrome Storage. يحتفظ IndexedDB بالبطاقات والاهتمامات وسجل العرض والمحظورات وآخر إحصاءات. السعة الافتراضية ١٥٠٠ مقطع، وسجل العرض يصل إلى ثلاثة أضعافها. تُنظّف بيانات المقاطع عند الاستخدام بعد ٢٩ يومًا كحد أقصى من آخر جمع أو قبل ذلك حسب الإعداد، وسجل السلوك بعد ٩٠ يومًا افتراضيًا. تبقى التثبيتات والأوزان اليدوية والمحظورات حتى تحذفها.

الصفحة المخفية تشغّل عامل الترتيب وتقرأ خلاصات القنوات المطلوبة. الاستيراد الاختياري يرسل معرّف القناة إلى يوتيوب، أو موضوع البحث والمفتاح إلى Google عند طلبك. لا تحفظ الإضافة المفتاح ولا تصدّره. يمكنك سحب إذن المواقع من إعدادات المتصفح. مسح الكل يحذف بيانات نوّع ويتركه معطّلًا، وتبقى الملفات التي صدّرتها والأذونات التي منحتها تحت تحكّمك.
