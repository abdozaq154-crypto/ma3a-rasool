package com.ma3arasool.app.notifications;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.icu.util.IslamicCalendar;
import android.os.Build;
import android.os.SystemClock;
import android.widget.RemoteViews;

import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

import com.ma3arasool.app.MainActivity;
import com.ma3arasool.app.R;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.text.DateFormat;
import java.text.NumberFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Calendar;
import java.util.Collections;
import java.util.Date;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public final class NotificationHelper {
    public static final String PREFS_NAME = "ma3a_rasool_notif_prefs";
    public static final String KEY_STATE_JSON = "state_json";
    public static final String KEY_NEXT_PRAYER_JSON = "next_prayer_json";
    public static final String KEY_LAST_ADHAN_MS = "last_adhan_ms";
    public static final String KEY_LAST_PRE_PRAYER_MS = "last_pre_prayer_ms";
    public static final String KEY_LAST_IQAMA_MS = "last_iqama_ms";
    public static final String KEY_IQAMA_ROTATION_JSON = "iqama_rotation_json";
    public static final String KEY_WIDGET_THEME = "widget_theme";
    public static final String KEY_WIDGET_DHIKR_INDEX = "widget_dhikr_index";
    public static final String DEFAULT_ADHAN_ASSET = "www/assets/beautiful-adhan.ogg";
    public static final int BRAND_COLOR = 0xFF3E5F39;

    public static final String CHANNEL_HADITH = "ma3a_rasool_daily_hadith";
    public static final String CHANNEL_SEERAH = "ma3a_rasool_seerah_nudge";
    public static final String CHANNEL_PRAYER_LEGACY = "ma3a_rasool_prayer_countdown";
    public static final String CHANNEL_PRAYER_V2_LEGACY = "ma3a_rasool_prayer_countdown_v2";
    public static final String CHANNEL_PRAYER = "ma3a_rasool_prayer_countdown_v3";
    public static final String CHANNEL_ADHAN = "ma3a_rasool_adhan_alarm";
    public static final String CHANNEL_PRE_PRAYER = "ma3a_rasool_pre_prayer";
    public static final String CHANNEL_IQAMA = "ma3a_rasool_iqama_alarm";

    private static final int ID_DAILY_HADITH = 1001;
    private static final int ID_SEERAH_NUDGE = 1002;
    private static final int ID_PRAYER_LOCKSCREEN = 1003;
    public static final int ID_ADHAN_PLAYING = 1004;
    public static final int ID_ADHAN_NOTICE = 1005;
    public static final int ID_PRE_PRAYER = 1006;
    public static final int ID_IQAMA_PLAYING = 1007;
    public static final int ID_IQAMA_NOTICE = 1008;

    private static final int MAX_STATE_JSON_LEN = 65536;
    private static final int MAX_PRAYER_JSON_LEN = 65536;
    private static final Pattern TIME_PATTERN = Pattern.compile("^\\s*(\\d{1,2}):(\\d{2})\\s*$");
    private static final Pattern ADHAN_ASSET_PATTERN = Pattern.compile(
            "^www/assets/(beautiful-adhan\\.ogg|adhans/[a-z0-9-]+\\.(mp3|ogg|m4a|wav))$"
    );
    private static final Pattern IQAMA_ASSET_PATTERN = Pattern.compile(
            "^www/assets/iqama/[A-Za-z0-9_/-]+\\.(?i)(mp3|ogg|m4a|wav)$"
    );
    private static final Set<String> ALLOWED_PRAYER_LABELS = Collections.unmodifiableSet(new HashSet<>(Arrays.asList(
            "الفجر", "الشروق", "الظهر", "العصر", "المغرب", "العشاء", "الثلث الأخير"
    )));
    private static final Set<String> ADHAN_PRAYER_LABELS = Collections.unmodifiableSet(new HashSet<>(Arrays.asList(
            "الفجر", "الظهر", "العصر", "المغرب", "العشاء"
    )));
    private static final Set<String> ALLOWED_WIDGET_THEMES = Collections.unmodifiableSet(new HashSet<>(Arrays.asList(
            "emerald", "navy", "royal", "ivory", "transparent_light", "transparent_dark"
    )));
    private NotificationHelper() {}

    public static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    static boolean postIfAllowed(Context context, int id, Notification notification) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                && ActivityCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) return false;
        try {
            NotificationManagerCompat.from(context).notify(id, notification);
            return true;
        } catch (SecurityException revoked) {
            return false;
        }
    }

    public static boolean hasNotificationPermission(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return true;
        return ActivityCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS)
                == PackageManager.PERMISSION_GRANTED;
    }

    public static String getWidgetTheme(Context context) {
        String saved = prefs(context).getString(KEY_WIDGET_THEME, "emerald");
        return ALLOWED_WIDGET_THEMES.contains(saved) ? saved : "emerald";
    }

    public static void setWidgetTheme(Context context, String rawTheme) {
        String normalized = rawTheme != null ? rawTheme.trim().toLowerCase(Locale.ROOT) : "emerald";
        if (!ALLOWED_WIDGET_THEMES.contains(normalized)) normalized = "emerald";
        prefs(context).edit().putString(KEY_WIDGET_THEME, normalized).commit();
        updateAllAppWidgets(context);
    }

    public static void updateAllAppWidgets(Context context) {
        if (context == null) return;
        PrayerCountdownWidgetProvider.updateAllWidgets(context);
        PrayerTableWidgetProvider.updateAllWidgets(context);
        DatePrayerWidgetProvider.updateAllWidgets(context);
        PrayerProgressWidgetProvider.updateAllWidgets(context);
        OccasionsWidgetProvider.updateAllWidgets(context);
        ClockPrayerWidgetProvider.updateAllWidgets(context);
        DhikrWidgetProvider.updateAllWidgets(context);
    }

    public static void ensureChannels(Context context) {
        NotificationManager nm = context.getSystemService(NotificationManager.class);
        if (nm == null) return;

        try {
            nm.deleteNotificationChannel(CHANNEL_PRAYER_LEGACY);
            nm.deleteNotificationChannel(CHANNEL_PRAYER_V2_LEGACY);
        } catch (Exception ignored) {}

        NotificationChannel hadith = new NotificationChannel(
                CHANNEL_HADITH,
                "حديث اليوم",
                NotificationManager.IMPORTANCE_HIGH
        );
        hadith.setDescription("تنبيه يومي لطيف بحديث صحيح متجدد");
        hadith.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);

        NotificationChannel seerah = new NotificationChannel(
                CHANNEL_SEERAH,
                "تذكير السيرة والقراءة",
                NotificationManager.IMPORTANCE_DEFAULT
        );
        seerah.setDescription("رسائل تشجيع لطيفة عند الانقطاع عن متابعة السيرة أو القراءة");
        seerah.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);

        // Silent channel (sound=null, vibration=false) at IMPORTANCE_HIGH so lockscreen displays it cleanly without sound.
        NotificationChannel prayer = new NotificationChannel(
                CHANNEL_PRAYER,
                "عدّاد الصلاة القادمة",
                NotificationManager.IMPORTANCE_HIGH
        );
        prayer.setDescription("عرض الصلاة القادمة والوقت المتبقي على شاشة القفل");
        prayer.setShowBadge(false);
        prayer.setSound(null, null);
        prayer.enableVibration(false);
        prayer.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);

        NotificationChannel adhan = new NotificationChannel(
                CHANNEL_ADHAN,
                "أذان الصلاة",
                NotificationManager.IMPORTANCE_HIGH
        );
        adhan.setDescription("تنبيه وتشغيل صوت الأذان عند دخول وقت الصلاة");
        adhan.setSound(null, null);
        adhan.enableVibration(true);
        adhan.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);

        NotificationChannel prePrayer = new NotificationChannel(
                CHANNEL_PRE_PRAYER,
                "تنبيه اقتراب الصلاة",
                NotificationManager.IMPORTANCE_HIGH
        );
        prePrayer.setDescription("تنبيه قبل دخول كل صلاة بربع ساعة، ووقت الشروق والثلث الأخير من الليل");
        prePrayer.enableVibration(true);
        prePrayer.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);

        NotificationChannel iqama = new NotificationChannel(
                CHANNEL_IQAMA,
                "تنبيه إقامة الصلاة",
                NotificationManager.IMPORTANCE_HIGH
        );
        iqama.setDescription("تنبيه صوتي متنوع عند انتهاء وقت إقامة الصلاة");
        iqama.setSound(null, null);
        iqama.enableVibration(true);
        iqama.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);

        nm.createNotificationChannel(hadith);
        nm.createNotificationChannel(seerah);
        nm.createNotificationChannel(prayer);
        nm.createNotificationChannel(adhan);
        nm.createNotificationChannel(prePrayer);
        nm.createNotificationChannel(iqama);
    }

    public static JSONObject readState(Context context) {
        String raw = prefs(context).getString(KEY_STATE_JSON, "{}");
        try {
            return new JSONObject(raw);
        } catch (Exception ignored) {
            return new JSONObject();
        }
    }

    public static void saveState(Context context, JSONObject state) {
        prefs(context).edit().putString(KEY_STATE_JSON, state.toString()).apply();
    }

    public static String sanitizeAdhanAssetPath(String raw) {
        if (raw == null) return DEFAULT_ADHAN_ASSET;
        String candidate = raw.trim().replace('\\', '/');
        while (candidate.startsWith("./")) candidate = candidate.substring(2);
        while (candidate.startsWith("/")) candidate = candidate.substring(1);
        if (!candidate.startsWith("www/")) {
            candidate = "www/" + candidate;
        }
        return ADHAN_ASSET_PATTERN.matcher(candidate).matches() ? candidate : DEFAULT_ADHAN_ASSET;
    }

    public static String sanitizeIqamaAssetPath(String raw) {
        if (raw == null) return "";
        String candidate = raw.trim().replace('\\', '/');
        while (candidate.startsWith("./")) candidate = candidate.substring(2);
        while (candidate.startsWith("/")) candidate = candidate.substring(1);
        if (!candidate.startsWith("www/")) {
            candidate = "www/" + candidate;
        }
        if (candidate.contains("..")) return "";
        return IQAMA_ASSET_PATTERN.matcher(candidate).matches() ? candidate : "";
    }

    public static int getIqamaOffsetMinutes(String label) {
        if (label == null) return 0;
        switch (label.trim()) {
            case "الفجر": return 20;
            case "الظهر": return 10;
            case "العصر": return 10;
            case "المغرب": return 5;
            case "العشاء": return 10;
            default: return 0;
        }
    }

    public static String prayerKeyForLabel(String label) {
        if (label == null) return "";
        switch (label.trim()) {
            case "الفجر": return "fajr";
            case "الظهر": return "dhuhr";
            case "العصر": return "asr";
            case "المغرب": return "maghrib";
            case "العشاء": return "isha";
            default: return "";
        }
    }

    public static String cleanDisplayText(String raw, int maxLen) {
        if (raw == null) return "";
        String cleaned = raw.replaceAll("[\\u0000-\\u001F\\u007F\\u202A-\\u202E\\u2066-\\u2069]", " ")
                .replaceAll("\\s+", " ")
                .trim();
        if (maxLen > 0 && cleaned.length() > maxLen) {
            return cleaned.substring(0, maxLen).trim();
        }
        return cleaned;
    }

    public static JSONObject sanitizeStateJson(Context context, String rawJson) {
        JSONObject existing = readState(context);
        JSONObject out = new JSONObject();
        try {
            if (rawJson != null && !rawJson.isEmpty() && rawJson.length() <= MAX_STATE_JSON_LEN) {
                JSONObject in = new JSONObject(rawJson);
                out.put("dailyHadithReminder", in.optBoolean("dailyHadithReminder", false));
                out.put("seerahNudgeEnabled", in.optBoolean("seerahNudgeEnabled", false));
                out.put("lockscreenCountdown", in.optBoolean("lockscreenCountdown", false));
                out.put("adhanEnabled", in.optBoolean("adhanEnabled", true));
                out.put("adhanAssetPath", sanitizeAdhanAssetPath(in.optString("adhanAssetPath", DEFAULT_ADHAN_ASSET)));
                out.put("adhanTitle", cleanDisplayText(in.optString("adhanTitle", ""), 80));

                // Pre-prayer alert & Sunrise / Last Third of Night alert settings
                out.put("prePrayerEnabled", in.optBoolean("prePrayerEnabled", true));
                int preMin = in.optInt("prePrayerMinutes", 15);
                if (preMin < 5 || preMin > 30) preMin = 15;
                out.put("prePrayerMinutes", preMin);
                out.put("sunriseAlertEnabled", in.optBoolean("sunriseAlertEnabled", false));
                out.put("lastThirdAlertEnabled", in.optBoolean("lastThirdAlertEnabled", false));

                String time = "08:00";
                Matcher m = TIME_PATTERN.matcher(in.optString("dailyHadithTime", "08:00"));
                if (m.matches()) {
                    try {
                        int hh = Math.max(0, Math.min(23, Integer.parseInt(m.group(1))));
                        int mm = Math.max(0, Math.min(59, Integer.parseInt(m.group(2))));
                        time = String.format(Locale.US, "%02d:%02d", hh, mm);
                    } catch (NumberFormatException ignored) {}
                }
                out.put("dailyHadithTime", time);

                JSONArray inHadiths = in.optJSONArray("hadiths");
                if (inHadiths != null) {
                    JSONArray outHadiths = new JSONArray();
                    int limit = Math.min(inHadiths.length(), 64);
                    for (int i = 0; i < limit; i++) {
                        JSONObject item = inHadiths.optJSONObject(i);
                        if (item == null) continue;
                        String text = cleanDisplayText(item.optString("text", ""), 400);
                        String source = cleanDisplayText(item.optString("source", ""), 120);
                        if (!text.isEmpty()) {
                            JSONObject cleanItem = new JSONObject();
                            cleanItem.put("text", text);
                            cleanItem.put("source", source);
                            outHadiths.put(cleanItem);
                        }
                    }
                    out.put("hadiths", outHadiths);
                }

                JSONObject inWatch = in.optJSONObject("lastWatch");
                if (inWatch != null) {
                    String episodeTitle = cleanDisplayText(inWatch.optString("episodeTitle", ""), 160);
                    String teacher = cleanDisplayText(inWatch.optString("teacher", "الشيخ"), 80);
                    long updatedAt = Math.max(0L, inWatch.optLong("updatedAt", 0L));
                    if (!episodeTitle.isEmpty()) {
                        JSONObject cleanWatch = new JSONObject();
                        cleanWatch.put("teacher", teacher.isEmpty() ? "الشيخ" : teacher);
                        cleanWatch.put("episodeTitle", episodeTitle);
                        cleanWatch.put("updatedAt", updatedAt);
                        out.put("lastWatch", cleanWatch);
                    }
                }

                JSONObject inBook = in.optJSONObject("latestBook");
                if (inBook != null) {
                    String title = cleanDisplayText(inBook.optString("title", "كتاب السيرة"), 160);
                    int page = Math.max(1, Math.min(10000, inBook.optInt("page", 1)));
                    long lastReadAt = Math.max(0L, inBook.optLong("lastReadAt", 0L));
                    JSONObject cleanBook = new JSONObject();
                    cleanBook.put("title", title.isEmpty() ? "كتاب السيرة" : title);
                    cleanBook.put("page", page);
                    cleanBook.put("lastReadAt", lastReadAt);
                    out.put("latestBook", cleanBook);
                }
            }

            if (existing.has("lastHadithNotifiedDate")) {
                String outTime = out.optString("dailyHadithTime", "08:00");
                String prevTime = existing.optString("dailyHadithTime", "08:00");
                boolean resetToday = false;
                if (rawJson != null && !rawJson.isEmpty() && rawJson.length() <= MAX_STATE_JSON_LEN) {
                    try {
                        resetToday = new JSONObject(rawJson).optBoolean("resetHadithToday", false);
                    } catch (Exception ignored) {}
                }
                if (outTime.equals(prevTime) && !resetToday) {
                    out.put("lastHadithNotifiedDate", cleanDisplayText(existing.optString("lastHadithNotifiedDate", ""), 16));
                }
            }
            if (existing.has("lastContinuityNudgeDate")) {
                out.put("lastContinuityNudgeDate", cleanDisplayText(existing.optString("lastContinuityNudgeDate", ""), 16));
            }
            if (existing.has("lastContinuityNudgeAt")) {
                out.put("lastContinuityNudgeAt", Math.max(0L, existing.optLong("lastContinuityNudgeAt", 0L)));
            }
            if (existing.has("lastNudgeIndex")) {
                out.put("lastNudgeIndex", existing.optInt("lastNudgeIndex", -1));
            }
            JSONArray existingQueue = existing.optJSONArray("nudgeQueue");
            if (existingQueue != null) {
                out.put("nudgeQueue", existingQueue);
            }
        } catch (Exception ignored) {
            return existing;
        }
        return out;
    }

    public static String sanitizeNextPrayerJson(String rawJson) {
        if (rawJson == null || rawJson.isEmpty() || rawJson.length() > MAX_PRAYER_JSON_LEN) {
            return "";
        }
        try {
            JSONObject in = new JSONObject(rawJson);
            String location = cleanDisplayText(in.optString("location", ""), 80);
            String hijriDate = cleanDisplayText(in.optString("hijriDate", ""), 64);
            String hijriFull = cleanDisplayText(in.optString("hijriFull", ""), 64);
            String gregorianDate = cleanDisplayText(in.optString("gregorianDate", ""), 64);
            String gregorianFull = cleanDisplayText(in.optString("gregorianFull", ""), 64);
            String dayName = cleanDisplayText(in.optString("dayName", ""), 32);
            String hijriDay = cleanDisplayText(in.optString("hijriDay", ""), 16);
            String hijriMonth = cleanDisplayText(in.optString("hijriMonth", ""), 32);
            String gregDay = cleanDisplayText(in.optString("gregDay", ""), 16);
            String gregMonth = cleanDisplayText(in.optString("gregMonth", ""), 32);
            String lastThirdText = cleanDisplayText(in.optString("lastThirdText", ""), 48);

            JSONArray outList = new JSONArray();
            long now = System.currentTimeMillis();

            JSONArray inList = in.optJSONArray("upcoming");
            if (inList != null) {
                int cap = Math.min(inList.length(), 220);
                for (int i = 0; i < cap; i++) {
                    JSONObject item = inList.optJSONObject(i);
                    if (item == null) continue;
                    String label = cleanDisplayText(item.optString("label", ""), 32);
                    String timeText = cleanDisplayText(item.optString("timeText", ""), 32);
                    long timeMs = item.optLong("timeMs", 0L);
                    if (!ALLOWED_PRAYER_LABELS.contains(label) || timeMs <= now) continue;
                    JSONObject cleanItem = new JSONObject();
                    cleanItem.put("label", label);
                    cleanItem.put("timeText", timeText);
                    cleanItem.put("timeMs", timeMs);
                    outList.put(cleanItem);
                }
            }

            if (outList.length() == 0) {
                String label = cleanDisplayText(in.optString("label", ""), 32);
                String timeText = cleanDisplayText(in.optString("timeText", ""), 32);
                long timeMs = in.optLong("timeMs", 0L);
                if (!ALLOWED_PRAYER_LABELS.contains(label) || timeMs <= now) {
                    return "";
                }
                JSONObject first = new JSONObject();
                first.put("label", label);
                first.put("timeText", timeText);
                first.put("timeMs", timeMs);
                outList.put(first);
            }

            JSONArray todayScheduleOut = new JSONArray();
            JSONArray todayScheduleIn = in.optJSONArray("todaySchedule");
            if (todayScheduleIn != null) {
                int cap = Math.min(todayScheduleIn.length(), 8);
                for (int i = 0; i < cap; i++) {
                    JSONObject item = todayScheduleIn.optJSONObject(i);
                    if (item == null) continue;
                    String key = cleanDisplayText(item.optString("key", ""), 24);
                    String label = cleanDisplayText(item.optString("label", ""), 32);
                    String timeText = cleanDisplayText(item.optString("timeText", ""), 32);
                    long timeMs = item.optLong("timeMs", 0L);
                    if (label.isEmpty() || timeText.isEmpty()) continue;
                    JSONObject cleanRow = new JSONObject();
                    cleanRow.put("key", key);
                    cleanRow.put("label", label);
                    cleanRow.put("timeText", timeText);
                    cleanRow.put("timeMs", timeMs);
                    todayScheduleOut.put(cleanRow);
                }
            }

            JSONObject first = outList.getJSONObject(0);
            JSONObject out = new JSONObject();
            out.put("label", first.getString("label"));
            out.put("timeText", first.optString("timeText", ""));
            out.put("timeMs", first.getLong("timeMs"));
            out.put("location", location);
            out.put("hijriDate", hijriDate);
            out.put("hijriFull", hijriFull);
            out.put("gregorianDate", gregorianDate);
            out.put("gregorianFull", gregorianFull);
            out.put("dayName", dayName);
            out.put("hijriDay", hijriDay);
            out.put("hijriMonth", hijriMonth);
            out.put("gregDay", gregDay);
            out.put("gregMonth", gregMonth);
            out.put("lastThirdText", lastThirdText);
            out.put("todaySchedule", todayScheduleOut);
            out.put("upcoming", outList);
            return out.toString();
        } catch (Exception ignored) {
            return "";
        }
    }

    public static JSONObject readPrayerSnapshot(Context context) {
        String raw = prefs(context).getString(KEY_NEXT_PRAYER_JSON, "");
        if (raw.isEmpty()) return null;
        try {
            return new JSONObject(raw);
        } catch (Exception ignored) {
            return null;
        }
    }

    public static String todayDateKey() {
        Calendar cal = Calendar.getInstance();
        return String.format(
                Locale.US,
                "%04d-%02d-%02d",
                cal.get(Calendar.YEAR),
                cal.get(Calendar.MONTH) + 1,
                cal.get(Calendar.DAY_OF_MONTH)
        );
    }

    public static PendingIntent launchIntent(Context context, String screen, int reqCode) {
        Intent intent = new Intent(context, MainActivity.class);
        intent.putExtra("screen", screen);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(
                context,
                reqCode,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    public static JSONObject resolveNextPrayer(Context context, boolean adhanOnly) {
        return resolveNextPrayer(context, adhanOnly, System.currentTimeMillis());
    }

    public static JSONObject resolveNextPrayer(Context context, boolean adhanOnly, long minTimeExclusiveMs) {
        JSONObject prayer = readPrayerSnapshot(context);
        if (prayer == null) return null;
        try {
            long now = System.currentTimeMillis();
            long threshold = Math.max(now, minTimeExclusiveMs);
            long lastPlayedMs = adhanOnly ? prefs(context).getLong(KEY_LAST_ADHAN_MS, 0L) : 0L;
            JSONArray upcoming = prayer.optJSONArray("upcoming");
            if (upcoming != null) {
                for (int i = 0; i < upcoming.length(); i++) {
                    JSONObject item = upcoming.optJSONObject(i);
                    if (item == null) continue;
                    String candLabel = cleanDisplayText(item.optString("label", ""), 32);
                    long candMs = item.optLong("timeMs", 0L);
                    if (!ALLOWED_PRAYER_LABELS.contains(candLabel) || candMs <= threshold) continue;
                    if (adhanOnly && !ADHAN_PRAYER_LABELS.contains(candLabel)) continue;
                    if (adhanOnly && lastPlayedMs > 0L && Math.abs(candMs - lastPlayedMs) < 60_000L) continue;
                    if (!adhanOnly && "الثلث الأخير".equals(candLabel)) continue;
                    JSONObject found = new JSONObject();
                    found.put("label", candLabel);
                    found.put("timeText", cleanDisplayText(item.optString("timeText", ""), 32));
                    found.put("timeMs", candMs);
                    return found;
                }
            }
            String fallbackLabel = cleanDisplayText(prayer.optString("label", ""), 32);
            long fallbackMs = prayer.optLong("timeMs", 0L);
            if (ALLOWED_PRAYER_LABELS.contains(fallbackLabel) && fallbackMs > threshold
                    && (!adhanOnly || ADHAN_PRAYER_LABELS.contains(fallbackLabel))
                    && (!adhanOnly || lastPlayedMs <= 0L || Math.abs(fallbackMs - lastPlayedMs) >= 60_000L)
                    && (adhanOnly || !"الثلث الأخير".equals(fallbackLabel))) {
                JSONObject found = new JSONObject();
                found.put("label", fallbackLabel);
                found.put("timeText", cleanDisplayText(prayer.optString("timeText", ""), 32));
                found.put("timeMs", fallbackMs);
                return found;
            }
        } catch (Exception ignored) {}
        return null;
    }

    /**
     * Resolves the earliest future pre-prayer / sunrise / last-third alert to schedule next.
     */
    public static JSONObject resolveNextPrePrayerAlert(Context context) {
        JSONObject state = readState(context);
        boolean preEnabled = state.optBoolean("prePrayerEnabled", true);
        int preMinutes = Math.max(5, Math.min(30, state.optInt("prePrayerMinutes", 15)));
        boolean sunriseEnabled = state.optBoolean("sunriseAlertEnabled", false);
        boolean lastThirdEnabled = state.optBoolean("lastThirdAlertEnabled", false);

        if (!preEnabled && !sunriseEnabled && !lastThirdEnabled) return null;

        JSONObject prayer = readPrayerSnapshot(context);
        if (prayer == null) return null;
        JSONArray upcoming = prayer.optJSONArray("upcoming");
        if (upcoming == null || upcoming.length() == 0) return null;

        long now = System.currentTimeMillis();
        long bestTriggerMs = Long.MAX_VALUE;
        JSONObject best = null;

        for (int i = 0; i < upcoming.length(); i++) {
            JSONObject item = upcoming.optJSONObject(i);
            if (item == null) continue;
            String label = cleanDisplayText(item.optString("label", ""), 32);
            String timeText = cleanDisplayText(item.optString("timeText", ""), 32);
            long eventMs = item.optLong("timeMs", 0L);
            if (eventMs <= now) continue;

            long triggerMs = 0L;
            String kind = "";
            int leadMin = 0;

            if (preEnabled && ADHAN_PRAYER_LABELS.contains(label)) {
                triggerMs = eventMs - (preMinutes * 60_000L);
                kind = "pre_prayer";
                leadMin = preMinutes;
            } else if (sunriseEnabled && "الشروق".equals(label)) {
                triggerMs = eventMs;
                kind = "sunrise";
                leadMin = 0;
            } else if (lastThirdEnabled && "الثلث الأخير".equals(label)) {
                triggerMs = eventMs;
                kind = "last_third";
                leadMin = 0;
            } else {
                continue;
            }

            if (triggerMs > now + 5_000L && triggerMs < bestTriggerMs) {
                bestTriggerMs = triggerMs;
                try {
                    JSONObject cand = new JSONObject();
                    cand.put("label", label);
                    cand.put("timeText", timeText);
                    cand.put("triggerMs", triggerMs);
                    cand.put("kind", kind);
                    cand.put("minutesBefore", leadMin);
                    best = cand;
                } catch (Exception ignored) {}
            }
        }
        return best;
    }

    /**
     * Resolves the earliest upcoming Iqama time from both todaySchedule (handles active post-Adhan windows)
     * and the 30-day upcoming queue.
     */
    public static JSONObject resolveNextIqamaAlert(Context context, long minTriggerExclusiveMs) {
        JSONObject prayer = readPrayerSnapshot(context);
        if (prayer == null) return null;

        long now = System.currentTimeMillis();
        long threshold = Math.max(now + 2_000L, minTriggerExclusiveMs);
        long lastIqamaMs = prefs(context).getLong(KEY_LAST_IQAMA_MS, 0L);

        long bestIqamaMs = Long.MAX_VALUE;
        String bestLabel = "";

        JSONArray[] sources = new JSONArray[] {
                prayer.optJSONArray("todaySchedule"),
                prayer.optJSONArray("upcoming")
        };
        for (JSONArray arr : sources) {
            if (arr == null) continue;
            for (int i = 0; i < arr.length(); i++) {
                JSONObject item = arr.optJSONObject(i);
                if (item == null) continue;
                String label = cleanDisplayText(item.optString("label", ""), 32);
                int offsetMin = getIqamaOffsetMinutes(label);
                if (offsetMin <= 0) continue;
                long adhanMs = item.optLong("timeMs", 0L);
                if (adhanMs <= 0L) continue;
                long iqamaMs = adhanMs + (offsetMin * 60_000L);
                if (iqamaMs <= threshold) continue;
                if (lastIqamaMs > 0L && Math.abs(iqamaMs - lastIqamaMs) < 60_000L) continue;
                if (iqamaMs < bestIqamaMs) {
                    bestIqamaMs = iqamaMs;
                    bestLabel = label;
                }
            }
        }

        if (bestLabel.isEmpty() || bestIqamaMs == Long.MAX_VALUE) return null;
        try {
            DateFormat fmt = DateFormat.getTimeInstance(DateFormat.SHORT, new Locale("ar", "EG"));
            JSONObject out = new JSONObject();
            out.put("label", bestLabel);
            // Display actual mosque Iqama time (+5m after the 5-minute early warning trigger).
            out.put("timeText", fmt.format(new Date(bestIqamaMs + 5 * 60_000L)));
            out.put("iqamaMs", bestIqamaMs);
            return out;
        } catch (Exception ignored) {
            return null;
        }
    }

    private static List<String> listIqamaAssetsInDir(Context context, String dirPath) {
        List<String> files = new ArrayList<>();
        try {
            String[] entries = context.getAssets().list(dirPath);
            if (entries == null) return files;
            for (String name : entries) {
                String path = sanitizeIqamaAssetPath(dirPath + "/" + name);
                if (!path.isEmpty()) files.add(path);
            }
            Collections.sort(files);
        } catch (Exception ignored) {}
        return files;
    }

    /** Picks the next non-repeating clip from a pool and mutates poolState in place (queue + last). */
    static String pickNextFromPool(List<String> poolFiles, JSONObject poolState) {
        if (poolFiles == null || poolFiles.isEmpty()) return "";
        Set<String> validSet = new HashSet<>(poolFiles);
        List<String> queue = new ArrayList<>();
        JSONArray savedQueue = poolState.optJSONArray("queue");
        if (savedQueue != null) {
            for (int i = 0; i < savedQueue.length(); i++) {
                String path = savedQueue.optString(i, "");
                if (validSet.contains(path) && !queue.contains(path)) queue.add(path);
            }
        }
        String last = poolState.optString("last", "");
        if (queue.isEmpty()) {
            queue.addAll(poolFiles);
            Collections.shuffle(queue);
            if (queue.size() > 1 && queue.get(0).equals(last)) {
                Collections.swap(queue, 0, queue.size() - 1);
            }
        }
        String chosen = queue.remove(0);
        try {
            JSONArray nextQueue = new JSONArray();
            for (String p : queue) nextQueue.put(p);
            poolState.put("queue", nextQueue);
            poolState.put("last", chosen);
        } catch (Exception ignored) {}
        return chosen;
    }

    /**
     * Rotates Iqama audio clips without repeating until the full pool cycle completes.
     * Checks prayer-specific folder first (e.g. www/assets/iqama/fajr), then www/assets/iqama/general,
     * then www/assets/iqama root. Returns "" if no clips are bundled yet.
     */
    public static synchronized String pickNextIqamaAssetPath(Context context, String prayerLabel) {
        String key = prayerKeyForLabel(prayerLabel);
        String poolId = "";
        List<String> files = Collections.emptyList();

        if (!key.isEmpty()) {
            files = listIqamaAssetsInDir(context, "www/assets/iqama/" + key);
            if (!files.isEmpty()) poolId = key;
        }
        if (files.isEmpty()) {
            files = listIqamaAssetsInDir(context, "www/assets/iqama/general");
            if (!files.isEmpty()) poolId = "general";
        }
        if (files.isEmpty()) {
            files = listIqamaAssetsInDir(context, "www/assets/iqama");
            if (!files.isEmpty()) poolId = "root";
        }
        if (files.isEmpty()) return "";

        JSONObject allState;
        try {
            allState = new JSONObject(prefs(context).getString(KEY_IQAMA_ROTATION_JSON, "{}"));
        } catch (Exception ignored) {
            allState = new JSONObject();
        }
        JSONObject poolState = allState.optJSONObject(poolId);
        if (poolState == null) poolState = new JSONObject();

        String chosen = pickNextFromPool(files, poolState);
        try {
            allState.put(poolId, poolState);
            prefs(context).edit().putString(KEY_IQAMA_ROTATION_JSON, allState.toString()).commit();
        } catch (Exception ignored) {}
        return chosen;
    }

    public static void postIqamaNoticeNotification(Context context, String label, String timeText) {
        if (!hasNotificationPermission(context)) return;
        ensureChannels(context);
        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_PRE_PRAYER)
                .setSmallIcon(R.drawable.ic_notification)
                .setColor(BRAND_COLOR)
                .setContentTitle("باقي ٥ دقائق على الإقامة")
                .setContentText("أدرك صلاة الجماعة")
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setAutoCancel(true)
                .setContentIntent(launchIntent(context, "prayer", 110));
        postIfAllowed(context, ID_IQAMA_NOTICE, builder.build());
    }

    private static boolean usesQaPrayerCard(Context context) {
        return "com.ma3arasool.app".equals(context.getPackageName());
    }

    public static void postPrePrayerNotification(Context context, String label, String timeText, int minutesBefore, String kind) {
        if (!hasNotificationPermission(context)) return;
        ensureChannels(context);
        NumberFormat arNum = NumberFormat.getIntegerInstance(new Locale("ar", "EG"));

        String title;
        String body;
        boolean qaCard = usesQaPrayerCard(context);
        if ("sunrise".equals(kind)) {
            title = "وقت الشروق" + (timeText.isEmpty() ? "" : " · " + timeText);
            body = qaCard ? "حان وقت الشروق" : "أشرقت الشمس الآن — يبدأ وقت صلاة الضحى بعد ربع ساعة ☀️";
        } else if ("last_third".equals(kind)) {
            title = "بدأ الثلث الأخير من الليل" + (timeText.isEmpty() ? "" : " · " + timeText);
            body = qaCard ? "وقت القيام والدعاء" : "وقت السَّحَر وقيام الليل والدعاء المستجاب — أحيِ ليلك ولو بركعتين 🌙";
        } else if (qaCard) {
            int mins = Math.max(1, minutesBefore);
            title = (label.isEmpty() ? "الصلاة القادمة" : "أذان " + label)
                    + (timeText.isEmpty() ? "" : "  ·  " + timeText);
            body = "باقي " + arNum.format(mins) + (mins >= 3 && mins <= 10 ? " دقائق" : " دقيقة")
                    + "، استعد للصلاة";
        } else {
            String cleanLabel = label.isEmpty() ? "الصلاة القادمة" : label;
            int mins = Math.max(1, minutesBefore);
            title = "اقتربت صلاة " + cleanLabel;
            body = "متبقٍ " + arNum.format(mins) + " دقيقة على أذان " + cleanLabel
                    + (timeText.isEmpty() ? "" : " (" + timeText + ")")
                    + " — استعد للصلاة والوضوء 🌿";
        }

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_PRE_PRAYER)
                .setSmallIcon(R.drawable.ic_notification)
                .setColor(BRAND_COLOR)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                .setCategory(NotificationCompat.CATEGORY_REMINDER)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setAutoCancel(true)
                .setContentIntent(launchIntent(context, "prayer", 109));

        try {
            postIfAllowed(context, ID_PRE_PRAYER, builder.build());
        } catch (Exception ignored) {}
    }

    public static void postDailyHadithIfDue(Context context, boolean forceToday) {
        if (!hasNotificationPermission(context)) return;
        ensureChannels(context);
        JSONObject state = readState(context);
        if (!state.optBoolean("dailyHadithReminder", false)) return;

        String todayKey = todayDateKey();
        if (!forceToday && todayKey.equals(state.optString("lastHadithNotifiedDate", ""))) return;

        JSONArray hadiths = state.optJSONArray("hadiths");
        String text = "إنما الأعمال بالنيات، وإنما لكل امرئ ما نوى";
        String source = "صحيح البخاري · ١";
        if (hadiths != null && hadiths.length() > 0) {
            int dayIndex = Calendar.getInstance().get(Calendar.DAY_OF_YEAR);
            JSONObject picked = hadiths.optJSONObject(Math.floorMod(dayIndex, hadiths.length()));
            if (picked != null) {
                String cleanedText = cleanDisplayText(picked.optString("text", text), 400);
                String cleanedSource = cleanDisplayText(picked.optString("source", source), 120);
                if (!cleanedText.isEmpty()) text = cleanedText;
                if (!cleanedSource.isEmpty()) source = cleanedSource;
            }
        }

        String body = "تذكرة ودّ ولطف لقلبك اليوم 🌿 قال رسول الله ﷺ: «" + text + "» — " + source;
        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_HADITH)
                .setSmallIcon(R.drawable.ic_notification)
                .setColor(BRAND_COLOR)
                .setContentTitle("نفحة محبة من هديه ﷺ · حديث اليوم")
                .setContentText(body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setAutoCancel(true)
                .setContentIntent(launchIntent(context, "home", 101));

        try {
            if (!postIfAllowed(context, ID_DAILY_HADITH, builder.build())) return;
            state.put("lastHadithNotifiedDate", todayKey);
            saveState(context, state);
        } catch (Exception ignored) {}
    }

    public static void postSeerahNudgeIfDue(Context context) {
        postSeerahNudgeNow(context, false);
    }

    public static void postSeerahNudgeNow(Context context, boolean force) {
        if (!hasNotificationPermission(context)) return;
        ensureChannels(context);
        JSONObject state = readState(context);
        if (!force && !state.optBoolean("seerahNudgeEnabled", false)) return;

        long now = System.currentTimeMillis();
        long twoDaysMs = 48L * 60L * 60L * 1000L;
        String todayKey = todayDateKey();

        JSONObject lastWatch = state.optJSONObject("lastWatch");
        long watchTs = lastWatch != null ? lastWatch.optLong("updatedAt", 0L) : 0L;
        boolean watchPaused = lastWatch != null && !lastWatch.optString("episodeTitle", "").isEmpty()
                && watchTs > 0 && (now - watchTs >= twoDaysMs);

        JSONObject latestBook = state.optJSONObject("latestBook");
        long bookTs = latestBook != null ? latestBook.optLong("lastReadAt", 0L) : 0L;
        boolean bookPaused = latestBook != null && latestBook.optInt("page", 1) >= 1
                && bookTs > 0 && (now - bookTs >= twoDaysMs);

        if (!force) {
            if (!watchPaused && !bookPaused) return;
            if (todayKey.equals(state.optString("lastContinuityNudgeDate", ""))) return;
            long lastSent = state.optLong("lastContinuityNudgeAt", 0L);
            if (lastSent > 0 && (now - lastSent < twoDaysMs)) return;
        }

        JSONArray pool = loadNudgesFromAssets(context);
        if (pool.length() == 0) return;

        int lastIdx = state.optInt("lastNudgeIndex", -1);
        JSONArray savedQueue = state.optJSONArray("nudgeQueue");
        List<Integer> queue = new ArrayList<>();
        if (savedQueue != null) {
            for (int i = 0; i < savedQueue.length(); i++) {
                int idx = savedQueue.optInt(i, -1);
                if (idx >= 0 && idx < pool.length()) queue.add(idx);
            }
        }
        if (queue.isEmpty()) {
            for (int i = 0; i < pool.length(); i++) queue.add(i);
            Collections.shuffle(queue);
            if (queue.size() > 1 && queue.get(0) == lastIdx) {
                Collections.swap(queue, 0, queue.size() - 1);
            }
        }
        int chosenIdx = queue.remove(0);
        JSONObject picked = pool.optJSONObject(chosenIdx);
        if (picked == null) return;

        StringBuilder stopContext = new StringBuilder();
        NumberFormat arNum = NumberFormat.getIntegerInstance(new Locale("ar", "EG"));
        if ((watchPaused || (force && lastWatch != null && !cleanDisplayText(lastWatch.optString("episodeTitle", ""), 160).isEmpty())) && lastWatch != null) {
            String teacher = cleanDisplayText(lastWatch.optString("teacher", "الشيخ"), 80);
            String epTitle = cleanDisplayText(lastWatch.optString("episodeTitle", ""), 160);
            stopContext.append(" — موضعك مع ")
                    .append(teacher.isEmpty() ? "الشيخ" : teacher)
                    .append(": «")
                    .append(epTitle)
                    .append("»");
        } else if ((bookPaused || (force && latestBook != null && latestBook.optInt("page", 1) > 1)) && latestBook != null) {
            String bookTitle = cleanDisplayText(latestBook.optString("title", "كتاب السيرة"), 160);
            stopContext.append(" — توقفت في «")
                    .append(bookTitle.isEmpty() ? "كتاب السيرة" : bookTitle)
                    .append("» عند صفحة ")
                    .append(arNum.format(Math.max(1, Math.min(10000, latestBook.optInt("page", 1)))));
        }

        String title = cleanDisplayText(picked.optString("title", "طريقٌ إلى الجنة ينتظرك 🌿"), 120);
        if (title.isEmpty()) title = "طريقٌ إلى الجنة ينتظرك 🌿";
        String body = cleanDisplayText(picked.optString("body", ""), 300) + stopContext;

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_SEERAH)
                .setSmallIcon(R.drawable.ic_notification)
                .setColor(BRAND_COLOR)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setPriority(NotificationCompat.PRIORITY_DEFAULT)
                .setAutoCancel(true)
                .setContentIntent(launchIntent(context, "library", 102));

        try {
            if (!postIfAllowed(context, ID_SEERAH_NUDGE, builder.build())) return;
            JSONArray nextQueue = new JSONArray();
            for (Integer idx : queue) nextQueue.put(idx);
            state.put("nudgeQueue", nextQueue);
            state.put("lastNudgeIndex", chosenIdx);
            state.put("lastContinuityNudgeDate", todayKey);
            state.put("lastContinuityNudgeAt", now);
            saveState(context, state);
        } catch (Exception ignored) {}
    }

    // Match the app's ar-SA-u-ca-islamic-umalqura calendar in the phone's zone.
    // The web snapshot may be several days old when the app is in the background.
    private static boolean isRamadan(long nowMs) {
        IslamicCalendar today = new IslamicCalendar();
        today.setCalculationType(IslamicCalendar.CalculationType.ISLAMIC_UMALQURA);
        today.setTimeInMillis(nowMs);
        return today.get(IslamicCalendar.MONTH) == IslamicCalendar.RAMADAN;
    }

    private static int prayerScene(String label, boolean ramadan, boolean compact) {
        if (ramadan) return compact ? R.drawable.qa_ramadan_small : R.drawable.qa_ramadan;
        switch (label) {
            case "الفجر": return compact ? R.drawable.qa_fajr_small : R.drawable.qa_fajr;
            case "الشروق":
            case "الظهر": return compact ? R.drawable.qa_dhuhr_small : R.drawable.qa_dhuhr;
            case "العصر": return compact ? R.drawable.qa_asr_small : R.drawable.qa_asr;
            case "المغرب": return compact ? R.drawable.qa_maghrib_small : R.drawable.qa_maghrib;
            default: return compact ? R.drawable.qa_isha_small : R.drawable.qa_isha;
        }
    }

    public static void postPrayerLockscreenCountdown(Context context) {
        updateAllAppWidgets(context);
        if (!hasNotificationPermission(context)) return;
        ensureChannels(context);
        JSONObject state = readState(context);
        if (!state.optBoolean("lockscreenCountdown", false)) {
            NotificationManagerCompat.from(context).cancel(ID_PRAYER_LOCKSCREEN);
            NotificationScheduler.cancelPrayerRefreshAlarm(context);
            return;
        }
        try {
            // Include sunrise on the display, never in the five adhan alarms.
            JSONObject next = resolveNextPrayer(context, false);
            if (next == null) {
                NotificationManagerCompat.from(context).cancel(ID_PRAYER_LOCKSCREEN);
                NotificationScheduler.cancelPrayerRefreshAlarm(context);
                return;
            }
            String label = next.optString("label", "");
            String timeText = next.optString("timeText", "");
            long targetMs = next.optLong("timeMs", 0L);
            long now = System.currentTimeMillis();
            if (targetMs <= now || label.isEmpty()) {
                NotificationManagerCompat.from(context).cancel(ID_PRAYER_LOCKSCREEN);
                NotificationScheduler.cancelPrayerRefreshAlarm(context);
                return;
            }

            long remainingMs = Math.max(0L, targetMs - now);
            long chronoBase = SystemClock.elapsedRealtime() + remainingMs;
            boolean ramadan = isRamadan(now);
            if (timeText.isEmpty()) {
                timeText = DateFormat.getTimeInstance(DateFormat.SHORT, new Locale("ar", "EG"))
                        .format(new Date(targetMs));
            }
            String title = (ramadan && !"الشروق".equals(label)) ? label : label + " · " + timeText;

            RemoteViews compactView = new RemoteViews(context.getPackageName(), R.layout.notif_prayer_clock_compact);
            compactView.setImageViewResource(R.id.notif_prayer_scene, prayerScene(label, ramadan, true));
            compactView.setTextViewText(R.id.notif_prayer_title, title);
            compactView.setChronometerCountDown(R.id.notif_chronometer, true);
            compactView.setChronometer(R.id.notif_chronometer, chronoBase, null, true);

            RemoteViews expandedView = new RemoteViews(context.getPackageName(), R.layout.notif_prayer_clock_expanded);
            expandedView.setImageViewResource(R.id.notif_prayer_scene, prayerScene(label, ramadan, false));
            expandedView.setTextViewText(R.id.notif_prayer_title_big, title);
            expandedView.setChronometerCountDown(R.id.notif_chronometer_big, true);
            expandedView.setChronometer(R.id.notif_chronometer_big, chronoBase, null, true);
            Intent dismissIntent = new Intent(context, PrayerLockscreenReceiver.class);
            dismissIntent.setAction(PrayerLockscreenReceiver.ACTION_COUNTDOWN_DISMISSED);
            PendingIntent dismissPi = PendingIntent.getBroadcast(
                    context,
                    108,
                    dismissIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );

            NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_PRAYER)
                    .setSmallIcon(R.drawable.ic_notification)
                    .setColor(BRAND_COLOR)
                    .setContentTitle(title)
                    .setContentText("الوقت المتبقي حتى " + label)
                    .setStyle(new NotificationCompat.DecoratedCustomViewStyle())
                    .setCustomContentView(compactView)
                    .setCustomBigContentView(expandedView)
                    .setCategory(NotificationCompat.CATEGORY_EVENT)
                    .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                    .setOngoing(true)
                    .setOnlyAlertOnce(true)
                    .setPriority(NotificationCompat.PRIORITY_HIGH)
                    .setDeleteIntent(dismissPi)
                    .setContentIntent(launchIntent(context, "prayer", 103));

            builder.setShowWhen(false);
            if (!postIfAllowed(context, ID_PRAYER_LOCKSCREEN, builder.build())) return;
            NotificationScheduler.schedulePrayerRefreshAlarm(context, targetMs + 1500L);
        } catch (Exception ignored) {}
    }

    private static JSONArray loadNudgesFromAssets(Context context) {
        try (InputStream is = context.getAssets().open("www/assets/seerah/nudges.json");
             BufferedReader reader = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8))) {
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = reader.readLine()) != null) sb.append(line);
            return new JSONArray(sb.toString());
        } catch (Exception ignored) {
            return new JSONArray();
        }
    }
}

