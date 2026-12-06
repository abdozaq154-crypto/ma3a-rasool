package com.ma3arasool.app.notifications;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class DailyHadithReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        NotificationHelper.postDailyHadithIfDue(context, false);
        NotificationScheduler.scheduleDailyHadithAlarm(context, NotificationHelper.readState(context));
    }
}
