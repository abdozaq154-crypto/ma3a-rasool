package com.ma3arasool.app.notifications;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Shader;
import android.icu.util.IslamicCalendar;
import android.os.Bundle;

import java.util.Calendar;

/**
 * Renders crisp glassmorphic widget surfaces, specular glass borders, RTL progress bars,
 * natural Arabic countdown text, and live Umm al-Qura Islamic occasions countdowns.
 */
public final class WidgetGlassRenderer {

    private WidgetGlassRenderer() {}

    public static final class WidgetMetrics {
        public final int widthDp;
        public final int heightDp;
        public final float wScale;
        public final float hScale;
        public final float scale;
        /** Calm damped typography scale (0.82f..1.08f) so shrinking never zooms text out into tiny ants. */
        public final float textScale;
        /** True for 1-row widgets across Samsung One UI (~117dp) and standard Android (~55-115dp). */
        public final boolean isShortRow;
        /** True only for ultra-compact heights (<= 84dp). */
        public final boolean isVeryShort;
        /** True for 1-2 column narrow widgets (<= 225dp). */
        public final boolean isNarrow;
        /** True for 1-column widgets (<= 130dp). */
        public final boolean isTinyWidth;

        public WidgetMetrics(
                int wDp,
                int hDp,
                float wScale,
                float hScale,
                float scale,
                float textScale,
                boolean isShortRow,
                boolean isVeryShort,
                boolean isNarrow,
                boolean isTinyWidth
        ) {
            this.widthDp = wDp;
            this.heightDp = hDp;
            this.wScale = wScale;
            this.hScale = hScale;
            this.scale = scale;
            this.textScale = textScale;
            this.isShortRow = isShortRow;
            this.isVeryShort = isVeryShort;
            this.isNarrow = isNarrow;
            this.isTinyWidth = isTinyWidth;
        }
    }

    /** Reads live resized dimensions of a widget from AppWidgetManager and computes calm, anti-zoom-out layout metrics. */
    public static WidgetMetrics resolveMetrics(
            AppWidgetManager mgr,
            int widgetId,
            int designW,
            int designH
    ) {
        int wDp = designW;
        int hDp = designH;
        int semRows = 0;
        int semCols = 0;
        try {
            if (mgr != null) {
                Bundle opts = mgr.getAppWidgetOptions(widgetId);
                if (opts != null) {
                    int minW = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0);
                    int minH = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0);
                    if (minW >= 40) wDp = Math.min(520, minW);
                    if (minH >= 40) hDp = Math.min(520, minH);
                    semRows = opts.getInt("semAppWidgetRowSpan", 0);
                    semCols = opts.getInt("semAppWidgetColumnSpan", 0);
                }
            }
        } catch (Exception ignored) {}
        float wScale = (float) wDp / (float) Math.max(1, designW);
        float hScale = (float) hDp / (float) Math.max(1, designH);
        float rawScale = Math.min(wScale, hScale);
        float scale = Math.max(0.60f, Math.min(1.22f, rawScale));
        // Softly damped text scale: stays rock-steady (~0.88..1.08) so shrinking sheds chrome first instead of zooming text out!
        float damped = 1.0f + (rawScale - 1.0f) * 0.24f;
        float textScale = Math.max(0.82f, Math.min(1.08f, damped));
        boolean isShortRow = (semRows == 1) || (hDp <= 148);
        boolean isVeryShort = hDp <= 84;
        boolean isNarrow = (semCols == 1 || semCols == 2) || (wDp <= 225);
        boolean isTinyWidth = (semCols == 1) || (wDp <= 130);
        return new WidgetMetrics(wDp, hDp, wScale, hScale, scale, textScale, isShortRow, isVeryShort, isNarrow, isTinyWidth);
    }

    public static float scaledText(float baseDp, float scale, float minDp, float maxDp) {
        return Math.max(minDp, Math.min(maxDp, baseDp * scale));
    }

    public static int scaledPadPx(Context ctx, float baseDp, float scale, int minDp) {
        float density = ctx.getResources().getDisplayMetrics().density;
        float dp = Math.max(minDp, baseDp * Math.max(0.45f, Math.min(1.15f, scale)));
        return Math.round(dp * density);
    }

    /** Renders a glass card sized dynamically to the widget's live resized dimensions on the Home Screen. */
    public static Bitmap renderCardForWidget(
            Context context,
            AppWidgetManager mgr,
            int widgetId,
            int fallbackW,
            int fallbackH,
            float cornerDp,
            WidgetConfig cfg
    ) {
        WidgetMetrics m = resolveMetrics(mgr, widgetId, fallbackW, fallbackH);
        float effCorner = Math.max(10f, Math.min(cornerDp, Math.min(m.widthDp, m.heightDp) * 0.28f));
        return renderCardBackground(context, m.widthDp, m.heightDp, effCorner, cfg);
    }

    public static Bitmap renderCardBackground(Context context, int widthDp, int heightDp, float cornerDp, WidgetConfig cfg) {
        if (context == null || cfg == null || !cfg.bgEnabled) return null;
        float density = context.getResources().getDisplayMetrics().density;
        float scale = Math.min(density, 2.25f);
        int w = Math.max(64, Math.round(widthDp * scale));
        int h = Math.max(40, Math.round(heightDp * scale));
        float r = cornerDp * scale;

        Bitmap bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bmp);
        RectF rect = new RectF(1f, 1f, w - 1f, h - 1f);

        float alphaFactor;
        if (!cfg.glass) {
            alphaFactor = 0.94f;
        } else {
            switch (cfg.thickness) {
                case "light":  alphaFactor = 0.36f; break;
                case "medium": alphaFactor = 0.54f; break;
                case "thick":  alphaFactor = 0.78f; break;
                case "thin":
                default:       alphaFactor = 0.22f; break;
            }
        }
        int alpha = Math.max(24, Math.min(248, Math.round(alphaFactor * 255f)));

        Paint fill = new Paint(Paint.ANTI_ALIAS_FLAG);
        if ("royal".equals(cfg.bgTone)) {
            int c1 = Color.argb(alpha, 0x8A, 0x24, 0x5D);
            int c2 = Color.argb(alpha, 0x31, 0x20, 0x66);
            fill.setShader(new LinearGradient(0f, 0f, w, h, c1, c2, Shader.TileMode.CLAMP));
        } else if ("emerald".equals(cfg.bgTone)) {
            int c1 = Color.argb(alpha, 0x1E, 0x3B, 0x2B);
            int c2 = Color.argb(alpha, 0x12, 0x24, 0x1A);
            fill.setShader(new LinearGradient(0f, 0f, w, h, c1, c2, Shader.TileMode.CLAMP));
        } else if ("navy".equals(cfg.bgTone)) {
            int c1 = Color.argb(alpha, 0x1B, 0x2E, 0x46);
            int c2 = Color.argb(alpha, 0x0F, 0x1B, 0x2B);
            fill.setShader(new LinearGradient(0f, 0f, w, h, c1, c2, Shader.TileMode.CLAMP));
        } else if ("ivory".equals(cfg.bgTone)) {
            int c1 = Color.argb(alpha, 0xFA, 0xF5, 0xE8);
            int c2 = Color.argb(alpha, 0xF1, 0xE8, 0xD4);
            fill.setShader(new LinearGradient(0f, 0f, 0f, h, c1, c2, Shader.TileMode.CLAMP));
        } else if ("light".equals(cfg.bgTone)) {
            fill.setColor(Color.argb(alpha, 0xF6, 0xF8, 0xFA));
        } else {
            // Default frosted dark glass (matches reference screenshots)
            int c1 = Color.argb(alpha, 0x26, 0x2B, 0x32);
            int c2 = Color.argb(alpha, 0x12, 0x16, 0x1C);
            fill.setShader(new LinearGradient(0f, 0f, 0f, h, c1, c2, Shader.TileMode.CLAMP));
        }
        canvas.drawRoundRect(rect, r, r, fill);

        if (cfg.glassShine) {
            // Soft top specular glass sheen
            Paint sheen = new Paint(Paint.ANTI_ALIAS_FLAG);
            int topSheen = cfg.isLightSurface()
                    ? Color.argb(65, 255, 255, 255)
                    : Color.argb(46, 255, 255, 255);
            sheen.setShader(new LinearGradient(0f, 0f, 0f, h * 0.45f, topSheen, Color.TRANSPARENT, Shader.TileMode.CLAMP));
            canvas.drawRoundRect(rect, r, r, sheen);

            // Crisp luminous glass rim border
            Paint border = new Paint(Paint.ANTI_ALIAS_FLAG);
            border.setStyle(Paint.Style.STROKE);
            border.setStrokeWidth(Math.max(1.5f, 1.15f * scale));
            int borderTop = cfg.isLightSurface()
                    ? Color.argb(120, 255, 255, 255)
                    : Color.argb(115, 255, 255, 255);
            int borderBot = cfg.isLightSurface()
                    ? Color.argb(50, 120, 120, 120)
                    : Color.argb(38, 255, 255, 255);
            border.setShader(new LinearGradient(0f, 0f, w, h, borderTop, borderBot, Shader.TileMode.CLAMP));
            RectF strokeRect = new RectF(1.5f, 1.5f, w - 1.5f, h - 1.5f);
            canvas.drawRoundRect(strokeRect, r, r, border);
        }

        return bmp;
    }

    /** Renders a crisp RTL horizontal progress bar (fills right-to-left) matching Image 5. */
    public static Bitmap renderRtlProgressBar(Context context, int widthDp, int heightDp, float progress, int fillColor) {
        float density = context.getResources().getDisplayMetrics().density;
        float scale = Math.min(density, 2.25f);
        int w = Math.max(80, Math.round(widthDp * scale));
        int h = Math.max(8, Math.round(heightDp * scale));
        float r = h / 2f;
        float p = Math.max(0.04f, Math.min(1f, progress));

        Bitmap bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bmp);

        Paint track = new Paint(Paint.ANTI_ALIAS_FLAG);
        track.setColor(Color.argb(85, Color.red(fillColor), Color.green(fillColor), Color.blue(fillColor)));
        canvas.drawRoundRect(new RectF(0f, 0f, w, h), r, r, track);

        float fillW = Math.max(h, w * p);
        Paint bar = new Paint(Paint.ANTI_ALIAS_FLAG);
        bar.setColor(Color.argb(235, Color.red(fillColor), Color.green(fillColor), Color.blue(fillColor)));
        // Fill starts on the RIGHT side for Arabic RTL progression
        canvas.drawRoundRect(new RectF(w - fillW, 0f, w, h), r, r, bar);
        return bmp;
    }

    /** Compact countdown like "2 س 31 د" or "45 د" (matches Images 5 & 6). */
    public static String formatShortRemaining(long remainMs) {
        long totalMin = Math.max(1L, (remainMs + 30_000L) / 60_000L);
        long hours = totalMin / 60L;
        long mins = totalMin % 60L;
        if (hours > 0 && mins > 0) {
            return hours + " س " + mins + " د";
        } else if (hours > 0) {
            return hours + " س";
        }
        return mins + " د";
    }

    /** Natural Arabic sentence like "ساعتين و31 دقيقة" / "ساعة و12 دقيقة" (matches Image 7 bottom pill). */
    public static String formatNaturalRemaining(long remainMs) {
        long totalMin = Math.max(1L, (remainMs + 30_000L) / 60_000L);
        long hours = totalMin / 60L;
        long mins = totalMin % 60L;
        StringBuilder sb = new StringBuilder();
        if (hours > 0) {
            if (hours == 1) sb.append("ساعة");
            else if (hours == 2) sb.append("ساعتين");
            else if (hours <= 10) sb.append(hours).append(" ساعات");
            else sb.append(hours).append(" ساعة");
        }
        if (mins > 0) {
            if (sb.length() > 0) sb.append(" و");
            if (mins == 1) sb.append("دقيقة");
            else if (mins == 2) sb.append("دقيقتين");
            else if (mins <= 10) sb.append(mins).append(" دقائق");
            else sb.append(mins).append(" دقيقة");
        }
        return sb.length() == 0 ? "أقل من دقيقة" : sb.toString();
    }

    public static final class Occasions {
        public final int daysToRamadan;
        public final int daysToEidFitr;
        public final int daysToEidAdha;

        public Occasions(int r, int f, int a) {
            this.daysToRamadan = r;
            this.daysToEidFitr = f;
            this.daysToEidAdha = a;
        }
    }

    /** Computes exact remaining days to Ramadan, Eid al-Fitr, and Eid al-Adha using Umm al-Qura calendar. */
    public static Occasions computeIslamicOccasions() {
        try {
            IslamicCalendar now = new IslamicCalendar();
            now.setCalculationType(IslamicCalendar.CalculationType.ISLAMIC_UMALQURA);
            now.set(Calendar.HOUR_OF_DAY, 0);
            now.set(Calendar.MINUTE, 0);
            now.set(Calendar.SECOND, 0);
            now.set(Calendar.MILLISECOND, 0);
            long todayMs = now.getTimeInMillis();
            int hYear = now.get(Calendar.YEAR);

            int ramadan = daysUntilHijriDate(todayMs, hYear, 8, 1);   // 0-indexed: 8 = Ramadan (month 9)
            int eidFitr = daysUntilHijriDate(todayMs, hYear, 9, 1);   // 9 = Shawwal (month 10)
            int eidAdha = daysUntilHijriDate(todayMs, hYear, 11, 10); // 11 = Dhul-Hijjah (month 12), day 10
            return new Occasions(ramadan, eidFitr, eidAdha);
        } catch (Exception ignored) {
            return new Occasions(0, 0, 0);
        }
    }

    private static int daysUntilHijriDate(long todayMs, int hYear, int hMonthZeroBased, int hDay) {
        IslamicCalendar target = new IslamicCalendar();
        target.setCalculationType(IslamicCalendar.CalculationType.ISLAMIC_UMALQURA);
        target.set(hYear, hMonthZeroBased, hDay, 0, 0, 0);
        target.set(Calendar.MILLISECOND, 0);
        if (target.getTimeInMillis() < todayMs) {
            target.set(hYear + 1, hMonthZeroBased, hDay, 0, 0, 0);
            target.set(Calendar.MILLISECOND, 0);
        }
        long diffDays = (target.getTimeInMillis() - todayMs + 43_200_000L) / 86_400_000L;
        return (int) Math.max(0L, diffDays);
    }
}
