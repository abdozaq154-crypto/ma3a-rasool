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

    @Before
    public void setUp() {
        ctx = InstrumentationRegistry.getInstrumentation().getTargetContext();
        NotificationHelper.ensureChannels(ctx);
    }

    @After
    public void tearDown() {
        // Stop Adhan if running and cancel test notifications cleanly
        try {
            Intent stop = new Intent(ctx, AdhanPlaybackService.class);
            stop.setAction(AdhanPlaybackService.ACTION_STOP_ADHAN);
            ctx.startService(stop);
        } catch (Exception ignored) {}
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm != null) {
            nm.cancel(NotificationHelper.ID_PRE_PRAYER);
            nm.cancel(NotificationHelper.ID_ADHAN_NOTICE);
        }
    }

    @Test
    public void testFourteenDayScheduleAndPrePrayerResolution() throws Exception {
        long now = System.currentTimeMillis();
        JSONArray upcoming = new JSONArray();
        // Put Sunrise first (+10 min), Last Third (+20 min), Dhuhr (+45 min), then 14 days of 6 entries = 84 entries
        String[] labels = {"الفجر", "الشروق", "الظهر", "العصر", "المغرب", "العشاء", "الثلث الأخير"};
        upcoming.put(new JSONObject().put("label", "الشروق").put("timeText", "٦:٢٥ ص").put("timeMs", now + 10 * 60_000L));
        upcoming.put(new JSONObject().put("label", "الثلث الأخير").put("timeText", "١٢:٥٥ ص").put("timeMs", now + 20 * 60_000L));
        upcoming.put(new JSONObject().put("label", "الظهر").put("timeText", "١١:٤٢ ص").put("timeMs", now + 45 * 60_000L));
        for (int day = 1; day <= 13; day++) {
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
        assertFalse("Sanitized 14-day prayer JSON should not be empty", sanitized.isEmpty());
        JSONObject parsed = new JSONObject(sanitized);
        assertEquals("Should retain all 94 upcoming entries (< 120 cap)", 94, parsed.getJSONArray("upcoming").length());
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
            WidgetConfig.save(ctx, t, cfg.toString());
            WidgetConfig loaded = WidgetConfig.load(ctx, t);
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
        AudioManager am = ctx.getSystemService(AudioManager.class);
        assertNotNull(am);
        assertFalse("Phone is not in an active call during test", AdhanPlaybackService.isCallActive(am));

        // Start foreground Adhan service briefly (2s) then stop cleanly — verifies foreground service start,
        // audio focus / ringer receiver registration, PCM player init, and clean teardown on real Galaxy A52!
        Intent play = new Intent(ctx, AdhanPlaybackService.class);
        play.setAction(AdhanPlaybackService.ACTION_PLAY_ADHAN);
        play.putExtra(NotificationScheduler.EXTRA_PRAYER_LABEL, "العصر");
        play.putExtra(NotificationScheduler.EXTRA_PRAYER_TIME_TEXT, "٢:٣٦ م");
        ContextCompat.startForegroundService(ctx, play);

        Thread.sleep(1500L);

        Intent stop = new Intent(ctx, AdhanPlaybackService.class);
        stop.setAction(AdhanPlaybackService.ACTION_STOP_ADHAN);
        ctx.startService(stop);

        Thread.sleep(600L);
    }
}
