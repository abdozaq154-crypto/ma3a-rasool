package com.ma3arasool.app.notifications;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.PowerManager;

/** Fires before each prayer (default 15 minutes) and optionally at Sunrise / Last Third of Night. */
public class PrePrayerAlarmReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;

        PowerManager.WakeLock lock = null;
        try {
            PowerManager pm = context.getSystemService(PowerManager.class);
            if (pm != null) {
                lock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "ma3arasool:PrePrayerAlert");
                lock.setReferenceCounted(false);
                lock.acquire(10_000L);
            }
        } catch (Exception ignored) {}

        try {
            long triggerMs = intent.getLongExtra(NotificationScheduler.EXTRA_PRAYER_TIME_MS, 0L);
            String label = NotificationHelper.cleanDisplayText(
                    intent.getStringExtra(NotificationScheduler.EXTRA_PRAYER_LABEL), 32);
            String timeText = NotificationHelper.cleanDisplayText(
                    intent.getStringExtra(NotificationScheduler.EXTRA_PRAYER_TIME_TEXT), 32);
            String kind = NotificationHelper.cleanDisplayText(
                    intent.getStringExtra(NotificationScheduler.EXTRA_ALERT_KIND), 24);
            int minutesBefore = intent.getIntExtra(NotificationScheduler.EXTRA_MINUTES_BEFORE, 15);

            long lastMs = NotificationHelper.prefs(context).getLong(NotificationHelper.KEY_LAST_PRE_PRAYER_MS, 0L);
            if (triggerMs > 0L && Math.abs(triggerMs - lastMs) < 60_000L) {
                NotificationScheduler.scheduleNextPrePrayerAlarm(context);
                return;
            }
            if (triggerMs > 0L) {
                NotificationHelper.prefs(context).edit().putLong(NotificationHelper.KEY_LAST_PRE_PRAYER_MS, triggerMs).apply();
            }

            NotificationHelper.postPrePrayerNotification(context, label, timeText, minutesBefore, kind);
            NotificationHelper.updateAllAppWidgets(context);
            NotificationScheduler.scheduleNextPrePrayerAlarm(context);
        } finally {
            if (lock != null && lock.isHeld()) {
                try { lock.release(); } catch (Exception ignored) {}
            }
        }
    }
}
