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

/** Image 1 & 7: Glass Calendar Widget (Big Day + Month + Accent Weekday + Secondary Date). */
public class DatePrayerWidgetProvider extends AppWidgetProvider {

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
            int[] ids = mgr.getAppWidgetIds(new ComponentName(context, DatePrayerWidgetProvider.class));
            if (ids != null && ids.length > 0) {
                updateWidgets(context, mgr, ids);
            }
        } catch (Exception ignored) {}
    }

    public static void updateWidgets(Context context, AppWidgetManager mgr, int[] ids) {
        if (context == null || mgr == null || ids == null) return;
        WidgetConfig cfg = WidgetConfig.load(context, WidgetConfig.TYPE_CALENDAR);
        JSONObject snapshot = NotificationHelper.readPrayerSnapshot(context);
        Locale ar = new Locale("ar", "EG");
        Date now = new Date();

        String dayName = snapshot != null ? snapshot.optString("dayName", "") : "";
        if (dayName.isEmpty()) dayName = new SimpleDateFormat("EEEE", ar).format(now);
        String hijriDay = snapshot != null ? snapshot.optString("hijriDay", "") : "";
        String hijriMonth = snapshot != null ? snapshot.optString("hijriMonth", "") : "";
        String gregDay = snapshot != null ? snapshot.optString("gregDay", "") : "";
        String gregMonth = snapshot != null ? snapshot.optString("gregMonth", "") : "";
        if (gregDay.isEmpty()) gregDay = new SimpleDateFormat("d", Locale.US).format(now);
        if (gregMonth.isEmpty()) gregMonth = new SimpleDateFormat("MMMM", ar).format(now);
        if (hijriDay.isEmpty()) hijriDay = gregDay;
        if (hijriMonth.isEmpty()) hijriMonth = gregMonth;

        String bigDay;
        String bigMonth;
        String subDate;
        if ("gregorian".equals(cfg.contentMode)) {
            bigDay = gregDay;
            bigMonth = gregMonth;
            subDate = "";
        } else if ("both".equals(cfg.contentMode)) {
            bigDay = hijriDay;
            bigMonth = hijriMonth;
            subDate = gregDay + " " + gregMonth;
        } else {
            // Default "hijri" matches Image 1 (Big Hijri day + Hijri month + Accent weekday + Gregorian underneath)
            bigDay = hijriDay;
            bigMonth = hijriMonth;
            subDate = gregDay + " " + gregMonth;
        }

        PendingIntent tapPi = cfg.resolveTapIntent(context, 121);

        for (int id : ids) {
            WidgetGlassRenderer.WidgetMetrics m = WidgetGlassRenderer.resolveMetrics(mgr, id, 200, 155);
            Bitmap bg = WidgetGlassRenderer.renderCardForWidget(context, mgr, id, 200, 155, 22f, cfg);
            RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_date_prayer);
            if (bg != null) {
                views.setViewVisibility(R.id.w_bg_img, View.VISIBLE);
                views.setImageViewBitmap(R.id.w_bg_img, bg);
            } else {
                views.setViewVisibility(R.id.w_bg_img, View.GONE);
            }

            int padH = WidgetGlassRenderer.scaledPadPx(context, m.isNarrow ? 8f : 12f, m.wScale, 5);
            int padV = WidgetGlassRenderer.scaledPadPx(context, m.isShortRow ? 5f : 8f, m.hScale, 4);
            views.setViewPadding(R.id.w_content, padH, padV, padH, padV);

            float ts = m.textScale;
            float dayBase = m.isShortRow ? 38f : 44f;
            views.setTextViewTextSize(R.id.wd_big_day, android.util.TypedValue.COMPLEX_UNIT_DIP, WidgetGlassRenderer.scaledText(dayBase, ts, 32f, 48f));
            views.setTextViewTextSize(R.id.wd_month, android.util.TypedValue.COMPLEX_UNIT_DIP, WidgetGlassRenderer.scaledText(16.5f, ts, 13.5f, 19f));
            views.setTextViewTextSize(R.id.wd_weekday, android.util.TypedValue.COMPLEX_UNIT_DIP, WidgetGlassRenderer.scaledText(15.5f, ts, 13f, 18f));
            views.setTextViewTextSize(R.id.wd_sub_date, android.util.TypedValue.COMPLEX_UNIT_DIP, WidgetGlassRenderer.scaledText(13f, ts, 11f, 15f));

            views.setTextViewText(R.id.wd_big_day, bigDay);
            views.setTextViewText(R.id.wd_month, bigMonth);
            views.setTextViewText(R.id.wd_weekday, dayName);

            views.setTextColor(R.id.wd_big_day, cfg.textColor);
            views.setTextColor(R.id.wd_month, cfg.textColor);
            views.setTextColor(R.id.wd_weekday, cfg.accentColor);
            views.setTextColor(R.id.wd_sub_date, cfg.secondaryTextColor());

            if (subDate.isEmpty() || m.isVeryShort) {
                views.setViewVisibility(R.id.wd_sub_date, View.GONE);
            } else {
                views.setViewVisibility(R.id.wd_sub_date, View.VISIBLE);
                views.setTextViewText(R.id.wd_sub_date, subDate);
            }
            if (m.isTinyWidth) {
                views.setViewVisibility(R.id.wd_meta_col, View.GONE);
            } else {
                views.setViewVisibility(R.id.wd_meta_col, View.VISIBLE);
            }

            if (tapPi != null) {
                views.setOnClickPendingIntent(R.id.wd_root, tapPi);
            }
            mgr.updateAppWidget(id, views);
        }
    }
}
