package com.ma3arasool.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import com.ma3arasool.app.notifications.AdhanPlaybackService;
import com.ma3arasool.app.notifications.IqamaAlarmReceiver;
import com.ma3arasool.app.notifications.NotificationScheduler;

/** ADB-only (DUMP permission, phoneQa only) trigger to test real IqamaAlarmReceiver playback on device. */
public final class QaTrigger extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        if (intent != null && "stop".equals(intent.getStringExtra("cmd"))) {
            context.startService(new Intent(context, AdhanPlaybackService.class)
                .setAction(AdhanPlaybackService.ACTION_STOP_ADHAN));
            return;
        }
        boolean fajr = intent != null && "fajr".equalsIgnoreCase(intent.getStringExtra("pool"));
        Intent iqama = new Intent(context, IqamaAlarmReceiver.class)
            .putExtra(NotificationScheduler.EXTRA_PRAYER_LABEL, fajr ? "الفجر" : "العشاء")
            .putExtra(NotificationScheduler.EXTRA_PRAYER_TIME_TEXT, fajr ? "٥:٤١ ص" : "٦:٤٠ م")
            .putExtra(NotificationScheduler.EXTRA_PRAYER_TIME_MS, System.currentTimeMillis());
        new IqamaAlarmReceiver().onReceive(context, iqama);
    }
}
