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

/** Image 6: Glass 5/6 Prayer Times Table Widget (City · Weekday · Hijri + Columns + Accent Next Prayer + Countdown). */
public class PrayerTableWidgetProvider extends AppWidgetProvider {

    private static final int[] COL_IDS = {
            R.id.wt_col_0, R.id.wt_col_1, R.id.wt_col_2, R.id.wt_col_3, R.id.wt_col_4, R.id.wt_col_5
    };
    private static final int[] LBL_IDS = {
            R.id.wt_lbl_0, R.id.wt_lbl_1, R.id.wt_lbl_2, R.id.wt_lbl_3, R.id.wt_lbl_4, R.id.wt_lbl_5
    };
    private static final int[] TM_IDS = {
            R.id.wt_tm_0, R.id.wt_tm_1, R.id.wt_tm_2, R.id.wt_tm_3, R.id.wt_tm_4, R.id.wt_tm_5
    };
    private static final String[] DEFAULT_LABELS = {"الفجر", "الشروق", "الظهر", "العصر", "المغرب", "العشاء"};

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
            int[] ids = mgr.getAppWidgetIds(new ComponentName(context, PrayerTableWidgetProvider.class));
            if (ids != null && ids.length > 0) {
                updateWidgets(context, mgr, ids);
            }
        } catch (Exception ignored) {}
    }

    public static void updateWidgets(Context context, AppWidgetManager mgr, int[] ids) {
        if (context == null || mgr == null || ids == null) return;
        WidgetConfig cfg = WidgetConfig.load(context, WidgetConfig.TYPE_TABLE);
        JSONObject snapshot = NotificationHelper.readPrayerSnapshot(context);
        JSONObject next = NotificationHelper.resolveNextPrayer(context, true);
        long now = System.currentTimeMillis();
        Locale ar = new Locale("ar", "EG");
        Date nowDate = new Date(now);

        String city = snapshot != null ? snapshot.optString("location", "") : "";
        if (city.contains("—")) city = city.split("—")[0].trim();
        if (city.isEmpty()) city = "موقعك";
        String weekday = snapshot != null ? snapshot.optString("dayName", "") : "";
        if (weekday.isEmpty()) weekday = new SimpleDateFormat("EEEE", ar).format(nowDate);
        String hijri = snapshot != null ? snapshot.optString("hijriDate", "") : "";
        if (hijri.isEmpty()) hijri = new SimpleDateFormat("d MMMM", ar).format(nowDate);

        String nextLabel = next != null ? next.optString("label", "") : "";
        long nextMs = next != null ? next.optLong("timeMs", 0L) : 0L;
        String remainingText = (next != null && nextMs > now)
                ? "باقي على " + nextLabel + "  " + WidgetGlassRenderer.formatShortRemaining(nextMs - now)
                : "افتح لتحديد موقعك";

        JSONArray schedule = snapshot != null ? snapshot.optJSONArray("todaySchedule") : null;
        boolean includeSunrise = "six".equals(cfg.contentMode);
        PendingIntent tapPi = cfg.resolveTapIntent(context, 120);

        for (int id : ids) {
            WidgetGlassRenderer.WidgetMetrics m = WidgetGlassRenderer.resolveMetrics(mgr, id, 330, 180);
            Bitmap bg = WidgetGlassRenderer.renderCardForWidget(context, mgr, id, 330, 180, 22f, cfg);
            RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_prayer_table);
            if (bg != null) {
                views.setViewVisibility(R.id.w_bg_img, View.VISIBLE);
                views.setImageViewBitmap(R.id.w_bg_img, bg);
            } else {
                views.setViewVisibility(R.id.w_bg_img, View.GONE);
            }

            int padH = WidgetGlassRenderer.scaledPadPx(context, m.isNarrow ? 6f : 10f, m.wScale, 4);
            int padV = WidgetGlassRenderer.scaledPadPx(context, m.isShortRow ? 5f : 8f, m.hScale, 4);
            views.setViewPadding(R.id.w_content, padH, padV, padH, padV);

            // Keep prayer column text crisp and bold; shed header row on 1-row widgets instead of zooming out!
            float ts = m.textScale;
            float widthFactor = Math.max(0.84f, Math.min(1.06f, 1.0f + (m.wScale - 1.0f) * 0.25f));
            float colLblSp = WidgetGlassRenderer.scaledText(includeSunrise ? 11.5f : 13f, widthFactor, 10.5f, 14.5f);
            float colTmSp = WidgetGlassRenderer.scaledText(includeSunrise ? 12f : 13.8f, widthFactor, 11f, 15.5f);

            views.setTextViewTextSize(R.id.wt_city, android.util.TypedValue.COMPLEX_UNIT_DIP, WidgetGlassRenderer.scaledText(14.5f, ts, 12.5f, 16.5f));
            views.setTextViewTextSize(R.id.wt_weekday, android.util.TypedValue.COMPLEX_UNIT_DIP, WidgetGlassRenderer.scaledText(17f, ts, 14.5f, 19.5f));
            views.setTextViewTextSize(R.id.wt_hijri, android.util.TypedValue.COMPLEX_UNIT_DIP, WidgetGlassRenderer.scaledText(14.5f, ts, 12.5f, 16.5f));
            views.setTextViewTextSize(R.id.wt_remaining, android.util.TypedValue.COMPLEX_UNIT_DIP, WidgetGlassRenderer.scaledText(13f, ts, 11.5f, 15f));

            views.setViewVisibility(R.id.wt_header_row, m.isShortRow ? View.GONE : View.VISIBLE);
            views.setViewVisibility(R.id.wt_divider, m.isShortRow ? View.GONE : View.VISIBLE);
            views.setViewVisibility(R.id.wt_hijri, m.widthDp < 245 ? View.GONE : View.VISIBLE);

            views.setTextViewText(R.id.wt_city, city);
            views.setTextViewText(R.id.wt_weekday, weekday);
            views.setTextViewText(R.id.wt_hijri, hijri);
            views.setTextViewText(R.id.wt_remaining, remainingText);

            views.setTextColor(R.id.wt_city, cfg.mutedTextColor());
            views.setTextColor(R.id.wt_weekday, cfg.textColor);
            views.setTextColor(R.id.wt_hijri, cfg.mutedTextColor());
            views.setTextColor(R.id.wt_remaining, cfg.accentColor);

            for (int i = 0; i < 6; i++) {
                // Index 1 is Sunrise -> hide if user chose 5 prayers (matches Image 6!)
                if (i == 1 && !includeSunrise) {
                    views.setViewVisibility(COL_IDS[i], View.GONE);
                    continue;
                }
                views.setViewVisibility(COL_IDS[i], View.VISIBLE);
                String lbl = DEFAULT_LABELS[i];
                String tm = "—";
                if (schedule != null && i < schedule.length()) {
                    JSONObject row = schedule.optJSONObject(i);
                    if (row != null) {
                        String rowLbl = row.optString("label", "");
                        String rowTm = row.optString("timeText", "");
                        if (!rowLbl.isEmpty()) lbl = rowLbl;
                        if (!rowTm.isEmpty()) {
                            tm = rowTm.replace("ص", "").replace("م", "").replace("AM", "").replace("PM", "").trim();
                        }
                    }
                }
                boolean isNext = !nextLabel.isEmpty() && nextLabel.equals(lbl);
                views.setTextViewText(LBL_IDS[i], lbl);
                views.setTextViewText(TM_IDS[i], tm);
                views.setTextViewTextSize(LBL_IDS[i], android.util.TypedValue.COMPLEX_UNIT_DIP, colLblSp);
                views.setTextViewTextSize(TM_IDS[i], android.util.TypedValue.COMPLEX_UNIT_DIP, colTmSp);
                views.setTextColor(LBL_IDS[i], isNext ? cfg.accentColor : cfg.textColor);
                views.setTextColor(TM_IDS[i], isNext ? cfg.accentColor : cfg.textColor);
            }

            if (tapPi != null) {
                views.setOnClickPendingIntent(R.id.wt_root, tapPi);
            }
            mgr.updateAppWidget(id, views);
        }
    }
}
