package com.ma3arasool.app.notifications;

import android.content.Context;

import androidx.annotation.NonNull;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

public class PrayerCountdownWorker extends Worker {
    public PrayerCountdownWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    @NonNull
    @Override
    public Result doWork() {
        Context app = getApplicationContext();
        NotificationHelper.postPrayerLockscreenCountdown(app);
        NotificationScheduler.scheduleNextAdhanAlarm(app);
        NotificationScheduler.scheduleNextPrePrayerAlarm(app);
        NotificationScheduler.scheduleNextIqamaAlarm(app);
        return Result.success();
    }
}
