package com.ma3arasool.app.notifications;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

import org.json.JSONObject;

import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/** Refreshes the ongoing lockscreen prayer countdown on prayer transitions or accidental swipe-away. */
public class PrayerLockscreenReceiver extends BroadcastReceiver {
    public static final String ACTION_COUNTDOWN_DISMISSED = "com.ma3arasool.app.action.COUNTDOWN_DISMISSED";
    private static final ScheduledExecutorService RESTORE_EXECUTOR = Executors.newSingleThreadScheduledExecutor();

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null) return;
        String action = intent != null ? intent.getAction() : null;
        if (ACTION_COUNTDOWN_DISMISSED.equals(action)) {
            JSONObject state = NotificationHelper.readState(context);
            if (!state.optBoolean("lockscreenCountdown", false)) {
                return;
            }
            final PendingResult pr = goAsync();
            final Context appCtx = context.getApplicationContext();
            RESTORE_EXECUTOR.schedule(() -> {
                try {
                    if (NotificationHelper.readState(appCtx).optBoolean("lockscreenCountdown", false)) {
                        NotificationHelper.postPrayerLockscreenCountdown(appCtx);
                    }
                } finally {
                    pr.finish();
                }
            }, 650, TimeUnit.MILLISECONDS);
            return;
        }
        NotificationHelper.postPrayerLockscreenCountdown(context);
    }
}
