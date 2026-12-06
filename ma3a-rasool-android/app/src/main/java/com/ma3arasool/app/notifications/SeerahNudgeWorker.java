package com.ma3arasool.app.notifications;

import android.content.Context;

import androidx.annotation.NonNull;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

public class SeerahNudgeWorker extends Worker {
    public SeerahNudgeWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    @NonNull
    @Override
    public Result doWork() {
        NotificationHelper.postSeerahNudgeIfDue(getApplicationContext());
        return Result.success();
    }
}
