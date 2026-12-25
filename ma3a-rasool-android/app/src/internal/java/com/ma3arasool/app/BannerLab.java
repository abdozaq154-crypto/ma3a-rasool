package com.ma3arasool.app;

import android.app.Activity;
import android.app.ActivityManager;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.widget.*;
import com.google.android.gms.ads.*;
import com.google.ads.mediation.admob.AdMobAdapter;
import com.ma3arasool.app.notifications.AdhanPlaybackService;

// Internal source set only. Never accept a placement or an ID from an Intent.
public final class BannerLab extends Activity {
    private static final String DEMO = "ca-app-pub-3940256099942544/6300978111";
    private LinearLayout page;
    private TextView status;
    private AdView banner;
    private boolean active;
    private int dp(int n) { return Math.round(n * getResources().getDisplayMetrics().density); }

    private TextView label(String text, int size) {
        TextView t = new TextView(this);
        t.setText(text);
        t.setTextSize(size);
        t.setTextColor(0xff163733);
        t.setGravity(Gravity.CENTER);
        t.setPadding(dp(12),dp(10),dp(12),dp(10));
        page.addView(t);
        return t;
    }

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        page = new LinearLayout(this);
        page.setOrientation(LinearLayout.VERTICAL);
        page.setGravity(Gravity.CENTER);
        page.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        page.setBackgroundColor(0xfff5f5ed);
        page.setPadding(0,dp(44),0,dp(42));
        scroll.addView(page);
        setContentView(scroll);
        label("اختبار داخلي  •  للمختبرين البالغين",15);
        label("معاينة إعلان تجريبي",24);
        label("الاختبار اختياري وخارج وقت الصلاة. عند الموافقة يتصل التطبيق بخدمة Google لطلب نموذج غير ربحي، وقد تُرسَل بيانات تقنية مثل عنوان الإنترنت ومعلومات الجهاز والتشخيص. لا تضغط على الإعلان.",16);
        Button start = new Button(this);
        start.setText("أوافق على الاتصال وبدء الاختبار");
        start.setTextColor(0xffffffff);
        start.setBackgroundColor(0xff12584d);
        page.addView(start);
        Button exit = new Button(this);
        exit.setText("خروج");
        exit.setOnClickListener(v -> finish());
        page.addView(exit);
        status = label("لم يُطلب أي إعلان",15);
        status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        start.setOnClickListener(v -> {
            start.setVisibility(View.GONE);
            if (page.getWidth() < dp(320)) {
                status.setText("مساحة العرض غير كافية"); return;
            }
            guard.run();
            if (!active || isFinishing()) return;
            status.setText("جارٍ تجهيز النموذج…");
            MobileAds.setRequestConfiguration(new RequestConfiguration.Builder()
                .setAgeRestrictedTreatment(AgeRestrictedTreatment.CHILD)
                .setMaxAdContentRating(RequestConfiguration.MAX_AD_CONTENT_RATING_G)
                .setPublisherPrivacyPersonalizationState(
                    RequestConfiguration.PublisherPrivacyPersonalizationState.DISABLED)
                .build());
            MobileAds.initialize(getApplicationContext(), ignored -> runOnUiThread(this::request));
        });
    }

    @SuppressWarnings("deprecation")
    private final Runnable guard = new Runnable() {
        public void run() {
            if (!active) return;
            for (ActivityManager.RunningServiceInfo item :
                    getSystemService(ActivityManager.class).getRunningServices(Integer.MAX_VALUE)) {
                if (AdhanPlaybackService.class.getName().equals(item.service.getClassName())) {
                    closePreview(); finish(); return;
                }
            }
            page.postDelayed(this, 500);
        }
    };

    private void request() {
        if (!active || isFinishing() || banner != null) return;
        banner = new AdView(this);
        banner.setAdUnitId(DEMO);
        banner.setAdSize(AdSize.BANNER);
        banner.setAdListener(new AdListener() {
            @Override public void onAdLoaded() {
                if (!active) return;
                status.setText("نموذج Google التجريبي • ينتهي بعد ٢٠ ثانية");
                page.postDelayed(BannerLab.this::finish,20000);
            }
            @Override public void onAdFailedToLoad(LoadAdError error) {
                if (active) status.setText("تعذّر تحميل النموذج. رمز الخطأ " + error.getCode());
            }
        });
        page.addView(banner,new LinearLayout.LayoutParams(dp(320),dp(50)));
        Bundle flags = new Bundle();
        flags.putString("npa","1");
        banner.loadAd(new AdRequest.Builder().addNetworkExtrasBundle(AdMobAdapter.class,flags).build());
    }

    private void closePreview() {
        active = false;
        page.removeCallbacks(guard);
        if (banner != null) {
            page.removeView(banner);
            banner.destroy();
            banner = null;
        }
    }

    @Override protected void onResume() { super.onResume(); active = true; }
    @Override protected void onPause() { closePreview(); super.onPause(); finish(); }
}
