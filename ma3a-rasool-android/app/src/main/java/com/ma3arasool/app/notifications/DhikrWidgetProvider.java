package com.ma3arasool.app.notifications;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.view.View;
import android.widget.RemoteViews;

import com.ma3arasool.app.R;

/** Glass Rotating Dhikr Card Widget with 1-tap next dhikr refresh. */
public class DhikrWidgetProvider extends AppWidgetProvider {

    public static final String ACTION_NEXT_DHIKR = "com.ma3arasool.app.action.WIDGET_NEXT_DHIKR";

    private static final String[] DHIKR_LIST = {
            "اللَّهُمَّ صَلِّ وَسَلِّمْ عَلَى نَبِيِّنَا مُحَمَّدٍ ﷺ",
            "سُبْحَانَ اللَّهِ وَبِحَمْدِهِ، سُبْحَانَ اللَّهِ الْعَظِيمِ",
            "لَا إِلَهَ إِلَّا أَنْتَ سُبْحَانَكَ إِنِّي كُنْتُ مِنَ الظَّالِمِينَ",
            "أَسْتَغْفِرُ اللَّهَ الْعَظِيمَ وَأَتُوبُ إِلَيْهِ",
            "لَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِاللَّهِ الْعَلِيِّ الْعَظِيمِ",
            "حَسْبُنَا اللَّهُ وَنِعْمَ الْوَكِيلُ",
            "يَا حَيُّ يَا قَيُّومُ بِرَحْمَتِكَ أَسْتَغِيثُ",
            "اللَّهُمَّ أَعِنِّي عَلَى ذِكْرِكَ وَشُكْرِكَ وَحُسْنِ عِبَادَتِكَ",
            "رَبَّنَا آتِنَا فِي الدُّنْيَا حَسَنَةً وَفِي الْآخِرَةِ حَسَنَةً وَقِنَا عَذَابَ النَّارِ",
            "اللَّهُمَّ إِنَّكَ عَفُوٌّ تُحِبُّ الْعَفْوَ فَاعْفُ عَنِّي"
    };

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (context != null && intent != null && ACTION_NEXT_DHIKR.equals(intent.getAction())) {
            int cur = NotificationHelper.prefs(context).getInt(NotificationHelper.KEY_WIDGET_DHIKR_INDEX, 0);
            int nextIdx = (cur + 1) % DHIKR_LIST.length;
            NotificationHelper.prefs(context).edit()
                    .putInt(NotificationHelper.KEY_WIDGET_DHIKR_INDEX, nextIdx)
                    .commit();
            updateAllWidgets(context);
        }
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        updateWidgets(context, appWidgetManager, appWidgetIds);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager appWidgetManager, int appWidgetId, android.os.Bundle newOptions) {
        updateWidgets(context, appWidgetManager, new int[]{appWidgetId});
    }

    public static void updateAllWidgets(Context context) {
        if (context == null) return;
        try {
            AppWidgetManager mgr = AppWidgetManager.getInstance(context);
            if (mgr == null) return;
            int[] ids = mgr.getAppWidgetIds(new ComponentName(context, DhikrWidgetProvider.class));
            if (ids != null && ids.length > 0) {
                updateWidgets(context, mgr, ids);
            }
        } catch (Exception ignored) {}
    }

    public static void updateWidgets(Context context, AppWidgetManager mgr, int[] ids) {
        if (context == null || mgr == null || ids == null) return;
        WidgetConfig cfg = WidgetConfig.load(context, WidgetConfig.TYPE_DHIKR);
        int idx = Math.floorMod(
                NotificationHelper.prefs(context).getInt(NotificationHelper.KEY_WIDGET_DHIKR_INDEX, 0),
                DHIKR_LIST.length
        );
        String dhikrText = DHIKR_LIST[idx];

        Intent nextIntent = new Intent(context, DhikrWidgetProvider.class);
        nextIntent.setAction(ACTION_NEXT_DHIKR);
        PendingIntent nextPi = PendingIntent.getBroadcast(
                context, 122, nextIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        PendingIntent tapPi = cfg.resolveTapIntent(context, 126);

        for (int id : ids) {
            WidgetGlassRenderer.WidgetMetrics m = WidgetGlassRenderer.resolveMetrics(mgr, id, 330, 135);
            Bitmap bg = WidgetGlassRenderer.renderCardForWidget(context, mgr, id, 330, 135, 22f, cfg);
            RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_dhikr);
            if (bg != null) {
                views.setViewVisibility(R.id.w_bg_img, View.VISIBLE);
                views.setImageViewBitmap(R.id.w_bg_img, bg);
            } else {
                views.setViewVisibility(R.id.w_bg_img, View.GONE);
            }

            int padH = WidgetGlassRenderer.scaledPadPx(context, m.isNarrow ? 8f : 12f, m.wScale, 6);
            int padV = WidgetGlassRenderer.scaledPadPx(context, m.isShortRow ? 5f : 8f, m.hScale, 4);
            views.setViewPadding(R.id.w_content, padH, padV, padH, padV);

            float ts = m.textScale;
            views.setTextViewTextSize(R.id.wdk_kicker, android.util.TypedValue.COMPLEX_UNIT_DIP, WidgetGlassRenderer.scaledText(11.5f, ts, 10.5f, 13.5f));
            views.setTextViewTextSize(R.id.wdk_next_btn, android.util.TypedValue.COMPLEX_UNIT_DIP, WidgetGlassRenderer.scaledText(11.5f, ts, 10.5f, 13.5f));
            views.setTextViewTextSize(R.id.wdk_text, android.util.TypedValue.COMPLEX_UNIT_DIP, WidgetGlassRenderer.scaledText(15.5f, ts, 13.5f, 18f));
            views.setViewVisibility(R.id.wdk_top_row, (m.isVeryShort || m.isTinyWidth) ? View.GONE : View.VISIBLE);

            views.setTextViewText(R.id.wdk_text, dhikrText);
            views.setTextColor(R.id.wdk_kicker, cfg.accentColor);
            views.setTextColor(R.id.wdk_next_btn, cfg.accentColor);
            views.setTextColor(R.id.wdk_text, cfg.textColor);
            views.setOnClickPendingIntent(R.id.wdk_next_btn, nextPi);
            if (tapPi != null) {
                views.setOnClickPendingIntent(R.id.wdk_root, tapPi);
            }
            mgr.updateAppWidget(id, views);
        }
    }
}
