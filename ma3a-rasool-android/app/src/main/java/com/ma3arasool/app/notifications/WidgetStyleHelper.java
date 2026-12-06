package com.ma3arasool.app.notifications;

import android.content.Context;

import com.ma3arasool.app.R;

/** Centralizes colors and background drawables for all customizable Home Screen widgets. */
public final class WidgetStyleHelper {
    public final int bgRes;
    public final int pillRes;
    public final int primaryText;
    public final int secondaryText;
    public final int accentText;

    private WidgetStyleHelper(int bgRes, int pillRes, int primaryText, int secondaryText, int accentText) {
        this.bgRes = bgRes;
        this.pillRes = pillRes;
        this.primaryText = primaryText;
        this.secondaryText = secondaryText;
        this.accentText = accentText;
    }

    public static WidgetStyleHelper resolve(Context context) {
        String theme = NotificationHelper.getWidgetTheme(context);
        switch (theme) {
            case "navy":
                return new WidgetStyleHelper(
                        R.drawable.widget_bg_navy,
                        R.drawable.widget_pill_bg,
                        0xFFFAF7F1,
                        0xFFB8C4D4,
                        0xFFE0C178
                );
            case "royal":
                return new WidgetStyleHelper(
                        R.drawable.widget_bg_royal,
                        R.drawable.widget_pill_bg,
                        0xFFFFFFFF,
                        0xFFEAE2F5,
                        0xFFF7D674
                );
            case "ivory":
                return new WidgetStyleHelper(
                        R.drawable.widget_bg_ivory,
                        R.drawable.widget_pill_light,
                        0xFF1E2922,
                        0xFF55635A,
                        0xFF8C6928
                );
            case "transparent_light":
                return new WidgetStyleHelper(
                        R.drawable.widget_bg_transparent,
                        R.drawable.widget_pill_bg,
                        0xFFFFFFFF,
                        0xFFE2EAE5,
                        0xFFF6E29E
                );
            case "transparent_dark":
                return new WidgetStyleHelper(
                        R.drawable.widget_bg_transparent_light_surface,
                        R.drawable.widget_pill_light,
                        0xFF151C18,
                        0xFF344239,
                        0xFF7B5B1B
                );
            case "emerald":
            default:
                return new WidgetStyleHelper(
                        R.drawable.widget_bg_emerald,
                        R.drawable.widget_pill_bg,
                        0xFFFAF7F1,
                        0xFFB9C4BC,
                        0xFFD9C077
                );
        }
    }
}
