package com.ma3arasool.app.notifications;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;

import org.json.JSONObject;

import java.util.Calendar;
import java.util.concurrent.TimeUnit;

public final class NotificationScheduler {
    private static final String WORK_SEERAH_NUDGE = "ma3a_rasool_seerah_nudge";
    private static final String WORK_PRAYER_LOCKSCREEN = "ma3a_rasool_prayer_countdown";
    private static final int ALARM_DAILY_HADITH = 2001;
    private static final int ALARM_PRAYER_REFRESH = 2002;
    private static final int ALARM_ADHAN_PRAYER = 2003;
    private static final int ALARM_PRE_PRAYER = 2004;
    private static final int ALARM_IQAMA_PRAYER = 2005;

    public static final String EXTRA_PRAYER_LABEL = "prayer_label";
    public static final String EXTRA_PRAYER_TIME_TEXT = "prayer_time_text";
    public static final String EXTRA_PRAYER_TIME_MS = "prayer_time_ms";
    public static final String EXTRA_ALERT_KIND = "alert_kind";
    public static final String EXTRA_MINUTES_BEFORE = "minutes_before";

    private NotificationScheduler() {}

    public static boolean canScheduleExactAlarms(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return true;
        AlarmManager am = context.getSystemService(AlarmManager.class);
        return am != null && am.canScheduleExactAlarms();
    }

    public static void rescheduleAll(Context context) {
        NotificationHelper.ensureChannels(context);
        JSONObject state = NotificationHelper.readState(context);
        scheduleDailyHadithAlarm(context, state);
        scheduleNextAdhanAlarm(context);
        scheduleNextPrePrayerAlarm(context);
        scheduleNextIqamaAlarm(context);
        scheduleBackgroundWorkers(context, state);
    }

    public static void scheduleDailyHadithAlarm(Context context, JSONObject state) {
        AlarmManager am = context.getSystemService(AlarmManager.class);
        if (am == null) return;

        Intent intent = new Intent(context, DailyHadithReceiver.class);
        PendingIntent pi = PendingIntent.getBroadcast(
                context,
                ALARM_DAILY_HADITH,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        if (!state.optBoolean("dailyHadithReminder", false) || !NotificationHelper.hasNotificationPermission(context)) {
            am.cancel(pi);
            return;
        }

        String time = state.optString("dailyHadithTime", "08:00");
        int hour = 8;
        int minute = 0;
        try {
            String[] parts = time.split(":");
            if (parts.length == 2) {
                hour = Math.max(0, Math.min(23, Integer.parseInt(parts[0].trim())));
                minute = Math.max(0, Math.min(59, Integer.parseInt(parts[1].trim())));
            }
        } catch (Exception ignored) {}

        Calendar target = Calendar.getInstance();
        target.set(Calendar.HOUR_OF_DAY, hour);
        target.set(Calendar.MINUTE, minute);
        target.set(Calendar.SECOND, 0);
        target.set(Calendar.MILLISECOND, 0);
        if (target.getTimeInMillis() <= System.currentTimeMillis()) {
            target.add(Calendar.DAY_OF_YEAR, 1);
        }

        try {
            if (canScheduleExactAlarms(context)) {
                PendingIntent showIntent = NotificationHelper.launchIntent(context, "home", 107);
                am.setAlarmClock(new AlarmManager.AlarmClockInfo(target.getTimeInMillis(), showIntent), pi);
                return;
            }
        } catch (SecurityException ignored) {}
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, target.getTimeInMillis(), pi);
    }

    public static void scheduleBackgroundWorkers(Context context, JSONObject state) {
        WorkManager wm = WorkManager.getInstance(context.getApplicationContext());
        if (!NotificationHelper.hasNotificationPermission(context)) {
            wm.cancelUniqueWork(WORK_SEERAH_NUDGE);
        } else if (state.optBoolean("seerahNudgeEnabled", false)) {
            PeriodicWorkRequest seerahWork = new PeriodicWorkRequest.Builder(SeerahNudgeWorker.class, 12, TimeUnit.HOURS)
                    .setInitialDelay(4, TimeUnit.HOURS)
                    .build();
            wm.enqueueUniquePeriodicWork(WORK_SEERAH_NUDGE, ExistingPeriodicWorkPolicy.KEEP, seerahWork);
        } else {
            wm.cancelUniqueWork(WORK_SEERAH_NUDGE);
        }

        // Keep PrayerCountdownWorker active as both lockscreen/widget updater AND alarm reliability watchdog.
        boolean lockscreenOn = state.optBoolean("lockscreenCountdown", false);
        boolean adhanOrAlertsOn = state.optBoolean("adhanEnabled", true)
                || state.optBoolean("prePrayerEnabled", true)
                || state.optBoolean("sunriseAlertEnabled", false)
                || state.optBoolean("lastThirdAlertEnabled", false)
                || NotificationHelper.readPrayerSnapshot(context) != null;

        if (lockscreenOn) {
            PeriodicWorkRequest prayerWork = new PeriodicWorkRequest.Builder(PrayerCountdownWorker.class, 15, TimeUnit.MINUTES)
                    .setInitialDelay(15, TimeUnit.MINUTES)
                    .build();
            wm.enqueueUniquePeriodicWork(WORK_PRAYER_LOCKSCREEN, ExistingPeriodicWorkPolicy.UPDATE, prayerWork);
        } else if (adhanOrAlertsOn) {
            PeriodicWorkRequest watchdogWork = new PeriodicWorkRequest.Builder(PrayerCountdownWorker.class, 3, TimeUnit.HOURS)
                    .setInitialDelay(1, TimeUnit.HOURS)
                    .build();
            wm.enqueueUniquePeriodicWork(WORK_PRAYER_LOCKSCREEN, ExistingPeriodicWorkPolicy.KEEP, watchdogWork);
        } else {
            wm.cancelUniqueWork(WORK_PRAYER_LOCKSCREEN);
        }
    }

    public static void schedulePrayerRefreshAlarm(Context context, long triggerAtMs) {
        AlarmManager am = context.getSystemService(AlarmManager.class);
        if (am == null || triggerAtMs <= System.currentTimeMillis()) return;
        PendingIntent pi = PendingIntent.getBroadcast(
                context,
                ALARM_PRAYER_REFRESH,
                new Intent(context, PrayerLockscreenReceiver.class),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        try {
            if (canScheduleExactAlarms(context)) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
                return;
            }
        } catch (SecurityException ignored) {}
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
    }

    public static void cancelPrayerRefreshAlarm(Context context) {
        AlarmManager am = context.getSystemService(AlarmManager.class);
        if (am == null) return;
        PendingIntent pi = PendingIntent.getBroadcast(
                context,
                ALARM_PRAYER_REFRESH,
                new Intent(context, PrayerLockscreenReceiver.class),
                PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE
        );
        if (pi != null) am.cancel(pi);
    }

    public static void scheduleNextAdhanAlarm(Context context) {
        scheduleNextAdhanAlarmAfter(context, System.currentTimeMillis());
    }

    public static void scheduleNextAdhanAlarmAfter(Context context, long minTimeExclusiveMs) {
        AlarmManager am = context.getSystemService(AlarmManager.class);
        if (am == null) return;

        JSONObject state = NotificationHelper.readState(context);
        if (!state.optBoolean("adhanEnabled", true)) {
            cancelAdhanAlarm(context);
            return;
        }

        JSONObject next = NotificationHelper.resolveNextPrayer(context, true, minTimeExclusiveMs);
        if (next == null) {
            cancelAdhanAlarm(context);
            return;
        }

        long triggerAtMs = next.optLong("timeMs", 0L);
        String label = next.optString("label", "");
        String timeText = next.optString("timeText", "");
        if (triggerAtMs <= System.currentTimeMillis() || label.isEmpty()) {
            cancelAdhanAlarm(context);
            return;
        }

        Intent intent = new Intent(context, AdhanAlarmReceiver.class);
        intent.putExtra(EXTRA_PRAYER_LABEL, label);
        intent.putExtra(EXTRA_PRAYER_TIME_TEXT, timeText);
        intent.putExtra(EXTRA_PRAYER_TIME_MS, triggerAtMs);

        PendingIntent pi = PendingIntent.getBroadcast(
                context,
                ALARM_ADHAN_PRAYER,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        try {
            if (canScheduleExactAlarms(context)) {
                PendingIntent showIntent = NotificationHelper.launchIntent(context, "prayer", 106);
                am.setAlarmClock(new AlarmManager.AlarmClockInfo(triggerAtMs, showIntent), pi);
                return;
            }
        } catch (SecurityException ignored) {}

        // Use setAndAllowWhileIdle instead of setWindow so overnight Doze never defers Fajr until morning.
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
    }

    public static void cancelAdhanAlarm(Context context) {
        AlarmManager am = context.getSystemService(AlarmManager.class);
        if (am == null) return;
        PendingIntent pi = PendingIntent.getBroadcast(
                context,
                ALARM_ADHAN_PRAYER,
                new Intent(context, AdhanAlarmReceiver.class),
                PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE
        );
        if (pi != null) am.cancel(pi);
    }

    public static void scheduleNextPrePrayerAlarm(Context context) {
        AlarmManager am = context.getSystemService(AlarmManager.class);
        if (am == null) return;

        JSONObject nextAlert = NotificationHelper.resolveNextPrePrayerAlert(context);
        if (nextAlert == null) {
            cancelPrePrayerAlarm(context);
            return;
        }

        long triggerAtMs = nextAlert.optLong("triggerMs", 0L);
        String label = nextAlert.optString("label", "");
        String timeText = nextAlert.optString("timeText", "");
        String kind = nextAlert.optString("kind", "pre_prayer");
        int minutesBefore = nextAlert.optInt("minutesBefore", 15);
        if (triggerAtMs <= System.currentTimeMillis() || label.isEmpty()) {
            cancelPrePrayerAlarm(context);
            return;
        }

        Intent intent = new Intent(context, PrePrayerAlarmReceiver.class);
        intent.putExtra(EXTRA_PRAYER_LABEL, label);
        intent.putExtra(EXTRA_PRAYER_TIME_TEXT, timeText);
        intent.putExtra(EXTRA_PRAYER_TIME_MS, triggerAtMs);
        intent.putExtra(EXTRA_ALERT_KIND, kind);
        intent.putExtra(EXTRA_MINUTES_BEFORE, minutesBefore);

        PendingIntent pi = PendingIntent.getBroadcast(
                context,
                ALARM_PRE_PRAYER,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        try {
            if (canScheduleExactAlarms(context)) {
                PendingIntent showIntent = NotificationHelper.launchIntent(context, "prayer", 109);
                am.setAlarmClock(new AlarmManager.AlarmClockInfo(triggerAtMs, showIntent), pi);
                return;
            }
        } catch (SecurityException ignored) {}

        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
    }

    public static void cancelPrePrayerAlarm(Context context) {
        AlarmManager am = context.getSystemService(AlarmManager.class);
        if (am == null) return;
        PendingIntent pi = PendingIntent.getBroadcast(
                context,
                ALARM_PRE_PRAYER,
                new Intent(context, PrePrayerAlarmReceiver.class),
                PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE
        );
        if (pi != null) am.cancel(pi);
    }

    public static void scheduleNextIqamaAlarm(Context context) {
        scheduleNextIqamaAlarmAfter(context, System.currentTimeMillis());
    }

    public static void scheduleNextIqamaAlarmAfter(Context context, long minTimeExclusiveMs) {
        AlarmManager am = context.getSystemService(AlarmManager.class);
        if (am == null) return;

        JSONObject next = NotificationHelper.resolveNextIqamaAlert(context, minTimeExclusiveMs);
        if (next == null) {
            cancelIqamaAlarm(context);
            return;
        }

        long triggerAtMs = next.optLong("iqamaMs", 0L);
        String label = next.optString("label", "");
        String timeText = next.optString("timeText", "");
        if (triggerAtMs <= System.currentTimeMillis() || label.isEmpty()) {
            cancelIqamaAlarm(context);
            return;
        }

        Intent intent = new Intent(context, IqamaAlarmReceiver.class);
        intent.putExtra(EXTRA_PRAYER_LABEL, label);
        intent.putExtra(EXTRA_PRAYER_TIME_TEXT, timeText);
        intent.putExtra(EXTRA_PRAYER_TIME_MS, triggerAtMs);

        PendingIntent pi = PendingIntent.getBroadcast(
                context,
                ALARM_IQAMA_PRAYER,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        try {
            if (canScheduleExactAlarms(context)) {
                PendingIntent showIntent = NotificationHelper.launchIntent(context, "prayer", 110);
                am.setAlarmClock(new AlarmManager.AlarmClockInfo(triggerAtMs, showIntent), pi);
                return;
            }
        } catch (SecurityException ignored) {}

        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
    }

    public static void cancelIqamaAlarm(Context context) {
        AlarmManager am = context.getSystemService(AlarmManager.class);
        if (am == null) return;
        PendingIntent pi = PendingIntent.getBroadcast(
                context,
                ALARM_IQAMA_PRAYER,
                new Intent(context, IqamaAlarmReceiver.class),
                PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE
        );
        if (pi != null) am.cancel(pi);
    }
}
