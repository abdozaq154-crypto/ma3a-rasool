package com.ma3arasool.app.notifications;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.PowerManager;

import androidx.core.content.ContextCompat;

import org.json.JSONObject;

/** Fires at exact prayer time to trigger native Adhan playback and schedule the next prayer. */
public class AdhanAlarmReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;

        PowerManager.WakeLock handoffLock = null;
        try {
            PowerManager pm = context.getSystemService(PowerManager.class);
            if (pm != null) {
                handoffLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "ma3arasool:AdhanAlarmHandoff");
                handoffLock.setReferenceCounted(false);
                handoffLock.acquire(15_000L);
            }
        } catch (Exception ignored) {}

        try {
            JSONObject state = NotificationHelper.readState(context);
            if (!state.optBoolean("adhanEnabled", true)) return;

            long prayerTimeMs = intent.getLongExtra(NotificationScheduler.EXTRA_PRAYER_TIME_MS, 0L);
            String label = NotificationHelper.cleanDisplayText(
                    intent.getStringExtra(NotificationScheduler.EXTRA_PRAYER_LABEL), 32);
            String timeText = NotificationHelper.cleanDisplayText(
                    intent.getStringExtra(NotificationScheduler.EXTRA_PRAYER_TIME_TEXT), 32);

            long lastPlayedMs = NotificationHelper.prefs(context).getLong(NotificationHelper.KEY_LAST_ADHAN_MS, 0L);
            long nextAfterMs = Math.max(System.currentTimeMillis(), prayerTimeMs) + 60_000L;
            if (prayerTimeMs > 0L && Math.abs(prayerTimeMs - lastPlayedMs) < 60_000L) {
                // Even on duplicate alarm firing, ALWAYS keep the next prayer (e.g., Fajr after Isha) scheduled!
                NotificationScheduler.scheduleNextAdhanAlarmAfter(context, nextAfterMs);
                NotificationScheduler.scheduleNextPrePrayerAlarm(context);
                NotificationScheduler.scheduleNextIqamaAlarm(context);
                return;
            }
            if (prayerTimeMs > 0L) {
                NotificationHelper.prefs(context).edit().putLong(NotificationHelper.KEY_LAST_ADHAN_MS, prayerTimeMs).commit();
            }

            Intent serviceIntent = new Intent(context, AdhanPlaybackService.class);
            serviceIntent.setAction(AdhanPlaybackService.ACTION_PLAY_ADHAN);
            serviceIntent.putExtra(NotificationScheduler.EXTRA_PRAYER_LABEL, label);
            serviceIntent.putExtra(NotificationScheduler.EXTRA_PRAYER_TIME_TEXT, timeText);
            // Keep CPU continuously awake across broadcast -> ForegroundService handoff during overnight Doze.
            AdhanPlaybackService.acquireHandoffWakeLock(context);
            boolean fgsStarted = false;
            try {
                ContextCompat.startForegroundService(context, serviceIntent);
                fgsStarted = true;
            } catch (Exception ignored) {
                AdhanPlaybackService.releaseHandoffWakeLock();
            }

            if (!fgsStarted && NotificationHelper.hasNotificationPermission(context)) {
                // Fallback if OS blocked background FGS (e.g., exact alarm not yet granted on Android 14+)
                try {
                    NotificationHelper.ensureChannels(context);
                    String title = "حان الآن موعد أذان " + (label.isEmpty() ? "الصلاة" : label);
                    String body = timeText.isEmpty()
                            ? "افتح «مع الرسول ﷺ» لتفعيل دقة وقت الأذان لتشغيل صوت الأذان تلقائيًا"
                            : "الوقت: " + timeText + " — حيَّ على الصلاة";
                    androidx.core.app.NotificationCompat.Builder b = new androidx.core.app.NotificationCompat.Builder(
                            context, NotificationHelper.CHANNEL_PRE_PRAYER)
                            .setSmallIcon(com.ma3arasool.app.R.drawable.ic_notification)
                            .setColor(NotificationHelper.BRAND_COLOR)
                            .setContentTitle(title)
                            .setContentText(body)
                            .setCategory(androidx.core.app.NotificationCompat.CATEGORY_ALARM)
                            .setVisibility(androidx.core.app.NotificationCompat.VISIBILITY_PUBLIC)
                            .setPriority(androidx.core.app.NotificationCompat.PRIORITY_MAX)
                            .setAutoCancel(true)
                            .setContentIntent(NotificationHelper.launchIntent(context, "prayer", 106));
                    NotificationHelper.postIfAllowed(context, NotificationHelper.ID_ADHAN_NOTICE, b.build());
                } catch (Exception ignored) {}
            }

            NotificationHelper.postPrayerLockscreenCountdown(context);
            NotificationScheduler.scheduleNextAdhanAlarmAfter(context, nextAfterMs);
            NotificationScheduler.scheduleNextPrePrayerAlarm(context);
            NotificationScheduler.scheduleNextIqamaAlarm(context);
        } finally {
            if (handoffLock != null && handoffLock.isHeld()) {
                try { handoffLock.release(); } catch (Exception ignored) {}
            }
        }
    }
}
