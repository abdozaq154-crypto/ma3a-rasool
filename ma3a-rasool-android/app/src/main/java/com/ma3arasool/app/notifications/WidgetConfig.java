package com.ma3arasool.app.notifications;

import android.app.PendingIntent;
import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Color;

import org.json.JSONObject;

import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

/**
 * Holds full per-widget glassmorphic customization (background, color tone, glass thickness,
 * glass shine/border, custom text & accent HEX colors, content mode, font style, and tap action).
 */
public final class WidgetConfig {
    public static final String TYPE_CALENDAR = "calendar";
    public static final String TYPE_PROGRESS = "progress";
    public static final String TYPE_TABLE = "table";
    public static final String TYPE_OCCASIONS = "occasions";
    public static final String TYPE_CLOCK = "clock";
    public static final String TYPE_COUNTDOWN = "countdown";
    public static final String TYPE_DHIKR = "dhikr";

    private static final String KEY_PREFIX = "widget_cfg_v2_";
    private static final String KEY_GLOBAL = "widget_cfg_v2_global";

    private static final Set<String> VALID_TYPES = Collections.unmodifiableSet(new HashSet<>(Arrays.asList(
            TYPE_CALENDAR, TYPE_PROGRESS, TYPE_TABLE, TYPE_OCCASIONS, TYPE_CLOCK, TYPE_COUNTDOWN, TYPE_DHIKR
    )));
    private static final Set<String> VALID_TONES = Collections.unmodifiableSet(new HashSet<>(Arrays.asList(
            "dark", "light", "emerald", "navy", "royal", "ivory"
    )));
    private static final Set<String> VALID_THICKNESS = Collections.unmodifiableSet(new HashSet<>(Arrays.asList(
            "thin", "light", "medium", "thick"
    )));
    private static final Set<String> VALID_CONTENT = Collections.unmodifiableSet(new HashSet<>(Arrays.asList(
            "hijri", "gregorian", "both", "five", "six"
    )));
    private static final Set<String> VALID_FONTS = Collections.unmodifiableSet(new HashSet<>(Arrays.asList(
            "app", "bold", "classic"
    )));
    private static final Set<String> VALID_ACTIONS = Collections.unmodifiableSet(new HashSet<>(Arrays.asList(
            "prayer", "quran", "wird", "home", "none"
    )));

    public final boolean bgEnabled;
    public final String bgTone;
    public final boolean glass;
    public final String thickness;
    public final boolean glassShine;
    public final int textColor;
    public final int accentColor;
    public final String textHex;
    public final String accentHex;
    public final String contentMode;
    public final String fontStyle;
    public final String tapAction;

    public WidgetConfig(
            boolean bgEnabled,
            String bgTone,
            boolean glass,
            String thickness,
            boolean glassShine,
            String textHex,
            String accentHex,
            String contentMode,
            String fontStyle,
            String tapAction
    ) {
        this.bgEnabled = bgEnabled;
        this.bgTone = VALID_TONES.contains(bgTone) ? bgTone : "dark";
        this.glass = glass;
        this.thickness = VALID_THICKNESS.contains(thickness) ? thickness : "thin";
        this.glassShine = glassShine;
        this.textHex = normalizeHex(textHex, "#FFFFFF");
        this.accentHex = normalizeHex(accentHex, "#FFD426");
        this.textColor = parseHexColor(this.textHex, Color.WHITE);
        this.accentColor = parseHexColor(this.accentHex, 0xFFFFD426);
        this.contentMode = VALID_CONTENT.contains(contentMode) ? contentMode : "hijri";
        this.fontStyle = VALID_FONTS.contains(fontStyle) ? fontStyle : "app";
        this.tapAction = VALID_ACTIONS.contains(tapAction) ? tapAction : "prayer";
    }

    public static WidgetConfig defaultsFor(String type) {
        String content = TYPE_TABLE.equals(type) ? "five" : "hijri";
        String action = TYPE_DHIKR.equals(type) ? "wird" : "prayer";
        String accent = TYPE_CLOCK.equals(type) ? "#67D5E8" : "#FFD426";
        return new WidgetConfig(true, "dark", true, "thin", true, "#FFFFFF", accent, content, "app", action);
    }

    public int secondaryTextColor() {
        return Color.argb(190, Color.red(textColor), Color.green(textColor), Color.blue(textColor));
    }

    public int mutedTextColor() {
        return Color.argb(145, Color.red(textColor), Color.green(textColor), Color.blue(textColor));
    }

    public boolean isLightSurface() {
        return "light".equals(bgTone) || "ivory".equals(bgTone);
    }

    public PendingIntent resolveTapIntent(Context context, int reqCode) {
        if ("none".equals(tapAction)) return null;
        return NotificationHelper.launchIntent(context, tapAction, reqCode);
    }

    public JSONObject toJson() {
        JSONObject obj = new JSONObject();
        try {
            obj.put("bgEnabled", bgEnabled);
            obj.put("bgTone", bgTone);
            obj.put("glass", glass);
            obj.put("thickness", thickness);
            obj.put("glassShine", glassShine);
            obj.put("textHex", textHex);
            obj.put("accentHex", accentHex);
            obj.put("contentMode", contentMode);
            obj.put("fontStyle", fontStyle);
            obj.put("tapAction", tapAction);
        } catch (Exception ignored) {}
        return obj;
    }

    public static WidgetConfig fromJson(String raw, String type) {
        WidgetConfig def = defaultsFor(type);
        if (raw == null || raw.trim().isEmpty()) return def;
        try {
            JSONObject obj = new JSONObject(raw);
            return new WidgetConfig(
                    obj.optBoolean("bgEnabled", def.bgEnabled),
                    obj.optString("bgTone", def.bgTone).toLowerCase(Locale.ROOT),
                    obj.optBoolean("glass", def.glass),
                    obj.optString("thickness", def.thickness).toLowerCase(Locale.ROOT),
                    obj.optBoolean("glassShine", def.glassShine),
                    obj.optString("textHex", def.textHex),
                    obj.optString("accentHex", def.accentHex),
                    obj.optString("contentMode", def.contentMode).toLowerCase(Locale.ROOT),
                    obj.optString("fontStyle", def.fontStyle).toLowerCase(Locale.ROOT),
                    obj.optString("tapAction", def.tapAction).toLowerCase(Locale.ROOT)
            );
        } catch (Exception ignored) {
            return def;
        }
    }

    public static WidgetConfig load(Context context, String type) {
        if (context == null) return defaultsFor(type);
        String normType = VALID_TYPES.contains(type) ? type : TYPE_CALENDAR;
        SharedPreferences prefs = NotificationHelper.prefs(context);
        String raw = prefs.getString(KEY_PREFIX + normType, "");
        if (raw.isEmpty()) {
            raw = prefs.getString(KEY_GLOBAL, "");
        }
        return fromJson(raw, normType);
    }

    public static void save(Context context, String type, String rawJson) {
        if (context == null || rawJson == null || rawJson.length() > 4096) return;
        String normType = VALID_TYPES.contains(type) ? type : TYPE_CALENDAR;
        WidgetConfig clean = fromJson(rawJson, normType);
        NotificationHelper.prefs(context).edit()
                .putString(KEY_PREFIX + normType, clean.toJson().toString())
                .commit();
        NotificationHelper.updateAllAppWidgets(context);
    }

    public static JSONObject exportAll(Context context) {
        JSONObject out = new JSONObject();
        for (String t : VALID_TYPES) {
            try {
                out.put(t, load(context, t).toJson());
            } catch (Exception ignored) {}
        }
        return out;
    }

    public static String normalizeHex(String hex, String fallback) {
        if (hex == null) return fallback;
        String s = hex.trim().toUpperCase(Locale.ROOT);
        if (!s.startsWith("#")) s = "#" + s;
        if (s.matches("^#[0-9A-F]{6}$")) return s;
        if (s.matches("^#[0-9A-F]{8}$")) return "#" + s.substring(3);
        return fallback;
    }

    public static int parseHexColor(String hex, int fallback) {
        try {
            return Color.parseColor(hex);
        } catch (Exception ignored) {
            return fallback;
        }
    }
}
