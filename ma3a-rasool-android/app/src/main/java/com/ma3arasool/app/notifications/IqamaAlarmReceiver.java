package com.ma3arasool.app.notifications;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.PowerManager;

import androidx.core.content.ContextCompat;

/** Fires at exact Iqama time to play the next rotated voice alert and schedule the following Iqama. */
public class IqamaAlarmReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;

        PowerManager.WakeLock handoffLock = null;
        try {
            PowerManager pm = context.getSystemService(PowerManager.class);
            if (pm != null) {
                handoffLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "ma3arasool:IqamaAlarmHandoff");
                handoffLock.setReferenceCounted(false);
                handoffLock.acquire(15_000L);
            }
        } catch (Exception ignored) {}

        try {
            long iqamaMs = intent.getLongExtra(NotificationScheduler.EXTRA_PRAYER_TIME_MS, 0L);
            String label = NotificationHelper.cleanDisplayText(
                    intent.getStringExtra(NotificationScheduler.EXTRA_PRAYER_LABEL), 32);
            String timeText = NotificationHelper.cleanDisplayText(
                    intent.getStringExtra(NotificationScheduler.EXTRA_PRAYER_TIME_TEXT), 32);

            long lastPlayedMs = NotificationHelper.prefs(context).getLong(NotificationHelper.KEY_LAST_IQAMA_MS, 0L);
            long nextAfterMs = Math.max(System.currentTimeMillis(), iqamaMs) + 60_000L;
            if (iqamaMs > 0L && Math.abs(iqamaMs - lastPlayedMs) < 60_000L) {
                NotificationScheduler.scheduleNextIqamaAlarmAfter(context, nextAfterMs);
                return;
            }
            if (iqamaMs > 0L) {
                NotificationHelper.prefs(context).edit().putLong(NotificationHelper.KEY_LAST_IQAMA_MS, iqamaMs).commit();
            }

            String assetPath = NotificationHelper.pickNextIqamaAssetPath(context, label);
            boolean fgsStarted = false;
            if (!assetPath.isEmpty()) {
                Intent serviceIntent = new Intent(context, AdhanPlaybackService.class);
                serviceIntent.setAction(AdhanPlaybackService.ACTION_PLAY_IQAMA);
                serviceIntent.putExtra(NotificationScheduler.EXTRA_PRAYER_LABEL, label);
                serviceIntent.putExtra(NotificationScheduler.EXTRA_PRAYER_TIME_TEXT, timeText);
                serviceIntent.putExtra(AdhanPlaybackService.EXTRA_AUDIO_ASSET_PATH, assetPath);
                AdhanPlaybackService.acquireHandoffWakeLock(context);
                try {
                    ContextCompat.startForegroundService(context, serviceIntent);
                    fgsStarted = true;
                } catch (Exception ignored) {
                    AdhanPlaybackService.releaseHandoffWakeLock();
                }
            }

            if (!fgsStarted) {
                NotificationHelper.postIqamaNoticeNotification(context, label, timeText);
            }

            NotificationHelper.postPrayerLockscreenCountdown(context);
            NotificationScheduler.scheduleNextIqamaAlarmAfter(context, nextAfterMs);
        } finally {
            if (handoffLock != null && handoffLock.isHeld()) {
                try { handoffLock.release(); } catch (Exception ignored) {}
            }
        }
    }
}
