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

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/** Image 5: Glass Prayer Progress Bar Widget (Previous Prayer -> RTL Progress Bar -> Next Prayer). */
public class PrayerProgressWidgetProvider extends AppWidgetProvider {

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
            int[] ids = mgr.getAppWidgetIds(new ComponentName(context, PrayerProgressWidgetProvider.class));
            if (ids != null && ids.length > 0) {
                updateWidgets(context, mgr, ids);
            }
        } catch (Exception ignored) {}
    }

    public static void updateWidgets(Context context, AppWidgetManager mgr, int[] ids) {
        if (context == null || mgr == null || ids == null) return;
        WidgetConfig cfg = WidgetConfig.load(context, WidgetConfig.TYPE_PROGRESS);
        JSONObject snapshot = NotificationHelper.readPrayerSnapshot(context);
        JSONObject next = NotificationHelper.resolveNextPrayer(context, false);
        long now = System.currentTimeMillis();
        Locale ar = new Locale("ar", "EG");
        Date nowDate = new Date(now);

        String dayName = snapshot != null ? snapshot.optString("dayName", "") : "";
        if (dayName.isEmpty()) dayName = new SimpleDateFormat("EEEE", ar).format(nowDate);
        String city = snapshot != null ? snapshot.optString("location", "") : "";
        if (city.contains("—")) city = city.split("—")[0].trim();
        if (city.isEmpty()) city = "موقعك";

        String gregFull = snapshot != null ? snapshot.optString("gregorianFull", "") : "";
        if (gregFull.isEmpty()) gregFull = new SimpleDateFormat("d MMMM yyyy", ar).format(nowDate);
        String hijriFull = snapshot != null ? snapshot.optString("hijriFull", "") : "";
        if (hijriFull.isEmpty() && snapshot != null) hijriFull = snapshot.optString("hijriDate", "");

        String prevLabel = "الفجر";
        String prevTimeText = "—";
        long prevMs = now - 3_600_000L;
        String nextLabel = next != null ? next.optString("label", "الصلاة") : "—";
        String nextTimeText = next != null ? stripAmPm(next.optString("timeText", "—")) : "—";
        long nextMs = next != null ? next.optLong("timeMs", now + 3_600_000L) : now + 3_600_000L;

        // Find the most recent prayer from todaySchedule that already passed
        JSONArray today = snapshot != null ? snapshot.optJSONArray("todaySchedule") : null;
        if (today != null) {
            long bestPrevMs = 0L;
            for (int i = 0; i < today.length(); i++) {
                JSONObject row = today.optJSONObject(i);
                if (row == null) continue;
                long t = row.optLong("timeMs", 0L);
                if (t > 0L && t <= now && t > bestPrevMs) {
                    bestPrevMs = t;
                    prevMs = t;
                    prevLabel = row.optString("label", prevLabel);
                    prevTimeText = stripAmPm(row.optString("timeText", prevTimeText));
                }
            }
            if (bestPrevMs == 0L && today.length() > 0) {
                // Before Fajr -> previous prayer was last night's Isha
                JSONObject isha = today.optJSONObject(today.length() - 1);
                if (isha != null) {
                    prevLabel = isha.optString("label", "العشاء");
                    prevTimeText = stripAmPm(isha.optString("timeText", "—"));
                    prevMs = isha.optLong("timeMs", now - 21_600_000L) - 86_400_000L;
                }
            }
        }

        float progress = 0.5f;
        if (nextMs > prevMs) {
            progress = (float) (now - prevMs) / (float) (nextMs - prevMs);
        }
        String remainingText = next != null && nextMs > now
                ? "باقي على " + nextLabel + "  " + WidgetGlassRenderer.formatShortRemaining(nextMs - now)
                : "افتح لتحديث المواقيت";
        PendingIntent tapPi = cfg.resolveTapIntent(context, 123);

        for (int id : ids) {
            WidgetGlassRenderer.WidgetMetrics m = WidgetGlassRenderer.resolveMetrics(mgr, id, 330, 180);
            Bitmap bg = WidgetGlassRenderer.renderCardForWidget(context, mgr, id, 330, 180, 22f, cfg);
            RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_prayer_progress);
            if (bg != null) {
                views.setViewVisibility(R.id.w_bg_img, View.VISIBLE);
                views.setImageViewBitmap(R.id.w_bg_img, bg);
            } else {
                views.setViewVisibility(R.id.w_bg_img, View.GONE);
            }
            int barW = Math.max(100, m.widthDp - 24);
            int barH = m.isShortRow ? 6 : 7;
            Bitmap bar = WidgetGlassRenderer.renderRtlProgressBar(context, barW, barH, progress, cfg.textColor);
            views.setImageViewBitmap(R.id.wp_progress_img, bar);

            int padH = WidgetGlassRenderer.scaledPadPx(context, m.isNarrow ? 10f : 14f, m.wScale, 8);
            int padV = WidgetGlassRenderer.scaledPadPx(context, m.isShortRow ? 6f : 10f, m.hScale, 5);
            views.setViewPadding(R.id.w_content, padH, padV, padH, padV);

            // Shed auxiliary top/bottom rows first on 1-row widgets so core prayer names & times stay bold without zooming out!
            float ts = m.textScale;
            views.setTextViewTextSize(R.id.wp_weekday, android.util.TypedValue.COMPLEX_UNIT_DIP, WidgetGlassRenderer.scaledText(12f, ts, 11f, 13.5f));
            views.setTextViewTextSize(R.id.wp_city, android.util.TypedValue.COMPLEX_UNIT_DIP, WidgetGlassRenderer.scaledText(12f, ts, 11f, 13.5f));
            views.setTextViewTextSize(R.id.wp_prev_name, android.util.TypedValue.COMPLEX_UNIT_DIP, WidgetGlassRenderer.scaledText(m.isNarrow ? 17f : 19.5f, ts, 15f, 22f));
            views.setTextViewTextSize(R.id.wp_next_name, android.util.TypedValue.COMPLEX_UNIT_DIP, WidgetGlassRenderer.scaledText(m.isNarrow ? 17f : 19.5f, ts, 15f, 22f));
            views.setTextViewTextSize(R.id.wp_prev_time, android.util.TypedValue.COMPLEX_UNIT_DIP, WidgetGlassRenderer.scaledText(15f, ts, 13f, 17f));
            views.setTextViewTextSize(R.id.wp_next_time, android.util.TypedValue.COMPLEX_UNIT_DIP, WidgetGlassRenderer.scaledText(15f, ts, 13f, 17f));
            views.setTextViewTextSize(R.id.wp_remaining, android.util.TypedValue.COMPLEX_UNIT_DIP, WidgetGlassRenderer.scaledText(12.5f, ts, 11f, 14f));
            views.setTextViewTextSize(R.id.wp_greg_date, android.util.TypedValue.COMPLEX_UNIT_DIP, WidgetGlassRenderer.scaledText(11.5f, ts, 10.5f, 13f));
            views.setTextViewTextSize(R.id.wp_hijri_date, android.util.TypedValue.COMPLEX_UNIT_DIP, WidgetGlassRenderer.scaledText(11.5f, ts, 10.5f, 13f));

            views.setViewVisibility(R.id.wp_top_row, m.isShortRow ? View.GONE : View.VISIBLE);
            views.setViewVisibility(R.id.wp_bottom_row, m.isShortRow ? View.GONE : View.VISIBLE);
            views.setViewVisibility(R.id.wp_remaining, m.widthDp < 175 ? View.GONE : View.VISIBLE);

            views.setTextViewText(R.id.wp_weekday, dayName);
            views.setTextViewText(R.id.wp_city, city);
            views.setTextViewText(R.id.wp_prev_name, prevLabel);
            views.setTextViewText(R.id.wp_next_name, nextLabel);
            views.setTextViewText(R.id.wp_prev_time, prevTimeText);
            views.setTextViewText(R.id.wp_next_time, nextTimeText);
            views.setTextViewText(R.id.wp_remaining, remainingText);
            views.setTextViewText(R.id.wp_greg_date, gregFull);
            views.setTextViewText(R.id.wp_hijri_date, hijriFull);

            views.setTextColor(R.id.wp_weekday, cfg.mutedTextColor());
            views.setTextColor(R.id.wp_city, cfg.mutedTextColor());
            views.setTextColor(R.id.wp_prev_name, cfg.textColor);
            views.setTextColor(R.id.wp_next_name, cfg.textColor);
            views.setTextColor(R.id.wp_prev_time, cfg.textColor);
            views.setTextColor(R.id.wp_next_time, cfg.textColor);
            views.setTextColor(R.id.wp_remaining, cfg.accentColor);
            views.setTextColor(R.id.wp_greg_date, cfg.secondaryTextColor());
            views.setTextColor(R.id.wp_hijri_date, cfg.secondaryTextColor());

            if (tapPi != null) {
                views.setOnClickPendingIntent(R.id.wp_root, tapPi);
            }
            mgr.updateAppWidget(id, views);
        }
    }

    private static String stripAmPm(String t) {
        if (t == null) return "—";
        return t.replace("ص", "").replace("م", "").replace("AM", "").replace("PM", "").trim();
    }
}
