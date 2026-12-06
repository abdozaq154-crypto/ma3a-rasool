package com.ma3arasool.app.notifications;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class DebugNotificationReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        String kind = intent != null ? intent.getStringExtra("kind") : "all";
        if ("hadith".equals(kind)) {
            NotificationHelper.postDailyHadithIfDue(context, true);
        } else if ("seerah".equals(kind)) {
            NotificationHelper.postSeerahNudgeNow(context, true);
        } else {
            NotificationHelper.postDailyHadithIfDue(context, true);
            NotificationHelper.postSeerahNudgeNow(context, true);
        }
    }
}
