package com.ma3arasool.app.notifications;

import android.app.Notification;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.content.res.AssetFileDescriptor;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;

import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

import com.ma3arasool.app.R;

import org.json.JSONObject;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

/**
 * Foreground service playing the selected Adhan audio from bundled assets with clean PCM DSP.
 * - Immediately stops (or never plays audio) during any active cellular/VoIP phone call or audio-focus loss.
 * - Respects phone silent/vibrate mode while keeping playback alive muted, and immediately unmutes
 *   the moment the user exits silent/vibrate mode while Adhan is still running.
 */
public class AdhanPlaybackService extends Service {
    public static final String ACTION_PLAY_ADHAN = "com.ma3arasool.app.action.PLAY_ADHAN";
    public static final String ACTION_STOP_ADHAN = "com.ma3arasool.app.action.STOP_ADHAN";

    private static final long MAX_PLAYBACK_MS = 6 * 60 * 1000L;
    private static final long WATCHDOG_INTERVAL_MS = 450L;

    private AdhanPcmPlayer pcmPlayer;
    private MediaPlayer mediaPlayer;
    private PowerManager.WakeLock wakeLock;
    private AudioManager audioManager;
    private AudioFocusRequest audioFocusRequest;
    private boolean hasAudioFocus = false;
    private boolean ringerReceiverRegistered = false;
    private Object modeChangedListener; // AudioManager.OnModeChangedListener on API 31+

    private volatile boolean isCurrentlyMuted = false;
    private volatile String currentAssetPath = NotificationHelper.DEFAULT_ADHAN_ASSET;
    private volatile String currentLabel = "الصلاة";
    private volatile String currentTimeText = "";
    private volatile String currentAdhanTitle = "";

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final ExecutorService playbackExecutor = Executors.newSingleThreadExecutor();
    private final AtomicInteger playGeneration = new AtomicInteger(0);
    private final Runnable timeoutStopRunnable = this::stopAdhanAndFinish;

    private final AudioManager.OnAudioFocusChangeListener focusChangeListener = focusChange -> {
        if (focusChange == AudioManager.AUDIOFOCUS_LOSS
                || focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) {
            // Phone call, VoIP call, or another exclusive audio owner took focus -> stop Adhan immediately.
            handler.post(this::stopAdhanAndFinish);
        }
    };

    private final BroadcastReceiver ringerModeReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (intent != null && AudioManager.RINGER_MODE_CHANGED_ACTION.equals(intent.getAction())) {
                handler.post(AdhanPlaybackService.this::syncWithSystemAudioState);
            }
        }
    };

    private final Runnable stateWatchdogRunnable = new Runnable() {
        @Override
        public void run() {
            if (playGeneration.get() <= 0) return;
            syncWithSystemAudioState();
            if (isPlaybackAlive()) {
                handler.postDelayed(this, WATCHDOG_INTERVAL_MS);
            }
        }
    };

    private boolean isPlaybackAlive() {
        synchronized (this) {
            return pcmPlayer != null || mediaPlayer != null;
        }
    }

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

    private boolean isPhoneSilent() {
        if (audioManager == null) return false;
        try {
            return audioManager.getRingerMode() != AudioManager.RINGER_MODE_NORMAL;
        } catch (Exception ignored) {
            return false;
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP_ADHAN.equals(intent.getAction())) {
            stopAdhanAndFinish();
            return START_NOT_STICKY;
        }

        if (audioManager == null) {
            audioManager = getSystemService(AudioManager.class);
        }

        String label = NotificationHelper.cleanDisplayText(
                intent != null ? intent.getStringExtra(NotificationScheduler.EXTRA_PRAYER_LABEL) : "", 32);
        String timeText = NotificationHelper.cleanDisplayText(
                intent != null ? intent.getStringExtra(NotificationScheduler.EXTRA_PRAYER_TIME_TEXT) : "", 32);
        if (label.isEmpty()) label = "الصلاة";

        JSONObject state = NotificationHelper.readState(this);
        String adhanTitle = NotificationHelper.cleanDisplayText(state.optString("adhanTitle", ""), 80);
        String assetPath = NotificationHelper.sanitizeAdhanAssetPath(
                state.optString("adhanAssetPath", NotificationHelper.DEFAULT_ADHAN_ASSET));

        currentLabel = label;
        currentTimeText = timeText;
        currentAdhanTitle = adhanTitle;
        currentAssetPath = assetPath;

        NotificationHelper.ensureChannels(this);

        // Must call startForeground quickly on Android 8+ after startForegroundService().
        boolean silentNow = isPhoneSilent();
        Notification playingNotif = buildAdhanNotification(label, timeText, adhanTitle, true, silentNow);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NotificationHelper.ID_ADHAN_PLAYING, playingNotif,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        } else {
            startForeground(NotificationHelper.ID_ADHAN_PLAYING, playingNotif);
        }

        // If a phone or VoIP call is already active, do NOT play Adhan audio; post silent reminder and exit.
        if (isCallActive(audioManager)) {
            postSilentReminderNotice(label, timeText, adhanTitle);
            stopAdhanAndFinish();
            return START_NOT_STICKY;
        }

        isCurrentlyMuted = silentNow;
        registerAudioMonitors();

        if (!isCurrentlyMuted) {
            if (!requestAdhanAudioFocus()) {
                // Another call or higher-priority owner refused focus -> silent notice only.
                postSilentReminderNotice(label, timeText, adhanTitle);
                stopAdhanAndFinish();
                return START_NOT_STICKY;
            }
        }

        startPlayback(assetPath, isCurrentlyMuted);
        return START_NOT_STICKY;
    }

    private void postSilentReminderNotice(String label, String timeText, String adhanTitle) {
        if (NotificationHelper.hasNotificationPermission(this)) {
            try {
                Notification notice = buildAdhanNotification(label, timeText, adhanTitle, false, true);
                NotificationManagerCompat.from(this).notify(NotificationHelper.ID_ADHAN_NOTICE, notice);
            } catch (Exception ignored) {}
        }
    }

    private void registerAudioMonitors() {
        if (!ringerReceiverRegistered) {
            try {
                IntentFilter filter = new IntentFilter(AudioManager.RINGER_MODE_CHANGED_ACTION);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    registerReceiver(ringerModeReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
                } else {
                    registerReceiver(ringerModeReceiver, filter);
                }
                ringerReceiverRegistered = true;
            } catch (Exception ignored) {}
        }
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
        if (ringerReceiverRegistered) {
            try {
                unregisterReceiver(ringerModeReceiver);
            } catch (Exception ignored) {}
            ringerReceiverRegistered = false;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && audioManager != null && modeChangedListener != null) {
            try {
                audioManager.removeOnModeChangedListener((AudioManager.OnModeChangedListener) modeChangedListener);
            } catch (Exception ignored) {}
            modeChangedListener = null;
        }
    }

    private boolean requestAdhanAudioFocus() {
        if (audioManager == null) return true;
        if (hasAudioFocus) return true;
        try {
            int result;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                if (audioFocusRequest == null) {
                    audioFocusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE)
                            .setAudioAttributes(AdhanAudioHelper.buildCleanVoiceAttributes(AudioAttributes.USAGE_ALARM))
                            .setAcceptsDelayedFocusGain(false)
                            .setOnAudioFocusChangeListener(focusChangeListener, handler)
                            .build();
                }
                result = audioManager.requestAudioFocus(audioFocusRequest);
            } else {
                result = audioManager.requestAudioFocus(
                        focusChangeListener,
                        AudioManager.STREAM_ALARM,
                        AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE
                );
            }
            hasAudioFocus = (result == AudioManager.AUDIOFOCUS_REQUEST_GRANTED);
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
    }

    private void syncWithSystemAudioState() {
        if (isCallActive(audioManager)) {
            stopAdhanAndFinish();
            return;
        }
        boolean shouldBeMuted = isPhoneSilent();
        if (shouldBeMuted == isCurrentlyMuted) return;

        isCurrentlyMuted = shouldBeMuted;
        if (!shouldBeMuted) {
            if (!requestAdhanAudioFocus()) {
                stopAdhanAndFinish();
                return;
            }
        } else {
            abandonAdhanAudioFocus();
        }

        applyLiveMuteState(shouldBeMuted);
        updateForegroundNotification(shouldBeMuted);
    }

    private void applyLiveMuteState(boolean muted) {
        synchronized (this) {
            if (pcmPlayer != null) {
                pcmPlayer.setMuted(muted);
            }
            if (mediaPlayer != null) {
                try {
                    float vol = muted ? 0f : AdhanAudioHelper.getHeadroomVolume(currentAssetPath);
                    mediaPlayer.setVolume(vol, vol);
                } catch (Exception ignored) {}
            }
        }
    }

    private void updateForegroundNotification(boolean muted) {
        if (!NotificationHelper.hasNotificationPermission(this)) return;
        try {
            Notification updated = buildAdhanNotification(currentLabel, currentTimeText, currentAdhanTitle, true, muted);
            NotificationManagerCompat.from(this).notify(NotificationHelper.ID_ADHAN_PLAYING, updated);
        } catch (Exception ignored) {}
    }

    private Notification buildAdhanNotification(String label, String timeText, String adhanTitle, boolean ongoing, boolean silent) {
        String title = "حان الآن أذان " + label + (timeText.isEmpty() ? "" : " · " + timeText);
        String baseText = adhanTitle.isEmpty() ? "حيّ على الصلاة" : adhanTitle;
        String text = (ongoing && silent)
                ? "الهاتف صامت — ألغِ الصامت لسماع الأذان"
                : baseText;

        Intent stopIntent = new Intent(this, AdhanPlaybackService.class);
        stopIntent.setAction(ACTION_STOP_ADHAN);
        PendingIntent stopPi = PendingIntent.getService(
                this,
                3001,
                stopIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, NotificationHelper.CHANNEL_ADHAN)
                .setSmallIcon(R.drawable.ic_notification)
                .setColor(NotificationHelper.BRAND_COLOR)
                .setContentTitle(title)
                .setContentText(text)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setOnlyAlertOnce(true)
                .setContentIntent(NotificationHelper.launchIntent(this, "prayer", 105));

        if (ongoing) {
            builder.setOngoing(true)
                    .setDeleteIntent(stopPi)
                    .addAction(0, "إيقاف الأذان", stopPi);
        } else {
            builder.setAutoCancel(true);
        }
        return builder.build();
    }

    private void startPlayback(String assetPath, boolean initialMuted) {
        final int gen = playGeneration.incrementAndGet();
        releasePlayerInternal();
        acquireWakeLock();

        playbackExecutor.execute(() -> {
            if (playGeneration.get() != gen) return;
            if (isCallActive(audioManager)) {
                handler.post(this::stopAdhanAndFinish);
                return;
            }
            final AtomicReference<AdhanPcmPlayer> pcmRef = new AtomicReference<>();
            AdhanPcmPlayer candidate = new AdhanPcmPlayer(
                    this,
                    assetPath,
                    AudioAttributes.USAGE_ALARM,
                    initialMuted,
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
                            handler.post(() -> {
                                synchronized (AdhanPlaybackService.this) {
                                    if (pcmPlayer != pcmRef.get()) return;
                                }
                                stopAdhanAndFinish();
                            });
                        }
                    }
            );
            pcmRef.set(candidate);
            if (candidate.prepare()) {
                if (playGeneration.get() != gen) {
                    candidate.release();
                    return;
                }
                synchronized (this) {
                    pcmPlayer = candidate;
                }
                candidate.setMuted(isCurrentlyMuted);
                candidate.play();
                schedulePlaybackTimeoutAndWatchdog(gen, MAX_PLAYBACK_MS);
                return;
            }
            candidate.release();
            startFallbackMediaPlayer(assetPath, gen, initialMuted);
        });
    }

    private void startFallbackMediaPlayer(String assetPath, int gen, boolean initialMuted) {
        MediaPlayer mp = null;
        try (AssetFileDescriptor afd = AdhanAudioHelper.openAssetFdWithFallback(this, assetPath)) {
            if (afd == null || playGeneration.get() != gen) {
                handler.post(this::stopAdhanAndFinish);
                return;
            }
            mp = new MediaPlayer();
            mp.setAudioAttributes(AdhanAudioHelper.buildCleanVoiceAttributes(AudioAttributes.USAGE_ALARM));
            float vol = initialMuted ? 0f : AdhanAudioHelper.getHeadroomVolume(assetPath);
            mp.setVolume(vol, vol);
            mp.setDataSource(afd.getFileDescriptor(), afd.getStartOffset(), afd.getLength());
            mp.setOnCompletionListener(player -> handler.post(this::stopAdhanAndFinish));
            mp.setOnErrorListener((player, what, extra) -> {
                handler.post(this::stopAdhanAndFinish);
                return true;
            });
            mp.prepare();
            int offsetMs = AdhanAudioHelper.getStartOffsetMs(assetPath);
            if (offsetMs > 0) {
                AdhanAudioHelper.seekExact(mp, offsetMs);
            }
            if (playGeneration.get() != gen) {
                try { mp.release(); } catch (Exception ignored) {}
                return;
            }
            final MediaPlayer readyPlayer = mp;
            synchronized (this) {
                mediaPlayer = readyPlayer;
            }
            float liveVol = isCurrentlyMuted ? 0f : AdhanAudioHelper.getHeadroomVolume(assetPath);
            readyPlayer.setVolume(liveVol, liveVol);
            readyPlayer.start();
            int endLimit = AdhanAudioHelper.getEndLimitMs(assetPath);
            long stopAfterMs = (endLimit > offsetMs)
                    ? Math.min(MAX_PLAYBACK_MS, endLimit - offsetMs)
                    : MAX_PLAYBACK_MS;
            schedulePlaybackTimeoutAndWatchdog(gen, stopAfterMs);
        } catch (Exception e) {
            if (mp != null) {
                try { mp.release(); } catch (Exception ignored) {}
            }
            handler.post(this::stopAdhanAndFinish);
        }
    }

    private void schedulePlaybackTimeoutAndWatchdog(int gen, long delayMs) {
        handler.post(() -> {
            if (playGeneration.get() == gen) {
                handler.removeCallbacks(timeoutStopRunnable);
                handler.postDelayed(timeoutStopRunnable, Math.max(1000L, delayMs));
                handler.removeCallbacks(stateWatchdogRunnable);
                handler.postDelayed(stateWatchdogRunnable, WATCHDOG_INTERVAL_MS);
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
        if (wakeLock != null && wakeLock.isHeld()) {
            try {
                wakeLock.release();
            } catch (Exception ignored) {}
        }
    }

    private void releasePlayer() {
        playGeneration.incrementAndGet();
        releasePlayerInternal();
        unregisterAudioMonitors();
        abandonAdhanAudioFocus();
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
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
