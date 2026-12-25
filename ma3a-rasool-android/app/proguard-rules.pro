# Release ProGuard / R8 rules for Ma'a Rasool Android
-keep class com.ma3arasool.app.HomePreview { *; }
-keep class com.ma3arasool.app.MainActivity { *; }
-keep class com.ma3arasool.app.MainActivity$* { *; }
-keep class com.ma3arasool.app.billing.** { *; }
-keep class com.ma3arasool.app.notifications.** { *; }

# Keep no-arg constructors for RoomDatabase subclasses (required under AGP 9 R8 full mode for WorkDatabase_Impl)
-keep class * extends androidx.room.RoomDatabase {
    <init>();
}

# Keep WorkManager Workers instantiated via reflection
-keepclassmembers public class * extends androidx.work.ListenableWorker {
    public <init>(android.content.Context, androidx.work.WorkerParameters);
}
