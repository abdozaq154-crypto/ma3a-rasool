# مع الرسول ﷺ — Ma'a Rasool

**اسمه كفعله · لنكون مع الرسول ﷺ كل يوم**  
*A free, offline-first, privacy-respecting Arabic RTL Islamic companion app for Android (`com.ma3arasool.app`) and the web (PWA) — zero user accounts, 100% on-device worship data, and ad-free Quran, Prayer, Adhkar & Seerah screens.*

---

## نظرة عامة / Overview

تطبيق **«مع الرسول ﷺ»** مصمم ليكون صحبة يومية هادئة وموثوقة بدون حسابات أو اشتراكات، ويجمع بين واجهة ويب تقدمية (PWA) وتكامل أصلي متكامل لنظام أندرويد (Java / AndroidX):

- **المصحف الشريف (Quran Reader):** مصحف المدينة المنورة بـ 15 سطرًا أوفلاين بالكامل (604 صفحات) مع إطار سور مزخرف، تقليب سلس بالسحب، الوضع الليلي والعاجي، وتكبير الخط بوضع قراءة متكامل مع حفظ تلقائي لموضع القراءة.
- **مواقيت الصلاة والأذان وتنبيهات الإقامة (Prayer, Adhan & Iqama Alerts):** حساب محلي دقيق للمواقيت والإقامة على الجهاز عبر [`adhan-js`](https://github.com/batoulapps/adhan-js) بدون مغادرة الإحداثيات للجهاز، مع محرك تشغيل أذان وإقامة أصلي في الخلفية (`AdhanPlaybackService` & `IqamaAlarmReceiver`) و20 مقطعًا صوتيًا متنوعًا للتذكير قبل الإقامة بـ 5 دقائق لإدراك صلاة الجماعة.
- **7 ودجيت زجاجية قابلة للتخصيص (7 Glassmorphic Android Widgets):** التقويم الهجري والميلادي، جدول المواقيت، شريط التقدم، المناسبات الإسلامية، الساعة، العدّاد التنازلي، والأذكار اليومية — للشاشة الرئيسية وإشعار شاشة القفل المستمر.
- **كلامه وسيرته ﷺ (Hadith & Seerah Library):** 123 حديثًا صحيحًا موثّقًا من الصحيحين مع بحث فوري، وسلاسل السيرة، وقارئ PDF محلي مدمج (Mozilla PDF.js) لحفظ الكتب المضافة وآخر صفحة وعلامات القراءة.
- **الأذكار والدعاء ويومياتي (Adhkar, Duas & Daily Journal):** أذكار الصباح والمساء والنوم وما بعد الصلاة من حصن المسلم، و43 دعاءً قرآنيًا، وسبحة رقمية، ومتابعة يومية للصلوات والورد.

---

## الروابط والإصدار الرسمي (`v1.3.0`)

- **التحميل الرسمي من Google Play:** https://play.google.com/store/apps/details?id=com.ma3arasool.app
- **صفحة التحميل والمعلومات (GitHub Pages):** https://abdozaq154-crypto.github.io/ma3a-rasool/
- **التحميل المباشر (`APK`):** https://github.com/abdozaq154-crypto/ma3a-rasool/releases/latest/download/ma3a-rasool-v1.3.0.apk
- **سياسة الخصوصية (Privacy Policy):** https://abdozaq154-crypto.github.io/ma3a-rasool/privacy.html
- **حجم ملف `APK` (`v1.3.0`):** `179.57 MB` (`188,296,402` بايت)
- **بصمة التحقق `SHA-256`:** `de4c55691d50ca61c628a7f8a2eb86235eb9bf93aa665940e9c94be83b318790`

---

## هيكل المستودع / Repository Structure

```text
.
├── index.html                      # GitHub Pages download & landing page
├── privacy.html                    # Privacy policy (GitHub Pages)
├── ma3a-rasool/                    # Web / PWA frontend (vanilla JS, RTL CSS, Service Worker)
│   ├── index.html, app.js, styles.css, sw.js, manifest.json
│   ├── serve-local.js              # Local Node dev server (supports PDF range requests)
│   └── assets/                     # Adhkar, Seerah catalog, Quran JSON, fonts, adhan-js, PDF.js
└── ma3a-rasool-android/            # Native Android wrapper, widgets, alarms & PCM adhan player
    ├── app/src/main/java/com/ma3arasool/app/
    │   ├── MainActivity.java       # WebView bridge, permissions, native callbacks
    │   └── notifications/          # 7 AppWidgets, GlassRenderer, AdhanPlaybackService, Alarms, Workers
    ├── app/src/main/res/           # Widget layouts, drawables, RTL themes, notification layouts
    ├── app/src/androidTest/        # Instrumented Android tests (UpdateV11NativeTest)
    └── keystore.properties.example # Template for release signing (keep real keys private)
```

---

## التشغيل والبناء محليًا / Local Development & Building

### 1. Web / PWA (`ma3a-rasool/`)
No build step required. Serve over `localhost` (required for Service Worker & Geolocation):

```bash
# Option A: Local Node server (recommended)
node ma3a-rasool/serve-local.js

# Option B: Python HTTP server
python -m http.server 4177 --bind 127.0.0.1 --directory ma3a-rasool
```

Then open `http://127.0.0.1:4177/`.

### 2. Android App (`ma3a-rasool-android/`)
Requires **JDK 17+** and **Android SDK** (`compileSdk = 37`, `minSdk = 26`, `targetSdk = 36`).

1. Open `ma3a-rasool-android/` in Android Studio or build from the command line:
   ```bash
   cd ma3a-rasool-android
   ./gradlew assembleDebug
   ```
   > Gradle's `syncWebAssets` task automatically syncs `../ma3a-rasool` into `app/src/main/assets/www` before every build.
2. For signed release builds, copy `keystore.properties.example` to `keystore.properties` and fill in your local keystore details (never commit `keystore.properties` or `.jks` files):
   ```bash
   ./gradlew bundleRelease
   ```
3. Run instrumented native tests on a connected Android device/emulator:
   ```bash
   ./gradlew connectedDebugAndroidTest
   ```

### Optional Offline Media Packs
To keep this Git repository lightweight and license-clean, large optional binary media packs bundled in the official GitHub Release APK (`v1.1.0`) are excluded from version control:
- `ma3a-rasool/assets/quran/p1.woff2` … `p604.woff2` (604 QCF v1 Mushaf glyph fonts; the app includes `quran.json`, `qcf-v1-pages.json`, and `uthmanic-hafs.woff2` for full offline reading out of the box)
- `ma3a-rasool/assets/adhans/` (additional adhan MP3s; a CC0 1.0 `beautiful-adhan.ogg` is included by default)
- `ma3a-rasool/assets/books/` (user-supplied Seerah PDFs; users can also import any PDF locally inside the app)

---

## الخصوصية / Privacy

- **Zero user accounts; all prayer GPS coordinates, bookmarks, imported PDFs, and daily journal entries remain 100% on-device.**
- Non-personalized, family-safe (`MAX_AD_CONTENT_RATING_G`, `npa=1`, `AD_ID` permission removed) bottom banner ads appear only on general screens (never on Quran, Prayer, Adhkar, or Seerah). Optional one-time support is processed directly via Google Play Billing. See [privacy.html](./privacy.html).

---

## التراخيص / License & Attributions

- Application source code: **[MIT License](./LICENSE)** © 2026 Abdalla Elshaarawy.
- Third-party components preserve their original licenses inside `ma3a-rasool/assets/`:
  - [`adhan-js`](https://github.com/batoulapps/adhan-js) — MIT (`assets/vendor/adhan/LICENSE.txt`)
  - [Mozilla PDF.js](https://github.com/mozilla/pdf.js) — Apache-2.0 (`assets/vendor/pdfjs/LICENSE.txt`)
  - [Hisn El-Muslim dataset](https://github.com/asellam/HisnElMuslim) — MIT (`assets/adhkar/LICENSE-MIT.txt`)
  - [Noto Sans Arabic](https://fonts.google.com/noto/specimen/Noto+Sans+Arabic) — SIL OFL 1.1 (`assets/fonts/OFL.txt`)
  - Default Adhan audio (`beautiful-adhan.ogg`) — Wikimedia Commons, CC0 1.0
