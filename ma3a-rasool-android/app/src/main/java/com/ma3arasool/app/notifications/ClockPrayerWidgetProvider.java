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

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/** Image 8: Glass Minimalist Analog + Digital Clock + Date + Next Prayer Widget. */
public class ClockPrayerWidgetProvider extends AppWidgetProvider {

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
            int[] ids = mgr.getAppWidgetIds(new ComponentName(context, ClockPrayerWidgetProvider.class));
            if (ids != null && ids.length > 0) {
                updateWidgets(context, mgr, ids);
            }
        } catch (Exception ignored) {}
    }

    public static void updateWidgets(Context context, AppWidgetManager mgr, int[] ids) {
        if (context == null || mgr == null || ids == null) return;
        WidgetConfig cfg = WidgetConfig.load(context, WidgetConfig.TYPE_CLOCK);
        JSONObject snapshot = NotificationHelper.readPrayerSnapshot(context);
        JSONObject next = NotificationHelper.resolveNextPrayer(context, true);
        Locale ar = new Locale("ar", "EG");
        Date now = new Date();

        String dateStr = snapshot != null ? snapshot.optString("gregorianDate", "") : "";
        if (dateStr.isEmpty()) {
            dateStr = new SimpleDateFormat("EEEE، d MMMM", ar).format(now);
        }
        String nextLine = "حدد موقعك";
        if (next != null) {
            String lbl = next.optString("label", "");
            String tm = next.optString("timeText", "").replace("ص", "").replace("م", "").replace("AM", "").replace("PM", "").trim();
            nextLine = lbl + "  " + tm;
        }

        PendingIntent tapPi = cfg.resolveTapIntent(context, 125);

        for (int id : ids) {
            WidgetGlassRenderer.WidgetMetrics m = WidgetGlassRenderer.resolveMetrics(mgr, id, 330, 175);
            Bitmap bg = WidgetGlassRenderer.renderCardForWidget(context, mgr, id, 330, 175, 22f, cfg);
            RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_clock_prayer);
            if (bg != null) {
                views.setViewVisibility(R.id.w_bg_img, View.VISIBLE);
                views.setImageViewBitmap(R.id.w_bg_img, bg);
            } else {
                views.setViewVisibility(R.id.w_bg_img, View.GONE);
            }

            int padH = WidgetGlassRenderer.scaledPadPx(context, m.isNarrow ? 8f : 12f, m.wScale, 6);
            int padV = WidgetGlassRenderer.scaledPadPx(context, m.isShortRow ? 5f : 8f, m.hScale, 4);
            views.setViewPadding(R.id.w_content, padH, padV, padH, padV);

            // Hide analog dial on narrow cards so digital clock + date + prayer stay bold without zooming out!
            boolean showAnalog = m.widthDp >= 235 && !m.isVeryShort;
            views.setViewVisibility(R.id.wcl_analog, showAnalog ? View.VISIBLE : View.GONE);
            if (showAnalog && android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.S) {
                float clockDp = m.isShortRow
                        ? Math.max(54f, Math.min(72f, m.heightDp * 0.58f))
                        : Math.max(76f, Math.min(104f, Math.min(m.heightDp * 0.56f, m.widthDp * 0.30f)));
                views.setViewLayoutWidth(R.id.wcl_analog, clockDp, android.util.TypedValue.COMPLEX_UNIT_DIP);
                views.setViewLayoutHeight(R.id.wcl_analog, clockDp, android.util.TypedValue.COMPLEX_UNIT_DIP);
            }

            float ts = m.textScale;
            float digitalBase = m.isShortRow ? 31f : 36f;
            views.setTextViewTextSize(R.id.wcl_digital, android.util.TypedValue.COMPLEX_UNIT_DIP, WidgetGlassRenderer.scaledText(digitalBase, ts, 26f, 40f));
            views.setTextViewTextSize(R.id.wcl_date, android.util.TypedValue.COMPLEX_UNIT_DIP, WidgetGlassRenderer.scaledText(12.5f, ts, 11f, 14f));
            views.setTextViewTextSize(R.id.wcl_next_prayer, android.util.TypedValue.COMPLEX_UNIT_DIP, WidgetGlassRenderer.scaledText(14.5f, ts, 12.5f, 17f));
            views.setViewVisibility(R.id.wcl_date, m.isVeryShort ? View.GONE : View.VISIBLE);

            views.setTextViewText(R.id.wcl_date, dateStr);
            views.setTextViewText(R.id.wcl_next_prayer, nextLine);

            views.setTextColor(R.id.wcl_digital, cfg.textColor);
            views.setTextColor(R.id.wcl_date, cfg.secondaryTextColor());
            views.setTextColor(R.id.wcl_next_prayer, cfg.accentColor);

            if (tapPi != null) {
                views.setOnClickPendingIntent(R.id.wcl_root, tapPi);
            }
            mgr.updateAppWidget(id, views);
        }
    }
}
