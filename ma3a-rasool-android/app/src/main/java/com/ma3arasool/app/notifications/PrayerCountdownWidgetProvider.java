package com.ma3arasool.app.notifications;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.graphics.Bitmap;
import android.view.View;
import android.widget.RemoteViews;

import com.ma3arasool.app.R;

import org.json.JSONObject;

/** Image 7 bottom: Sleek Frosted Glass Sentence Pill ("أذان الظهر بعد ساعتين و31 دقيقة"). */
public class PrayerCountdownWidgetProvider extends AppWidgetProvider {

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
            int[] ids = mgr.getAppWidgetIds(new ComponentName(context, PrayerCountdownWidgetProvider.class));
            if (ids != null && ids.length > 0) {
                updateWidgets(context, mgr, ids);
            }
        } catch (Exception ignored) {}
    }

    public static void updateWidgets(Context context, AppWidgetManager mgr, int[] ids) {
        if (context == null || mgr == null || ids == null) return;
        WidgetConfig cfg = WidgetConfig.load(context, WidgetConfig.TYPE_COUNTDOWN);
        JSONObject next = NotificationHelper.resolveNextPrayer(context, true);
        long now = System.currentTimeMillis();

        String sentence = "افتح «مع الرسول ﷺ» لتحديد مواقيت الصلاة";
        if (next != null) {
            String label = next.optString("label", "");
            long timeMs = next.optLong("timeMs", 0L);
            if (!label.isEmpty() && timeMs > now) {
                sentence = "أذان " + label + " بعد " + WidgetGlassRenderer.formatNaturalRemaining(timeMs - now);
            }
        }

        PendingIntent tapPi = cfg.resolveTapIntent(context, 108);

        for (int id : ids) {
            WidgetGlassRenderer.WidgetMetrics m = WidgetGlassRenderer.resolveMetrics(mgr, id, 330, 110);
            Bitmap bg = WidgetGlassRenderer.renderCardForWidget(context, mgr, id, 330, 110, 26f, cfg);
            RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_prayer_countdown);
            if (bg != null) {
                views.setViewVisibility(R.id.w_bg_img, View.VISIBLE);
                views.setImageViewBitmap(R.id.w_bg_img, bg);
            } else {
                views.setViewVisibility(R.id.w_bg_img, View.GONE);
            }

            int padH = WidgetGlassRenderer.scaledPadPx(context, m.isNarrow ? 8f : 12f, m.wScale, 6);
            int padV = WidgetGlassRenderer.scaledPadPx(context, 6f, m.hScale, 4);
            views.setViewPadding(R.id.w_content, padH, padV, padH, padV);

            float txtSp = WidgetGlassRenderer.scaledText(15.5f, m.textScale, 13f, 18f);
            views.setTextViewTextSize(R.id.widget_sentence, android.util.TypedValue.COMPLEX_UNIT_DIP, txtSp);

            views.setTextViewText(R.id.widget_sentence, sentence);
            views.setTextColor(R.id.widget_sentence, cfg.textColor);

            if (tapPi != null) {
                views.setOnClickPendingIntent(R.id.widget_root, tapPi);
            }
            mgr.updateAppWidget(id, views);
        }
    }
}
