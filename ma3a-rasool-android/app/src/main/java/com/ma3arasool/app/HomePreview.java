package com.ma3arasool.app;

import android.app.Activity;
import android.app.ActivityManager;
import android.app.Application;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebView;
import android.widget.FrameLayout;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.google.ads.mediation.admob.AdMobAdapter;
import com.google.android.gms.ads.*;
import com.ma3arasool.app.notifications.AdhanPlaybackService;

/**
 * Full-width anchored adaptive banner docked at the very bottom below the app navigation bar
 * (the WebView shrinks so nothing is covered).
 * Shown on Home, Profile («ملفي»), and Journal («يومياتي») with zero empty spacer.
 * Hidden on Quran, Prayer, Seerah, Adhkar, hadith archive, modals/billing sheets, keyboard,
 * fullscreen video, and Adhan/Iqama audio playback.
 */
public final class HomePreview extends Application implements Application.ActivityLifecycleCallbacks {
    static boolean sdkStarted;
    static volatile boolean sdkReady;
    private String unitId = "";
    private Strip strip;

    @Override public void onCreate() {
        super.onCreate();
        try {
            Bundle meta = getPackageManager()
                .getApplicationInfo(getPackageName(), PackageManager.GET_META_DATA).metaData;
            String raw = meta != null ? meta.getString("com.ma3arasool.app.ADMOB_BANNER_UNIT_ID", "") : "";
            unitId = raw != null ? raw.trim() : "";
        } catch (Exception ignored) {}
        // shortcut: release stays banner-free until real non-test ADMOB_APP_ID & ADMOB_BANNER_UNIT_ID are set in gradle.properties
        if (unitId.isEmpty()) return;
        MobileAds.setRequestConfiguration(new RequestConfiguration.Builder()
            .setAgeRestrictedTreatment(AgeRestrictedTreatment.CHILD)
            .setMaxAdContentRating(RequestConfiguration.MAX_AD_CONTENT_RATING_G)
            .setPublisherPrivacyPersonalizationState(RequestConfiguration.PublisherPrivacyPersonalizationState.DISABLED)
            .build());
        registerActivityLifecycleCallbacks(this);
    }
    public void onActivityCreated(Activity a, Bundle b) {}
    public void onActivityStarted(Activity a) {}
    public void onActivityStopped(Activity a) {}
    public void onActivitySaveInstanceState(Activity a, Bundle b) {}
    public void onActivityResumed(Activity a) {
        if (!(a instanceof MainActivity) || unitId.isEmpty()) return;
        if (strip != null && strip.a != a) { strip.stop(); strip = null; }
        if (strip != null) { strip.resume(); return; }
        ViewGroup content = a.findViewById(android.R.id.content);
        if (content.getChildAt(0) instanceof FrameLayout root &&
            root.getChildAt(0) instanceof WebView web) strip = new Strip(a, root, web, unitId);
    }
    public void onActivityPaused(Activity a) { if (strip != null && strip.a == a) strip.pause(); }
    public void onActivityDestroyed(Activity a) {
        if (strip != null && strip.a == a) { strip.stop(); strip = null; }
    }

    private static final class Strip implements Runnable {
        // 1 = eligible to display docked banner, 0 = hide.
        static final String CHECK_JS = """
            (() => {
              const scr=document.querySelector('.screen.active');
              const nav=document.querySelector('.bottom-nav');
              const on=e=>!!e && e.getClientRects().length>0 && getComputedStyle(e).visibility!=='hidden';
              const id=scr&&scr.id;
              if((id!=='screen-home'&&id!=='screen-profile'&&id!=='screen-journal')||!on(scr)||!on(nav)
                ||!document.body.classList.contains('app-revealed')
                ||document.body.classList.contains('is-mushaf-reading')
                ||document.fullscreenElement)return 0;
              if([...document.querySelectorAll('dialog[open],[aria-modal="true"],.picker-sheet-backdrop,.mushaf-drawer-backdrop,.ws-color-backdrop,.app-splash,.home-hadith-archive[open]')].some(on))return 0;
              const n=nav.getBoundingClientRect();
              if(n.bottom<innerHeight-2)return 0;
              const hit=document.elementFromPoint(innerWidth/2,n.top+n.height/2);
              if(!hit||!hit.closest('.bottom-nav'))return 0;
              return 1;
            })()
            """;
        static final String TRUSTED = "https://appassets.androidplatform.net/assets/www/";

        final Activity a;
        final FrameLayout root, box;
        final WebView web;
        final View line;
        final String adUnitId;
        final Runnable loadTask = this::load;
        AdView banner;
        AdSize size;
        int sizeWidth, lastBg;
        boolean stopped, paused, eligible, shown, loaded, loading, adhan;
        long retryAt, nextAdhanCheck;

        Strip(Activity a, FrameLayout root, WebView web, String adUnitId) {
            this.a = a; this.root = root; this.web = web; this.adUnitId = adUnitId;
            box = new FrameLayout(a);
            box.setVisibility(View.GONE);
            box.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
            line = new View(a);
            box.addView(line, new FrameLayout.LayoutParams(-1, Math.max(1, dp(1) / 2), Gravity.TOP));
            root.addView(box, new FrameLayout.LayoutParams(-1, dp(60), Gravity.BOTTOM));
            web.post(this);
        }

        int dp(int n) { return Math.round(n * a.getResources().getDisplayMetrics().density); }
        int contentWidth() { return root.getWidth() - root.getPaddingLeft() - root.getPaddingRight(); }
        int stripPx() { ensureSize(); return size.getHeightInPixels(a) + dp(7); }

        void ensureSize() {
            int w = contentWidth();
            if (w <= 0 || (size != null && w == sizeWidth)) return;
            sizeWidth = w;
            int wDp = Math.max(320, Math.round(w / a.getResources().getDisplayMetrics().density));
            size = AdSize.getCurrentOrientationAnchoredAdaptiveBannerAdSize(a, wDp);
            if (banner != null) {
                applyVisible(false);
                box.removeView(banner);
                banner.destroy();
                banner = null;
                loaded = false;
                loading = false;
            }
            box.getLayoutParams().height = stripPx();
            box.requestLayout();
        }

        @SuppressWarnings("deprecation")
        boolean nativeOk() {
            if (stopped || paused || !web.isShown()) return false;
            String url = web.getUrl();
            if (url == null || !url.startsWith(TRUSTED)) return false;
            int h = root.getHeight() - root.getPaddingTop() - root.getPaddingBottom();
            if (contentWidth() < dp(320) || h < dp(520)) return false;
            WindowInsetsCompat insets = ViewCompat.getRootWindowInsets(root);
            if (insets != null && insets.isVisible(WindowInsetsCompat.Type.ime())) return false;
            long now = SystemClock.elapsedRealtime();
            if (now >= nextAdhanCheck) {
                nextAdhanCheck = now + 500; adhan = false;
                ActivityManager am = a.getSystemService(ActivityManager.class);
                if (am != null) {
                    for (ActivityManager.RunningServiceInfo s : am.getRunningServices(Integer.MAX_VALUE))
                        if (AdhanPlaybackService.class.getName().equals(s.service.getClassName())) adhan = true;
                }
            }
            return !adhan;
        }

        public void run() {
            if (stopped || paused) return;
            if (!nativeOk()) { eligible = false; applyVisible(false); again(); return; }
            web.evaluateJavascript(CHECK_JS, r -> {
                if (stopped || paused) return;
                boolean want = "1".equals(r) && nativeOk();
                eligible = want;
                if (!want) {
                    applyVisible(false);
                } else {
                    ensureSize();
                    if (loaded) {
                        applyVisible(true);
                    } else if (!loading && SystemClock.elapsedRealtime() >= retryAt) {
                        load();
                    }
                }
                again();
            });
        }
        void again() { web.removeCallbacks(this); if (!stopped && !paused) web.postDelayed(this, 150); }

        void theme() {
            int bg = root.getBackground() instanceof ColorDrawable c ? c.getColor() : Color.WHITE;
            if (bg == lastBg) return;
            lastBg = bg;
            boolean dark = (Color.red(bg) * 299 + Color.green(bg) * 587 + Color.blue(bg) * 114) / 1000 < 128;
            box.setBackgroundColor(dark ? 0xFF1C1A18 : 0xFFFDFBF7);
            line.setBackgroundColor(dark ? 0x40C9A45C : 0x3D9C7A3C);
        }

        void applyVisible(boolean yes) {
            if (yes) { ensureSize(); if (!loaded) return; theme(); }
            if (shown == yes) return;
            shown = yes;
            box.setVisibility(yes ? View.VISIBLE : View.GONE);
            FrameLayout.LayoutParams p = (FrameLayout.LayoutParams) web.getLayoutParams();
            int margin = yes ? stripPx() : 0;
            if (p.bottomMargin != margin) { p.bottomMargin = margin; web.setLayoutParams(p); }
            if (banner != null) { if (yes) banner.resume(); else banner.pause(); }
        }

        void load() {
            if (stopped || paused) { loading = false; return; }
            loading = true;
            if (!sdkReady) {
                if (!sdkStarted) { sdkStarted = true; MobileAds.initialize(a.getApplicationContext(), s -> sdkReady = true); }
                web.removeCallbacks(loadTask);
                web.postDelayed(loadTask, 200);
                return;
            }
            ensureSize();
            if (size == null) { loading = false; return; }
            if (banner == null) {
                banner = new AdView(a);
                banner.setAdUnitId(adUnitId);
                banner.setAdSize(size);
                banner.setAdListener(new AdListener() {
                    @Override public void onAdLoaded() {
                        loading = false;
                        loaded = true;
                        if (eligible && nativeOk()) applyVisible(true);
                    }
                    @Override public void onAdFailedToLoad(LoadAdError err) {
                        loading = false;
                        loaded = false;
                        retryAt = SystemClock.elapsedRealtime() + 60_000;
                        applyVisible(false);
                    }
                });
                box.addView(banner, new FrameLayout.LayoutParams(-2, size.getHeightInPixels(a), Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL));
            }
            Bundle extras = new Bundle();
            extras.putString("npa", "1");
            banner.loadAd(new AdRequest.Builder().addNetworkExtrasBundle(AdMobAdapter.class, extras).build());
        }

        void resume() { paused = false; if (banner != null && shown) banner.resume(); again(); }
        void pause() { paused = true; web.removeCallbacks(this); if (banner != null && shown) banner.pause(); }
        void stop() {
            stopped = true;
            web.removeCallbacks(this); web.removeCallbacks(loadTask);
            applyVisible(false);
            if (banner != null) { banner.destroy(); banner = null; }
            root.removeView(box);
        }
    }
}
