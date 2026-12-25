package com.ma3arasool.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;

import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.media.AudioManager;
import android.service.notification.StatusBarNotification;

import androidx.core.content.ContextCompat;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;

import com.ma3arasool.app.notifications.AdhanPlaybackService;
import com.ma3arasool.app.notifications.ClockPrayerWidgetProvider;
import com.ma3arasool.app.notifications.DatePrayerWidgetProvider;
import com.ma3arasool.app.notifications.DhikrWidgetProvider;
import com.ma3arasool.app.notifications.NotificationHelper;
import com.ma3arasool.app.notifications.NotificationScheduler;
import com.ma3arasool.app.notifications.OccasionsWidgetProvider;
import com.ma3arasool.app.notifications.PrayerCountdownWidgetProvider;
import com.ma3arasool.app.notifications.PrayerProgressWidgetProvider;
import com.ma3arasool.app.notifications.PrayerTableWidgetProvider;
import com.ma3arasool.app.notifications.WidgetConfig;
import com.ma3arasool.app.notifications.WidgetGlassRenderer;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;

@RunWith(AndroidJUnit4.class)
public class UpdateV11NativeTest {
    private Context ctx;
    private String savedState, savedQueue;
    private long savedLast;
    private int originalVolume = -1;

    private AudioManager prepareAudio() {
        AudioManager am = ctx.getSystemService(AudioManager.class);
        assertNotNull(am);
        assertFalse("Skip audio tests during calls", AdhanPlaybackService.isCallActive(am));
        assertFalse("Run audio tests when other media is paused", am.isMusicActive());
        originalVolume = am.getStreamVolume(AudioManager.STREAM_MUSIC);
        am.setStreamVolume(AudioManager.STREAM_MUSIC, 2, 0);
        return am;
    }

    @SuppressWarnings("deprecation")
    private boolean adhanRunning() {
        android.app.ActivityManager manager = ctx.getSystemService(android.app.ActivityManager.class);
        for (android.app.ActivityManager.RunningServiceInfo service : manager.getRunningServices(100)) {
            if (service.service.getClassName().equals(AdhanPlaybackService.class.getName())) return true;
        }
        return false;
    }

    @Before
    public void setUp() {
        ctx = InstrumentationRegistry.getInstrumentation().getTargetContext();
        assertTrue(ctx.getPackageName().endsWith(".dev"));
        android.content.SharedPreferences prefs = NotificationHelper.prefs(ctx);
        savedState = prefs.getString(NotificationHelper.KEY_STATE_JSON, null);
        savedQueue = prefs.getString(NotificationHelper.KEY_NEXT_PRAYER_JSON, null);
        savedLast = prefs.getLong(NotificationHelper.KEY_LAST_ADHAN_MS, -1L);
        NotificationHelper.ensureChannels(ctx);
    }

    @After
    public void tearDown() {
        if (ctx == null || !ctx.getPackageName().endsWith(".dev")) return;
        // Stop Adhan if running and cancel test notifications cleanly
        try {
            ctx.stopService(new Intent(ctx, AdhanPlaybackService.class));
        } catch (Exception ignored) {}
        if (originalVolume >= 0) {
            ctx.getSystemService(AudioManager.class).setStreamVolume(AudioManager.STREAM_MUSIC, originalVolume, 0);
        }
        android.content.SharedPreferences.Editor editor = NotificationHelper.prefs(ctx).edit()
                .putString(NotificationHelper.KEY_STATE_JSON, savedState)
                .putString(NotificationHelper.KEY_NEXT_PRAYER_JSON, savedQueue);
        if (savedLast == -1L) editor.remove(NotificationHelper.KEY_LAST_ADHAN_MS);
        else editor.putLong(NotificationHelper.KEY_LAST_ADHAN_MS, savedLast);
        editor.commit();
        NotificationScheduler.scheduleNextAdhanAlarm(ctx);
        NotificationScheduler.scheduleNextPrePrayerAlarm(ctx);
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm != null) {
            nm.cancel(NotificationHelper.ID_PRE_PRAYER);
            nm.cancel(NotificationHelper.ID_ADHAN_NOTICE);
        }
    }

    @Test
    public void testThirtyDayScheduleAndPrePrayerResolution() throws Exception {
        long now = System.currentTimeMillis();
        JSONArray upcoming = new JSONArray();
        // Put Sunrise first (+10 min), Last Third (+20 min), Dhuhr (+45 min), then 29 full days of seven events
        String[] labels = {"الفجر", "الشروق", "الظهر", "العصر", "المغرب", "العشاء", "الثلث الأخير"};
        upcoming.put(new JSONObject().put("label", "الشروق").put("timeText", "٦:٢٥ ص").put("timeMs", now + 10 * 60_000L));
        upcoming.put(new JSONObject().put("label", "الثلث الأخير").put("timeText", "١٢:٥٥ ص").put("timeMs", now + 20 * 60_000L));
        upcoming.put(new JSONObject().put("label", "الظهر").put("timeText", "١١:٤٢ ص").put("timeMs", now + 45 * 60_000L));
        for (int day = 1; day <= 29; day++) {
            for (int j = 0; j < labels.length; j++) {
                long t = now + (day * 86_400_000L) + (j * 7_200_000L);
                upcoming.put(new JSONObject().put("label", labels[j]).put("timeText", "١٢:٠٠").put("timeMs", t));
            }
        }
        JSONArray todaySchedule = new JSONArray();
        todaySchedule.put(new JSONObject().put("key", "fajr").put("label", "الفجر").put("timeText", "٤:٥٤ ص").put("timeMs", now - 3_600_000L));
        todaySchedule.put(new JSONObject().put("key", "sunrise").put("label", "الشروق").put("timeText", "٦:٢٥ ص").put("timeMs", now + 10 * 60_000L));
        todaySchedule.put(new JSONObject().put("key", "dhuhr").put("label", "الظهر").put("timeText", "١١:٤٢ ص").put("timeMs", now + 45 * 60_000L));
        todaySchedule.put(new JSONObject().put("key", "asr").put("label", "العصر").put("timeText", "٢:٣٦ م").put("timeMs", now + 3 * 3_600_000L));
        todaySchedule.put(new JSONObject().put("key", "maghrib").put("label", "المغرب").put("timeText", "٤:٥٧ م").put("timeMs", now + 5 * 3_600_000L));
        todaySchedule.put(new JSONObject().put("key", "isha").put("label", "العشاء").put("timeText", "٦:١٨ م").put("timeMs", now + 7 * 3_600_000L));

        JSONObject payload = new JSONObject();
        payload.put("label", "الظهر");
        payload.put("timeText", "١١:٤٢ ص");
        payload.put("timeMs", now + 45 * 60_000L);
        payload.put("location", "القاهرة — مصر");
        payload.put("dayName", "السبت");
        payload.put("hijriDay", "١١");
        payload.put("hijriMonth", "جمادى الآخرة");
        payload.put("hijriDate", "١١ جمادى الآخرة");
        payload.put("gregDay", "٢١");
        payload.put("gregMonth", "نوفمبر");
        payload.put("gregorianDate", "السبت، ٢١ نوفمبر");
        payload.put("lastThirdText", "١٢:٥٥ ص – ٤:٥٥ ص");
        payload.put("todaySchedule", todaySchedule);
        payload.put("upcoming", upcoming);

        String sanitized = NotificationHelper.sanitizeNextPrayerJson(payload.toString());
        assertFalse("Sanitized 30-day prayer JSON should not be empty", sanitized.isEmpty());
        JSONObject parsed = new JSONObject(sanitized);
        assertEquals("Should retain all 206 upcoming entries", 206, parsed.getJSONArray("upcoming").length());
        assertEquals("Should retain all 6 todaySchedule rows", 6, parsed.getJSONArray("todaySchedule").length());

        NotificationHelper.prefs(ctx).edit().putString(NotificationHelper.KEY_NEXT_PRAYER_JSON, sanitized).commit();

        // 1. Adhan resolver MUST skip Sunrise and Last Third and pick Dhuhr!
        JSONObject nextAdhan = NotificationHelper.resolveNextPrayer(ctx, true);
        assertNotNull(nextAdhan);
        assertEquals("Adhan must skip Sunrise & Last Third and pick Dhuhr", "الظهر", nextAdhan.getString("label"));

        // 2. Pre-Prayer alert resolver with prePrayerEnabled=true, sunrise=false, lastThird=false -> picks Dhuhr - 15m
        JSONObject statePre = new JSONObject()
                .put("adhanEnabled", true)
                .put("prePrayerEnabled", true)
                .put("prePrayerMinutes", 15)
                .put("sunriseAlertEnabled", false)
                .put("lastThirdAlertEnabled", false);
        NotificationHelper.prefs(ctx).edit().putString(NotificationHelper.KEY_STATE_JSON, statePre.toString()).commit();
        JSONObject alert1 = NotificationHelper.resolveNextPrePrayerAlert(ctx);
        assertNotNull(alert1);
        assertEquals("pre_prayer", alert1.getString("kind"));
        assertEquals("الظهر", alert1.getString("label"));
        assertEquals(15, alert1.getInt("minutesBefore"));

        // 3. With sunriseAlertEnabled=true (Sunrise is +10m < Dhuhr-15m at +30m) -> picks Sunrise!
        statePre.put("sunriseAlertEnabled", true);
        NotificationHelper.prefs(ctx).edit().putString(NotificationHelper.KEY_STATE_JSON, statePre.toString()).commit();
        JSONObject alert2 = NotificationHelper.resolveNextPrePrayerAlert(ctx);
        assertNotNull(alert2);
        assertEquals("sunrise", alert2.getString("kind"));
        assertEquals("الشروق", alert2.getString("label"));

        // 4. With only lastThirdAlertEnabled=true -> picks Last Third!
        statePre.put("prePrayerEnabled", false).put("sunriseAlertEnabled", false).put("lastThirdAlertEnabled", true);
        NotificationHelper.prefs(ctx).edit().putString(NotificationHelper.KEY_STATE_JSON, statePre.toString()).commit();
        JSONObject alert3 = NotificationHelper.resolveNextPrePrayerAlert(ctx);
        assertNotNull(alert3);
        assertEquals("last_third", alert3.getString("kind"));
        assertEquals("الثلث الأخير", alert3.getString("label"));

        // 5. Schedule both Adhan & Pre-Prayer alarms cleanly on real device AlarmManager
        statePre.put("prePrayerEnabled", true);
        NotificationHelper.prefs(ctx).edit().putString(NotificationHelper.KEY_STATE_JSON, statePre.toString()).commit();
        NotificationScheduler.scheduleNextAdhanAlarm(ctx);
        NotificationScheduler.scheduleNextPrePrayerAlarm(ctx);
    }

    @Test
    public void testPrePrayerNotificationsPostCleanly() throws Exception {
        NotificationHelper.postPrePrayerNotification(ctx, "الظهر", "١١:٤٢ ص", 15, "pre_prayer");
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        assertNotNull(nm);
        if (NotificationHelper.hasNotificationPermission(ctx)) {
            boolean found = false;
            for (int attempt = 0; attempt < 25 && !found; attempt++) {
                Thread.sleep(60L);
                for (StatusBarNotification sbn : nm.getActiveNotifications()) {
                    if (sbn.getId() == NotificationHelper.ID_PRE_PRAYER) {
                        CharSequence title = sbn.getNotification().extras.getCharSequence("android.title");
                        assertNotNull(title);
                        assertTrue("Title must say اقتربت صلاة الظهر, got: " + title, title.toString().contains("اقتربت صلاة الظهر"));
                        assertEquals(NotificationHelper.CHANNEL_PRE_PRAYER, sbn.getNotification().getChannelId());
                        found = true;
                        break;
                    }
                }
            }
            assertTrue("Expected active pre-prayer notification ID 1006", found);
        }
        // Also verify sunrise & last_third notification variants don't crash
        NotificationHelper.postPrePrayerNotification(ctx, "الشروق", "٦:٢٥ ص", 0, "sunrise");
        NotificationHelper.postPrePrayerNotification(ctx, "الثلث الأخير", "١٢:٥٥ ص", 0, "last_third");
    }

    @Test
    public void testAllSevenGlassWidgetsAndCustomConfig() throws Exception {
        String[] types = {
                WidgetConfig.TYPE_CALENDAR,
                WidgetConfig.TYPE_PROGRESS,
                WidgetConfig.TYPE_TABLE,
                WidgetConfig.TYPE_OCCASIONS,
                WidgetConfig.TYPE_CLOCK,
                WidgetConfig.TYPE_COUNTDOWN,
                WidgetConfig.TYPE_DHIKR
        };
        String[] thicknesses = {"thin", "light", "medium", "thick"};
        for (int i = 0; i < types.length; i++) {
            String t = types[i];
            JSONObject cfg = new JSONObject()
                    .put("bgEnabled", true)
                    .put("bgTone", i % 2 == 0 ? "dark" : "royal")
                    .put("glass", true)
                    .put("thickness", thicknesses[i % thicknesses.length])
                    .put("glassShine", true)
                    .put("textHex", "#FFFFFF")
                    .put("accentHex", "#FFD426")
                    .put("contentMode", "hijri")
                    .put("fontStyle", "app")
                    .put("tapAction", "prayer");
            String key = "widget_cfg_v2_" + t;
            String original = NotificationHelper.prefs(ctx).getString(key, null);
            WidgetConfig loaded;
            try {
                WidgetConfig.save(ctx, t, cfg.toString());
                loaded = WidgetConfig.load(ctx, t);
            } finally {
                NotificationHelper.prefs(ctx).edit().putString(key, original).commit();
            }
            assertEquals("#FFFFFF", loaded.textHex);
            assertEquals("#FFD426", loaded.accentHex);
            assertNotNull("Glass bitmap should render for " + t,
                    WidgetGlassRenderer.renderCardBackground(ctx, 260, 140, 22f, loaded));
        }
        assertNotNull(WidgetGlassRenderer.renderRtlProgressBar(ctx, 240, 8, 0.55f, 0xFFFFFFFF));
        WidgetGlassRenderer.Occasions occ = WidgetGlassRenderer.computeIslamicOccasions();
        assertTrue("Ramadan days >= 0", occ.daysToRamadan >= 0);
        assertTrue("Natural Arabic countdown", WidgetGlassRenderer.formatNaturalRemaining(151 * 60_000L).contains("ساعتين"));
        NotificationHelper.updateAllAppWidgets(ctx);
        PrayerCountdownWidgetProvider.updateAllWidgets(ctx);
        PrayerTableWidgetProvider.updateAllWidgets(ctx);
        DatePrayerWidgetProvider.updateAllWidgets(ctx);
        PrayerProgressWidgetProvider.updateAllWidgets(ctx);
        OccasionsWidgetProvider.updateAllWidgets(ctx);
        ClockPrayerWidgetProvider.updateAllWidgets(ctx);
        DhikrWidgetProvider.updateAllWidgets(ctx);
    }

    @Test
    public void testAdhanServiceLifecycleAndCallCheck() throws Exception {
        prepareAudio();

        // Start the foreground service briefly, then verify the explicit stop action.
        Intent play = new Intent(ctx, AdhanPlaybackService.class);
        play.setAction(AdhanPlaybackService.ACTION_PLAY_ADHAN);
        play.putExtra(NotificationScheduler.EXTRA_PRAYER_LABEL, "العصر");
        play.putExtra(NotificationScheduler.EXTRA_PRAYER_TIME_TEXT, "٢:٣٦ م");
        ContextCompat.startForegroundService(ctx, play);

        Thread.sleep(1000L);
        assertTrue(adhanRunning());

        Intent stop = new Intent(ctx, AdhanPlaybackService.class);
        stop.setAction(AdhanPlaybackService.ACTION_STOP_ADHAN);
        ctx.startService(stop);

        Thread.sleep(600L);
        assertFalse(adhanRunning());
    }

    @Test
    public void testVolumeZeroStopsOnlyThisPrayer() throws Exception {
        AudioManager am = prepareAudio();
        Intent play = new Intent(ctx, AdhanPlaybackService.class)
                .setAction(AdhanPlaybackService.ACTION_PLAY_ADHAN);
        NotificationHelper.prefs(ctx).edit().putString(NotificationHelper.KEY_STATE_JSON,
                new JSONObject().put("adhanSilentMode", "respect").toString()).commit();
        // The read-only, host-muted emulator can safely exercise the automatic zero-at-start boost.
        boolean emulator = android.os.Build.MODEL.startsWith("sdk_gphone");
        boolean keyTest = "true".equals(InstrumentationRegistry.getArguments().getString("systemVolumeKey"));
        boolean interactive = ctx.getSystemService(android.os.PowerManager.class).isInteractive();
        if (emulator) am.setStreamVolume(AudioManager.STREAM_MUSIC, 0, 0);
        for (String prayer : new String[]{"الظهر", "العصر", "المغرب", "العشاء", "الفجر"}) {
            play.putExtra(NotificationScheduler.EXTRA_PRAYER_LABEL, prayer);
            ContextCompat.startForegroundService(ctx, play);
            for (int i = 0; i < 60 && !am.isMusicActive(); i++) Thread.sleep(50L);
            assertTrue("Audio did not start for " + prayer, am.isMusicActive());
            assertTrue(adhanRunning());
            assertEquals(AudioManager.STREAM_MUSIC, AdhanPlaybackService.getActiveVolumeStream());
            assertTrue(am.getStreamVolume(AudioManager.STREAM_MUSIC) > 0);
            am.setStreamVolume(AudioManager.STREAM_MUSIC, 1, 0);
            Thread.sleep(250L);
            assertTrue("Low volume should keep playing", adhanRunning());
            if (keyTest || (emulator && interactive)) {
                // An explicit key-event test is separate from the stream transition assertion.
                try (android.os.ParcelFileDescriptor key = InstrumentationRegistry.getInstrumentation()
                        .getUiAutomation().executeShellCommand("input keyevent KEYCODE_VOLUME_DOWN")) {
                    for (int i = 0; i < 25 && am.getStreamVolume(AudioManager.STREAM_MUSIC) != 0; i++) Thread.sleep(40L);
                }
            } else {
                am.adjustStreamVolume(AudioManager.STREAM_MUSIC, AudioManager.ADJUST_LOWER, 0);
            }
            assertEquals(0, am.getStreamVolume(AudioManager.STREAM_MUSIC));
            for (int i = 0; i < 24 && adhanRunning(); i++) Thread.sleep(50L);
            assertFalse("Service should finish at zero for " + prayer, adhanRunning());
            assertEquals(0, am.getStreamVolume(AudioManager.STREAM_MUSIC));
            am.setStreamVolume(AudioManager.STREAM_MUSIC, 2, 0);
            Thread.sleep(250L);
            assertFalse("Raising volume should not resume " + prayer, adhanRunning());
            assertFalse(am.isMusicActive());
            if (keyTest) break;
        }
    }

    @Test
    public void testFajrSilentPolicyEarlyAlarmDedupAndBillingIds() throws Exception {
        // Legacy settings cannot opt a prayer out of the new uniform ringer behaviour.
        for (String mode : new String[]{"respect", "fajr", "all"}) {
            JSONObject clean = NotificationHelper.sanitizeStateJson(ctx,
                    new JSONObject().put("adhanSilentMode", mode).toString());
            assertFalse(clean.has("adhanSilentMode"));
            assertTrue(clean.getBoolean("adhanEnabled"));
        }

        // 2. Early-fire race condition regression test: Isha fires 50ms early -> next Adhan MUST resolve to Fajr, never Isha again
        long now = System.currentTimeMillis();
        long ishaMs = now + 50L;
        long fajrMs = now + 8 * 3_600_000L;
        JSONArray upcoming = new JSONArray();
        upcoming.put(new JSONObject().put("label", "العشاء").put("timeText", "٧:٤٠ م").put("timeMs", ishaMs));
        upcoming.put(new JSONObject().put("label", "الفجر").put("timeText", "٤:٣٠ ص").put("timeMs", fajrMs));
        JSONObject payload = new JSONObject()
                .put("label", "العشاء")
                .put("timeText", "٧:٤٠ م")
                .put("timeMs", ishaMs)
                .put("upcoming", upcoming);
        String sanitized = NotificationHelper.sanitizeNextPrayerJson(payload.toString());
        NotificationHelper.prefs(ctx).edit()
                .putString(NotificationHelper.KEY_NEXT_PRAYER_JSON, sanitized)
                .putLong(NotificationHelper.KEY_LAST_ADHAN_MS, ishaMs)
                .commit();

        JSONObject nextAfterIsha = NotificationHelper.resolveNextPrayer(ctx, true, ishaMs + 60_000L);
        assertNotNull("Next Adhan after early-firing Isha must not be null", nextAfterIsha);
        assertEquals("Next Adhan after Isha must be Fajr", "الفجر", nextAfterIsha.getString("label"));

        // Clean up KEY_LAST_ADHAN_MS so other tests aren't affected
        NotificationHelper.prefs(ctx).edit().remove(NotificationHelper.KEY_LAST_ADHAN_MS).commit();

        // 3. Google Play Billing product IDs allowlist
        assertEquals(6, com.ma3arasool.app.billing.PlaySupportBillingManager.SUPPORT_PRODUCT_IDS.size());
        assertTrue(com.ma3arasool.app.billing.PlaySupportBillingManager.SUPPORT_PRODUCT_IDS.contains("support_tier_250"));
    }
}
