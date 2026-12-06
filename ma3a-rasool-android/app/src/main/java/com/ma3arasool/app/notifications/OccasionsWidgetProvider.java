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

/** Image 7 left: Glass Islamic Occasions Countdown Card (Ramadan, Eid al-Fitr, Eid al-Adha). */
public class OccasionsWidgetProvider extends AppWidgetProvider {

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
            int[] ids = mgr.getAppWidgetIds(new ComponentName(context, OccasionsWidgetProvider.class));
            if (ids != null && ids.length > 0) {
                updateWidgets(context, mgr, ids);
            }
        } catch (Exception ignored) {}
    }

    public static void updateWidgets(Context context, AppWidgetManager mgr, int[] ids) {
        if (context == null || mgr == null || ids == null) return;
        WidgetConfig cfg = WidgetConfig.load(context, WidgetConfig.TYPE_OCCASIONS);
        WidgetGlassRenderer.Occasions occ = WidgetGlassRenderer.computeIslamicOccasions();
        PendingIntent tapPi = cfg.resolveTapIntent(context, 124);

        for (int id : ids) {
            WidgetGlassRenderer.WidgetMetrics m = WidgetGlassRenderer.resolveMetrics(mgr, id, 190, 165);
            Bitmap bg = WidgetGlassRenderer.renderCardForWidget(context, mgr, id, 190, 165, 22f, cfg);
            RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_occasions);
            if (bg != null) {
                views.setViewVisibility(R.id.w_bg_img, View.VISIBLE);
                views.setImageViewBitmap(R.id.w_bg_img, bg);
            } else {
                views.setViewVisibility(R.id.w_bg_img, View.GONE);
            }

            int padH = WidgetGlassRenderer.scaledPadPx(context, m.isNarrow ? 10f : 12f, m.wScale, 6);
            int padV = WidgetGlassRenderer.scaledPadPx(context, m.isShortRow ? 5f : 8f, m.hScale, 4);
            views.setViewPadding(R.id.w_content, padH, padV, padH, padV);

            float ts = m.textScale;
            float lblSp = WidgetGlassRenderer.scaledText(14.5f, ts, 12.5f, 16.5f);
            float valSp = WidgetGlassRenderer.scaledText(16.5f, ts, 14f, 19f);
            views.setTextViewTextSize(R.id.wo_header_days, android.util.TypedValue.COMPLEX_UNIT_DIP, WidgetGlassRenderer.scaledText(11.5f, ts, 10.5f, 13f));
            views.setTextViewTextSize(R.id.wo_lbl_ramadan, android.util.TypedValue.COMPLEX_UNIT_DIP, lblSp);
            views.setTextViewTextSize(R.id.wo_lbl_fitr, android.util.TypedValue.COMPLEX_UNIT_DIP, lblSp);
            views.setTextViewTextSize(R.id.wo_lbl_adha, android.util.TypedValue.COMPLEX_UNIT_DIP, lblSp);
            views.setTextViewTextSize(R.id.wo_val_ramadan, android.util.TypedValue.COMPLEX_UNIT_DIP, valSp);
            views.setTextViewTextSize(R.id.wo_val_fitr, android.util.TypedValue.COMPLEX_UNIT_DIP, valSp);
            views.setTextViewTextSize(R.id.wo_val_adha, android.util.TypedValue.COMPLEX_UNIT_DIP, valSp);
            views.setViewVisibility(R.id.wo_header_days, m.isShortRow ? View.GONE : View.VISIBLE);

            views.setTextViewText(R.id.wo_val_ramadan, String.valueOf(occ.daysToRamadan));
            views.setTextViewText(R.id.wo_val_fitr, String.valueOf(occ.daysToEidFitr));
            views.setTextViewText(R.id.wo_val_adha, String.valueOf(occ.daysToEidAdha));

            views.setTextColor(R.id.wo_header_days, cfg.mutedTextColor());
            views.setTextColor(R.id.wo_lbl_ramadan, cfg.textColor);
            views.setTextColor(R.id.wo_lbl_fitr, cfg.textColor);
            views.setTextColor(R.id.wo_lbl_adha, cfg.textColor);
            views.setTextColor(R.id.wo_val_ramadan, cfg.accentColor);
            views.setTextColor(R.id.wo_val_fitr, cfg.accentColor);
            views.setTextColor(R.id.wo_val_adha, cfg.accentColor);

            if (tapPi != null) {
                views.setOnClickPendingIntent(R.id.wo_root, tapPi);
            }
            mgr.updateAppWidget(id, views);
        }
    }
}
