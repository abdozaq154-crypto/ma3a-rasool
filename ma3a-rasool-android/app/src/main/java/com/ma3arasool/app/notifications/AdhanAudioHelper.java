package com.ma3arasool.app.notifications;

import android.content.Context;
import android.content.res.AssetFileDescriptor;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.os.Build;

import java.util.Collections;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * Shared native Adhan audio configuration: clean cue offsets, end limits,
 * anti-shimmer low-pass cutoffs, balanced gain headroom, and anti-spatial AudioAttributes.
 */
public final class AdhanAudioHelper {
    private static final Map<String, Integer> LEAD_OFFSET_MS;
    private static final Map<String, Integer> END_LIMIT_MS;
    private static final Map<String, Float> MAKEUP_GAIN;
    private static final Map<String, Float> LOWPASS_HZ;

    static {
        Map<String, Integer> offsets = new HashMap<>();
        offsets.put("www/assets/adhans/mishary-afasy.mp3", 5300);
        offsets.put("www/assets/adhans/mishary-kurd.mp3", 1860);
        offsets.put("www/assets/adhans/al-albani.mp3", 2000);
        offsets.put("www/assets/adhans/taha-junaid.mp3", 1620);
        offsets.put("www/assets/adhans/abdulbasit.mp3", 1420);
        offsets.put("www/assets/beautiful-adhan.ogg", 680);
        offsets.put("www/assets/adhans/yusuf-islam.mp3", 520);
        offsets.put("www/assets/adhans/makkah-fajr.mp3", 430);
        offsets.put("www/assets/adhans/sheikh-zayed.mp3", 280);
        offsets.put("www/assets/adhans/egypt-cairo.mp3", 180);
        offsets.put("www/assets/adhans/al-aqsa.mp3", 100);
        LEAD_OFFSET_MS = Collections.unmodifiableMap(offsets);

        // Sheikh Zayed file has an extra Ramadan Iftar announcement and partial Qur'an clip after 2:21.
        Map<String, Integer> ends = new HashMap<>();
        ends.put("www/assets/adhans/sheikh-zayed.mp3", 141000);
        END_LIMIT_MS = Collections.unmodifiableMap(ends);

        Map<String, Float> gains = new HashMap<>();
        gains.put("www/assets/adhans/mishary-kurd.mp3", 0.78f);
        gains.put("www/assets/adhans/mishary-afasy.mp3", 0.82f);
        gains.put("www/assets/adhans/makkah-fajr.mp3", 0.82f);
        gains.put("www/assets/adhans/al-aqsa.mp3", 0.84f);
        gains.put("www/assets/adhans/bosnia.mp3", 0.84f);
        gains.put("www/assets/adhans/yusuf-islam.mp3", 0.82f);
        gains.put("www/assets/adhans/hussain-rajab.mp3", 0.82f);
        gains.put("www/assets/adhans/abu-hazim-fajr.mp3", 0.86f);
        gains.put("www/assets/adhans/madinah-nabawi.mp3", 0.86f);
        gains.put("www/assets/adhans/sheikh-zayed.mp3", 1.38f);
        gains.put("www/assets/adhans/abdulbasit.mp3", 1.28f);
        gains.put("www/assets/adhans/al-albani.mp3", 1.24f);
        gains.put("www/assets/adhans/syria-sham.mp3", 1.16f);
        gains.put("www/assets/adhans/yemen-fajr.mp3", 1.14f);
        gains.put("www/assets/adhans/turkey.mp3", 1.12f);
        gains.put("www/assets/adhans/taha-junaid.mp3", 1.08f);
        gains.put("www/assets/adhans/egypt-cairo.mp3", 1.06f);
        MAKEUP_GAIN = Collections.unmodifiableMap(gains);

        // Trim ultrasonic hiss & low-bitrate MP3 metallic warble while preserving full vocal warmth.
        Map<String, Float> lpfs = new HashMap<>();
        lpfs.put("www/assets/adhans/abdulbasit.mp3", 4400f);
        lpfs.put("www/assets/adhans/al-albani.mp3", 4600f);
        lpfs.put("www/assets/adhans/turkey.mp3", 4800f);
        lpfs.put("www/assets/adhans/bosnia.mp3", 4800f);
        lpfs.put("www/assets/adhans/hussain-rajab.mp3", 4800f);
        lpfs.put("www/assets/adhans/yemen-fajr.mp3", 4800f);
        lpfs.put("www/assets/adhans/abu-hazim-fajr.mp3", 5000f);
        lpfs.put("www/assets/adhans/syria-sham.mp3", 5200f);
        lpfs.put("www/assets/adhans/al-aqsa.mp3", 5600f);
        lpfs.put("www/assets/adhans/madinah-classic.mp3", 5600f);
        lpfs.put("www/assets/adhans/egypt-cairo.mp3", 5600f);
        lpfs.put("www/assets/adhans/makkah-fajr.mp3", 6200f);
        LOWPASS_HZ = Collections.unmodifiableMap(lpfs);
    }

    private AdhanAudioHelper() {}

    public static String normalizeAssetPath(String rawPath) {
        if (rawPath == null) return NotificationHelper.DEFAULT_ADHAN_ASSET;
        String iqama = NotificationHelper.sanitizeIqamaAssetPath(rawPath);
        if (!iqama.isEmpty()) return iqama;
        String clean = NotificationHelper.sanitizeAdhanAssetPath(rawPath).trim();
        return clean.isEmpty() ? NotificationHelper.DEFAULT_ADHAN_ASSET : clean;
    }

    public static int getStartOffsetMs(String assetPath) {
        String key = normalizeAssetPath(assetPath).toLowerCase(Locale.ROOT);
        Integer offset = LEAD_OFFSET_MS.get(key);
        return offset != null ? offset : 0;
    }

    public static int getEndLimitMs(String assetPath) {
        String key = normalizeAssetPath(assetPath).toLowerCase(Locale.ROOT);
        Integer limit = END_LIMIT_MS.get(key);
        return limit != null ? limit : 0;
    }

    public static float getMakeupGain(String assetPath) {
        String key = normalizeAssetPath(assetPath).toLowerCase(Locale.ROOT);
        Float gain = MAKEUP_GAIN.get(key);
        return gain != null ? gain : 0.92f;
    }

    public static float getLowpassHz(String assetPath) {
        String key = normalizeAssetPath(assetPath).toLowerCase(Locale.ROOT);
        Float hz = LOWPASS_HZ.get(key);
        return hz != null ? hz : 7200f;
    }

    /** Fallback linear volume for MediaPlayer path. */
    public static float getHeadroomVolume(String assetPath) {
        return Math.min(0.95f, Math.max(0.75f, getMakeupGain(assetPath)));
    }

    /**
     * Builds voice-focused AudioAttributes that opt out of Spatial Audio & haptic coupling
     * so phone speakers render solo vocal Adhan cleanly without Dolby Surround shimmer.
     */
    public static AudioAttributes buildCleanVoiceAttributes(int audioUsage) {
        AudioAttributes.Builder b = new AudioAttributes.Builder()
                .setUsage(audioUsage)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            b.setHapticChannelsMuted(true);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            b.setSpatializationBehavior(AudioAttributes.SPATIALIZATION_BEHAVIOR_NEVER);
        }
        return b.build();
    }

    public static AssetFileDescriptor openAssetFdWithFallback(Context context, String assetPath) {
        String normalized = normalizeAssetPath(assetPath);
        try {
            return context.getAssets().openFd(normalized);
        } catch (Exception primary) {
            if (normalized.startsWith("www/assets/iqama/")) return null;
            try {
                return context.getAssets().openFd(NotificationHelper.DEFAULT_ADHAN_ASSET);
            } catch (Exception fallback) {
                return null;
            }
        }
    }

    public static void seekExact(MediaPlayer mp, long targetMs) {
        if (mp == null) return;
        long safeMs = Math.max(0L, targetMs);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            mp.seekTo(safeMs, MediaPlayer.SEEK_CLOSEST);
        } else {
            mp.seekTo((int) Math.min(Integer.MAX_VALUE, safeMs));
        }
    }
}
