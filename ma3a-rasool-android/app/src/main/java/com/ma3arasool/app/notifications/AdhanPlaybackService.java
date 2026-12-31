package com.ma3arasool.app.notifications;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.content.res.AssetFileDescriptor;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.MediaPlayer;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;

import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;

import com.ma3arasool.app.R;

import org.json.JSONObject;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

/**
 * Foreground service playing the selected Adhan audio from bundled assets with clean PCM DSP.
 * - Immediately stops (or never plays audio) during any active cellular/VoIP phone call.
 * - All prayers use media playback independently of the ringer. Keep Fajr's alarm route for sleep mode.
 * - Only a drop to zero during this session ends playback. The next prayer is scheduled independently.
 * - Safeguards against muted (0) stream volume at start without ever fighting manual hardware volume changes.
 */
public class AdhanPlaybackService extends Service {
    // Same process as HomePreview. Keep the banner off for the service lifetime.
    private static volatile boolean activeForPreview;
    public static boolean isActiveForPreview() { return activeForPreview; }
    @Override public void onCreate() {
        super.onCreate();
        activeForPreview = true;
    }
    public static final String ACTION_PLAY_ADHAN = "com.ma3arasool.app.action.PLAY_ADHAN";
    public static final String ACTION_PLAY_IQAMA = "com.ma3arasool.app.action.PLAY_IQAMA";
    public static final String ACTION_STOP_ADHAN = "com.ma3arasool.app.action.STOP_ADHAN";
    public static final String EXTRA_AUDIO_ASSET_PATH = "audio_asset_path";

    private static final long MAX_PLAYBACK_MS = 6 * 60 * 1000L;
    private static final long WATCHDOG_INTERVAL_MS = 100L;

    private static final Object HANDOFF_LOCK_SYNC = new Object();
    private static PowerManager.WakeLock handoffWakeLock;
    private static volatile int activeVolumeStream = AudioManager.STREAM_MUSIC;

    private AdhanPcmPlayer pcmPlayer;
    private MediaPlayer mediaPlayer;
    private MediaSession mediaSession;
    private PowerManager.WakeLock wakeLock;
    private AudioManager audioManager;
    private AudioFocusRequest audioFocusRequest;
    private int audioFocusUsage = -1;
    private boolean hasAudioFocus = false;
    private Object modeChangedListener; // AudioManager.OnModeChangedListener on API 31+

    private boolean hadPositiveVolume;
    private volatile int currentAudioUsage = AudioAttributes.USAGE_MEDIA;
    private volatile int currentAudioStream = AudioManager.STREAM_MUSIC;
    private volatile String currentLabel = "الصلاة";
    private volatile String currentAdhanTitle = "";
    private volatile boolean currentIsIqama = false;

    private int savedVolumeStream = -1;
    private int savedOriginalVolume = -1;
    private int autoBoostedVolume = -1;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final ExecutorService playbackExecutor = Executors.newSingleThreadExecutor();
    private final AtomicInteger playGeneration = new AtomicInteger(0);
    private final Runnable timeoutStopRunnable = this::stopAdhanAndFinish;

    public static int getActiveVolumeStream() {
        return activeVolumeStream;
    }

    public static void acquireHandoffWakeLock(Context context) {
        if (context == null) return;
        synchronized (HANDOFF_LOCK_SYNC) {
            try {
                if (handoffWakeLock == null) {
                    PowerManager pm = context.getApplicationContext().getSystemService(PowerManager.class);
                    if (pm != null) {
                        handoffWakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "ma3arasool:AdhanHandoff");
                        handoffWakeLock.setReferenceCounted(false);
                    }
                }
                if (handoffWakeLock != null) {
                    handoffWakeLock.acquire(25_000L);
                }
            } catch (Exception ignored) {}
        }
    }

    public static void releaseHandoffWakeLock() {
        synchronized (HANDOFF_LOCK_SYNC) {
            try {
                if (handoffWakeLock != null && handoffWakeLock.isHeld()) {
                    handoffWakeLock.release();
                }
            } catch (Exception ignored) {}
        }
    }

    private final AudioManager.OnAudioFocusChangeListener focusChangeListener = focusChange -> {
        if (focusChange == AudioManager.AUDIOFOCUS_LOSS) {
            handler.post(this::stopAdhanAndFinish);
        } else if (focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT && isCallActive(audioManager)) {
            // Only stop on transient focus loss when an actual phone/VoIP call is active,
            // so brief system/notification chimes at Fajr don't kill the Adhan.
            handler.post(this::stopAdhanAndFinish);
        }
    };

    // No key interception or private broadcasts. Read only the stream this session is using,
    // while the foreground service is playing (including PCM -> MediaPlayer transitions).
    private int streamVolume() {
        try {
            return audioManager == null ? -1 : audioManager.getStreamVolume(currentAudioStream);
        } catch (RuntimeException unavailable) {
            return -1;
        }
    }

    private final Runnable stateWatchdogRunnable = new Runnable() {
        @Override
        public void run() {
            int volume = streamVolume();
            if ((hadPositiveVolume && volume == 0) || isCallActive(audioManager)) {
                stopAdhanAndFinish();
                return;
            }
            if (volume > 0) hadPositiveVolume = true;
            handler.postDelayed(this, WATCHDOG_INTERVAL_MS);
        }
    };

    public static boolean isCallActive(AudioManager am) {
        if (am == null) return false;
        try {
            int mode = am.getMode();
            if (mode == AudioManager.MODE_IN_CALL
                    || mode == AudioManager.MODE_IN_COMMUNICATION
                    || mode == AudioManager.MODE_RINGTONE) {
                return true;
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && mode == AudioManager.MODE_CALL_SCREENING) {
                return true;
            }
        } catch (Exception ignored) {}
        return false;
    }

    private boolean isDndBlockingMedia() {
        try {
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm == null) return false;
            int filter = nm.getCurrentInterruptionFilter();
            return filter == NotificationManager.INTERRUPTION_FILTER_PRIORITY
                    || filter == NotificationManager.INTERRUPTION_FILTER_ALARMS;
        } catch (Exception ignored) {
            return false;
        }
    }

    private void resolveAudioRouting(String label) {
        if ("الفجر".equals(label) && isDndBlockingMedia()) {
            // Alarm playback still follows Android's DND policy.
            currentAudioUsage = AudioAttributes.USAGE_ALARM;
            currentAudioStream = AudioManager.STREAM_ALARM;
        } else {
            currentAudioUsage = AudioAttributes.USAGE_MEDIA;
            currentAudioStream = AudioManager.STREAM_MUSIC;
        }
        activeVolumeStream = currentAudioStream;
    }

    private void ensureAudibleFloorIfZero() {
        if (audioManager == null) return;
        try {
            int stream = currentAudioStream;
            int curVol = audioManager.getStreamVolume(stream);
            int maxVol = audioManager.getStreamMaxVolume(stream);
            if (maxVol <= 0 || curVol > 0) return;

            int targetVol;
            if (stream == AudioManager.STREAM_MUSIC) {
                int alarmMax = audioManager.getStreamMaxVolume(AudioManager.STREAM_ALARM);
                int alarmCur = audioManager.getStreamVolume(AudioManager.STREAM_ALARM);
                if (alarmMax > 0 && alarmCur > 0) {
                    float ratio = Math.max(0.35f, Math.min(0.75f, (float) alarmCur / (float) alarmMax));
                    targetVol = Math.max(1, Math.round(maxVol * ratio));
                } else {
                    targetVol = Math.max(1, Math.round(maxVol * 0.55f));
                }
            } else {
                targetVol = Math.max(1, Math.round(maxVol * 0.45f));
            }

            audioManager.setStreamVolume(stream, targetVol, 0);
            savedVolumeStream = stream;
            savedOriginalVolume = curVol;
            autoBoostedVolume = targetVol;
        } catch (Exception ignored) {
            // Some DND states restrict programmatic stream volume changes; never crash playback.
        }
    }

    private void restoreVolumeIfAutoBoosted() {
        int stream = savedVolumeStream;
        int orig = savedOriginalVolume;
        int boosted = autoBoostedVolume;
        savedVolumeStream = -1;
        savedOriginalVolume = -1;
        autoBoostedVolume = -1;
        if (stream < 0 || orig < 0 || audioManager == null) return;
        try {
            // Only restore if the user did NOT manually change volume with hardware keys during Adhan.
            if (audioManager.getStreamVolume(stream) == boosted) {
                audioManager.setStreamVolume(stream, orig, 0);
            }
        } catch (Exception ignored) {}
    }

    private void startMediaSession() {
        releaseMediaSession();
        try {
            MediaSession session = new MediaSession(this, "Ma3aRasoolAdhanSession");
            session.setPlaybackToLocal(AdhanAudioHelper.buildCleanVoiceAttributes(currentAudioUsage));
            session.setCallback(new MediaSession.Callback() {
                @Override
                public void onStop() {
                    handler.post(AdhanPlaybackService.this::stopAdhanAndFinish);
                }

                @Override
                public void onPause() {
                    handler.post(AdhanPlaybackService.this::stopAdhanAndFinish);
                }
            }, handler);

            String title = currentIsIqama ? ("إقامة صلاة " + currentLabel) : ("أذان " + currentLabel);
            String artist = currentIsIqama || currentAdhanTitle.isEmpty() ? "مع الرسول ﷺ" : currentAdhanTitle;
            session.setMetadata(new MediaMetadata.Builder()
                    .putString(MediaMetadata.METADATA_KEY_TITLE, title)
                    .putString(MediaMetadata.METADATA_KEY_ARTIST, artist)
                    .build());

            PlaybackState playingState = new PlaybackState.Builder()
                    .setActions(PlaybackState.ACTION_STOP | PlaybackState.ACTION_PAUSE)
                    .setState(PlaybackState.STATE_PLAYING, 0L, 1.0f)
                    .build();
            session.setPlaybackState(playingState);
            session.setActive(true);
            mediaSession = session;
        } catch (Exception ignored) {
            mediaSession = null;
        }
    }

    private void releaseMediaSession() {
        MediaSession session = mediaSession;
        mediaSession = null;
        if (session == null) return;
        try {
            session.setPlaybackState(new PlaybackState.Builder()
                    .setState(PlaybackState.STATE_STOPPED, 0L, 0f)
                    .build());
        } catch (Exception ignored) {}
        try {
            session.setActive(false);
        } catch (Exception ignored) {}
        try {
            session.release();
        } catch (Exception ignored) {}
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP_ADHAN.equals(intent.getAction())) {
            releaseHandoffWakeLock();
            stopAdhanAndFinish();
            return START_NOT_STICKY;
        }

        // Acquire service WakeLock immediately before releasing receiver handoff lock (zero overnight Doze gap).
        acquireWakeLock();
        releaseHandoffWakeLock();

        if (audioManager == null) {
            audioManager = getSystemService(AudioManager.class);
        }

        boolean isIqama = intent != null && ACTION_PLAY_IQAMA.equals(intent.getAction());
        String label = NotificationHelper.cleanDisplayText(
                intent != null ? intent.getStringExtra(NotificationScheduler.EXTRA_PRAYER_LABEL) : "", 32);
        String timeText = NotificationHelper.cleanDisplayText(
                intent != null ? intent.getStringExtra(NotificationScheduler.EXTRA_PRAYER_TIME_TEXT) : "", 32);
        if (label.isEmpty()) label = "الصلاة";

        JSONObject state = NotificationHelper.readState(this);
        String adhanTitle = isIqama ? "" : NotificationHelper.cleanDisplayText(state.optString("adhanTitle", ""), 80);
        String assetPath = isIqama
                ? NotificationHelper.sanitizeIqamaAssetPath(intent.getStringExtra(EXTRA_AUDIO_ASSET_PATH))
                : NotificationHelper.sanitizeAdhanAssetPath(
                        state.optString("adhanAssetPath", NotificationHelper.DEFAULT_ADHAN_ASSET));

        AdhanSelection selected = AdhanSelection.forAlarm(getPackageName(), isIqama, label, assetPath, adhanTitle);
        assetPath = selected.path;
        adhanTitle = selected.title;

        currentLabel = label;
        currentAdhanTitle = adhanTitle;
        currentIsIqama = isIqama;

        NotificationHelper.ensureChannels(this);

        // Must call startForeground quickly on Android 8+ after startForegroundService().
        int fgId = isIqama ? NotificationHelper.ID_IQAMA_PLAYING : NotificationHelper.ID_ADHAN_PLAYING;
        Notification playingNotif = buildAdhanNotification(label, timeText, adhanTitle, true, isIqama);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(fgId, playingNotif,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        } else {
            startForeground(fgId, playingNotif);
        }

        if (isIqama && assetPath.isEmpty()) {
            NotificationHelper.postIqamaNoticeNotification(this, label, timeText);
            stopAdhanAndFinish();
            return START_NOT_STICKY;
        }

        // If a phone or VoIP call is already active, do NOT play audio; post silent reminder and exit.
        if (isCallActive(audioManager)) {
            postSilentReminderNotice(label, timeText, adhanTitle, isIqama);
            stopAdhanAndFinish();
            return START_NOT_STICKY;
        }

        resolveAudioRouting(label);
        registerAudioMonitors();
        if (!requestAdhanAudioFocus() && isCallActive(audioManager)) {
            postSilentReminderNotice(label, timeText, adhanTitle, isIqama);
            stopAdhanAndFinish();
            return START_NOT_STICKY;
        }
        ensureAudibleFloorIfZero();
        hadPositiveVolume = streamVolume() > 0;
        startMediaSession();
        startPlayback(assetPath, currentAudioUsage);
        return START_NOT_STICKY;
    }

    private void postSilentReminderNotice(String label, String timeText, String adhanTitle, boolean isIqama) {
        if (NotificationHelper.hasNotificationPermission(this)) {
            try {
                Notification notice = buildAdhanNotification(label, timeText, adhanTitle, false, isIqama);
                int noticeId = isIqama ? NotificationHelper.ID_IQAMA_NOTICE : NotificationHelper.ID_ADHAN_NOTICE;
                NotificationHelper.postIfAllowed(this, noticeId, notice);
            } catch (Exception ignored) {}
        }
    }

    private void registerAudioMonitors() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && audioManager != null && modeChangedListener == null) {
            try {
                AudioManager.OnModeChangedListener listener = mode -> {
                    if (isCallActive(audioManager)) {
                        handler.post(this::stopAdhanAndFinish);
                    }
                };
                audioManager.addOnModeChangedListener(getMainExecutor(), listener);
                modeChangedListener = listener;
            } catch (Exception ignored) {}
        }
    }

    private void unregisterAudioMonitors() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && audioManager != null && modeChangedListener != null) {
            try {
                audioManager.removeOnModeChangedListener((AudioManager.OnModeChangedListener) modeChangedListener);
            } catch (Exception ignored) {}
            modeChangedListener = null;
        }
    }

    private boolean requestAdhanAudioFocus() {
        if (audioManager == null) return true;
        if (hasAudioFocus && audioFocusUsage == currentAudioUsage) return true;
        if (hasAudioFocus) {
            abandonAdhanAudioFocus();
        }
        try {
            int result;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                audioFocusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
                        .setAudioAttributes(AdhanAudioHelper.buildCleanVoiceAttributes(currentAudioUsage))
                        .setAcceptsDelayedFocusGain(false)
                        .setOnAudioFocusChangeListener(focusChangeListener, handler)
                        .build();
                result = audioManager.requestAudioFocus(audioFocusRequest);
            } else {
                result = audioManager.requestAudioFocus(
                        focusChangeListener,
                        currentAudioStream,
                        AudioManager.AUDIOFOCUS_GAIN_TRANSIENT
                );
            }
            hasAudioFocus = (result == AudioManager.AUDIOFOCUS_REQUEST_GRANTED);
            audioFocusUsage = hasAudioFocus ? currentAudioUsage : -1;
            return hasAudioFocus;
        } catch (Exception ignored) {
            return true;
        }
    }

    private void abandonAdhanAudioFocus() {
        if (audioManager == null || !hasAudioFocus) return;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                if (audioFocusRequest != null) {
                    audioManager.abandonAudioFocusRequest(audioFocusRequest);
                }
            } else {
                audioManager.abandonAudioFocus(focusChangeListener);
            }
        } catch (Exception ignored) {}
        hasAudioFocus = false;
        audioFocusUsage = -1;
    }

    private Notification buildAdhanNotification(String label, String timeText, String adhanTitle, boolean ongoing, boolean isIqama) {
        String title = isIqama
                ? "باقي ٥ دقائق على الإقامة"
                : ("حان الآن أذان " + label + (timeText.isEmpty() ? "" : " · " + timeText));
        String text = isIqama ? "أدرك صلاة الجماعة" : (adhanTitle.isEmpty() ? "حيّ على الصلاة" : adhanTitle);
        String channel = isIqama ? NotificationHelper.CHANNEL_IQAMA : NotificationHelper.CHANNEL_ADHAN;

        Intent stopIntent = new Intent(this, AdhanPlaybackService.class);
        stopIntent.setAction(ACTION_STOP_ADHAN);
        PendingIntent stopPi = PendingIntent.getService(
                this,
                isIqama ? 3002 : 3001,
                stopIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, channel)
                .setSmallIcon(R.drawable.ic_notification)
                .setColor(NotificationHelper.BRAND_COLOR)
                .setContentTitle(title)
                .setContentText(text)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setOnlyAlertOnce(true)
                .setContentIntent(NotificationHelper.launchIntent(this, "prayer", isIqama ? 110 : 105));

        if (ongoing) {
            builder.setOngoing(true)
                    .setDeleteIntent(stopPi)
                    .addAction(0, isIqama ? "إيقاف التنبيه" : "إيقاف الأذان", stopPi);
        } else {
            builder.setAutoCancel(true);
        }
        return builder.build();
    }

    private void stopIfCurrent(int gen) {
        handler.post(() -> {
            if (playGeneration.get() == gen) stopAdhanAndFinish();
        });
    }

    private void startPlayback(String assetPath, int audioUsage) {
        final int gen = playGeneration.incrementAndGet();
        final AtomicBoolean fallbackTriggered = new AtomicBoolean(false);
        releasePlayerInternal();
        handler.postDelayed(stateWatchdogRunnable, WATCHDOG_INTERVAL_MS);
        handler.postDelayed(timeoutStopRunnable, MAX_PLAYBACK_MS);

        playbackExecutor.execute(() -> {
            if (playGeneration.get() != gen) return;
            if (isCallActive(audioManager)) {
                stopIfCurrent(gen);
                return;
            }
            final AtomicReference<AdhanPcmPlayer> pcmRef = new AtomicReference<>();
            AdhanPcmPlayer candidate = new AdhanPcmPlayer(
                    this,
                    assetPath,
                    audioUsage,
                    false,
                    new AdhanPcmPlayer.Callback() {
                        @Override
                        public void onCompleted() {
                            handler.post(() -> {
                                synchronized (AdhanPlaybackService.this) {
                                    if (pcmPlayer != pcmRef.get()) return;
                                }
                                stopAdhanAndFinish();
                            });
                        }

                        @Override
                        public void onError(String reason) {
                            if (playGeneration.get() != gen) return;
                            handler.post(() -> {
                                if (playGeneration.get() != gen || playbackExecutor.isShutdown()) return;
                                playbackExecutor.execute(() -> {
                                    if (playGeneration.get() != gen) return;
                                    if (isCallActive(audioManager)) {
                                        stopIfCurrent(gen);
                                        return;
                                    }
                                    synchronized (AdhanPlaybackService.this) {
                                        if (pcmPlayer != pcmRef.get()) return;
                                        pcmPlayer.release();
                                        pcmPlayer = null;
                                    }
                                    if (fallbackTriggered.compareAndSet(false, true)) {
                                        startFallbackMediaPlayer(assetPath, gen, audioUsage);
                                    }
                                });
                            });
                        }
                    }
            );
            pcmRef.set(candidate);
            if (candidate.prepare()) {
                synchronized (this) {
                    if (playGeneration.get() != gen) {
                        candidate.release();
                        return;
                    }
                    pcmPlayer = candidate;
                    candidate.play();
                }
                return;
            }
            candidate.release();
            if (playGeneration.get() == gen && fallbackTriggered.compareAndSet(false, true)) {
                startFallbackMediaPlayer(assetPath, gen, audioUsage);
            }
        });
    }

    private void startFallbackMediaPlayer(String assetPath, int gen, int audioUsage) {
        MediaPlayer mp = null;
        try (AssetFileDescriptor afd = AdhanAudioHelper.openAssetFdWithFallback(this, assetPath)) {
            if (afd == null || playGeneration.get() != gen) {
                stopIfCurrent(gen);
                return;
            }
            mp = new MediaPlayer();
            mp.setAudioAttributes(AdhanAudioHelper.buildCleanVoiceAttributes(audioUsage));
            float vol = AdhanAudioHelper.getHeadroomVolume(assetPath);
            mp.setVolume(vol, vol);
            mp.setDataSource(afd.getFileDescriptor(), afd.getStartOffset(), afd.getLength());
            mp.setOnCompletionListener(player -> stopIfCurrent(gen));
            mp.setOnErrorListener((player, what, extra) -> {
                stopIfCurrent(gen);
                return true;
            });
            mp.prepare();
            int offsetMs = AdhanAudioHelper.getStartOffsetMs(assetPath);
            if (offsetMs > 0) {
                AdhanAudioHelper.seekExact(mp, offsetMs);
            }
            synchronized (this) {
                if (playGeneration.get() != gen) {
                    mp.release();
                    return;
                }
                mediaPlayer = mp;
                mp.start();
            }
            int endLimit = AdhanAudioHelper.getEndLimitMs(this, assetPath);
            long stopAfterMs = (endLimit > offsetMs)
                    ? Math.min(MAX_PLAYBACK_MS, endLimit - offsetMs)
                    : MAX_PLAYBACK_MS;
            schedulePlaybackTimeout(gen, stopAfterMs);
        } catch (Exception e) {
            if (mp != null) {
                try { mp.release(); } catch (Exception ignored) {}
            }
            stopIfCurrent(gen);
        }
    }

    private void schedulePlaybackTimeout(int gen, long delayMs) {
        handler.post(() -> {
            if (playGeneration.get() == gen) {
                handler.removeCallbacks(timeoutStopRunnable);
                handler.postDelayed(timeoutStopRunnable, Math.max(1000L, delayMs));
            }
        });
    }

    private void acquireWakeLock() {
        try {
            if (wakeLock == null) {
                PowerManager pm = getSystemService(PowerManager.class);
                if (pm != null) {
                    wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "ma3arasool:AdhanPlayback");
                    wakeLock.setReferenceCounted(false);
                }
            }
            if (wakeLock != null && !wakeLock.isHeld()) {
                wakeLock.acquire(MAX_PLAYBACK_MS);
            }
        } catch (Exception ignored) {}
    }

    private synchronized void releasePlayerInternal() {
        handler.removeCallbacks(timeoutStopRunnable);
        handler.removeCallbacks(stateWatchdogRunnable);
        if (pcmPlayer != null) {
            try {
                pcmPlayer.release();
            } catch (Exception ignored) {}
            pcmPlayer = null;
        }
        if (mediaPlayer != null) {
            try {
                if (mediaPlayer.isPlaying()) mediaPlayer.stop();
            } catch (Exception ignored) {}
            try {
                mediaPlayer.release();
            } catch (Exception ignored) {}
            mediaPlayer = null;
        }
    }

    private void releasePlayer() {
        playGeneration.incrementAndGet();
        releasePlayerInternal();
        if (wakeLock != null && wakeLock.isHeld()) {
            try {
                wakeLock.release();
            } catch (Exception ignored) {}
        }
        releaseMediaSession();
        unregisterAudioMonitors();
        abandonAdhanAudioFocus();
        restoreVolumeIfAutoBoosted();
        activeVolumeStream = AudioManager.STREAM_MUSIC;
        releaseHandoffWakeLock();
    }

    private void stopAdhanAndFinish() {
        releasePlayer();
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    @Override
    public void onDestroy() {
        releasePlayer();
        playbackExecutor.shutdownNow();
        activeForPreview = false;
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
