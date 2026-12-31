package com.ma3arasool.app.notifications;

import android.content.Context;
import android.content.res.AssetFileDescriptor;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

/**
 * Sequential native audio controller for in-app Adhan previews.
 * Uses clean 48kHz PCM DSP playback via {@link AdhanPcmPlayer} with safe {@link MediaPlayer} fallback.
 */
public final class NativeAdhanPreviewPlayer {

    public interface Listener {
        void onPreviewState(String assetPath, boolean playing, boolean muted, int currentMs, int durationMs, String error);
    }

    private final Context appContext;
    private final AudioManager audioManager;
    private final Listener listener;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final AtomicInteger generation = new AtomicInteger(0);

    private AdhanPcmPlayer pcmPlayer;
    private MediaPlayer fallbackPlayer;
    private String loadedAssetPath = "";
    private boolean prepared = false;
    private boolean muted = false;
    private boolean playing = false;
    private int durationMs = 0;
    private int currentPosMs = 0;
    private AudioFocusRequest focusRequest;
    private boolean released = false;

    private final AudioManager.OnAudioFocusChangeListener focusChangeListener = focusChange -> {
        if (focusChange == AudioManager.AUDIOFOCUS_LOSS
                || focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT
                || focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK) {
            pause();
        }
    };

    private final Runnable progressTicker = new Runnable() {
        @Override
        public void run() {
            if (released) return;
            executor.execute(() -> {
                if (!playing || !prepared || !hasActivePlayer()) return;
                try {
                    if (isActivePlaying()) {
                        currentPosMs = readActivePositionMs();
                        if (fallbackPlayer != null && durationMs > 0 && currentPosMs >= durationMs) {
                            handleActiveCompletion();
                            return;
                        }
                        emitState("");
                        mainHandler.postDelayed(progressTicker, 200L);
                    } else if (pcmPlayer != null && currentPosMs >= Math.max(0, durationMs - 300)) {
                        // PcmPlayer completion callback resets to cue shortly.
                        mainHandler.postDelayed(progressTicker, 100L);
                    } else {
                        playing = false;
                        emitState("");
                    }
                } catch (Exception ignored) {
                    playing = false;
                    emitState("");
                }
            });
        }
    };

    public NativeAdhanPreviewPlayer(Context context, Listener listener) {
        this.appContext = context.getApplicationContext();
        this.audioManager = (AudioManager) this.appContext.getSystemService(Context.AUDIO_SERVICE);
        this.listener = listener;
    }

    public void load(String rawAssetPath, boolean initialMuted) {
        final String path = AdhanAudioHelper.normalizeAssetPath(rawAssetPath);
        final int gen = generation.incrementAndGet();
        executor.execute(() -> {
            if (released || generation.get() != gen) return;
            muted = initialMuted;
            if (prepared && path.equals(loadedAssetPath) && hasActivePlayer()) {
                applyVolume();
                emitState("");
                return;
            }
            if (!prepareInternal(path, gen)) {
                emitState("prepare_failed");
            } else {
                emitState("");
            }
        });
    }

    public void play(String rawAssetPath, long seekMs, boolean initialMuted) {
        final String path = AdhanAudioHelper.normalizeAssetPath(rawAssetPath);
        final int gen = generation.incrementAndGet();
        executor.execute(() -> {
            if (released || generation.get() != gen) return;
            muted = initialMuted;
            boolean needsPrepare = !prepared || !path.equals(loadedAssetPath) || !hasActivePlayer();
            if (needsPrepare && !prepareInternal(path, gen)) {
                emitState("prepare_failed");
                return;
            }
            if (generation.get() != gen || !hasActivePlayer()) return;
            if (seekMs >= 0L) {
                int target = (int) Math.min(Math.max(0L, seekMs), Math.max(0, durationMs));
                seekActivePlayer(target);
                currentPosMs = target;
            } else if (durationMs > 0 && currentPosMs >= durationMs - 250) {
                int cueMs = AdhanAudioHelper.getStartOffsetMs(loadedAssetPath);
                seekActivePlayer(cueMs);
                currentPosMs = cueMs;
            }
            requestFocus();
            applyVolume();
            if (released || generation.get() != gen || !hasActivePlayer()) return;
            try {
                if (pcmPlayer != null) {
                    pcmPlayer.play();
                } else if (fallbackPlayer != null) {
                    fallbackPlayer.start();
                }
                playing = true;
                mainHandler.removeCallbacks(progressTicker);
                mainHandler.postDelayed(progressTicker, 200L);
                emitState("");
            } catch (Exception e) {
                playing = false;
                abandonFocus();
                emitState("start_failed");
            }
        });
    }

    public void pause() {
        executor.execute(() -> {
            if (released) return;
            mainHandler.removeCallbacks(progressTicker);
            if (prepared && hasActivePlayer()) {
                try {
                    currentPosMs = readActivePositionMs();
                    if (pcmPlayer != null && pcmPlayer.isPlaying()) {
                        pcmPlayer.pause();
                    } else if (fallbackPlayer != null && fallbackPlayer.isPlaying()) {
                        fallbackPlayer.pause();
                    }
                } catch (Exception ignored) {}
            }
            playing = false;
            abandonFocus();
            emitState("");
        });
    }

    public void seek(String rawAssetPath, long targetMs, boolean initialMuted) {
        final String path = AdhanAudioHelper.normalizeAssetPath(rawAssetPath);
        final int gen = generation.incrementAndGet();
        executor.execute(() -> {
            if (released || generation.get() != gen) return;
            muted = initialMuted;
            if (!prepared || !path.equals(loadedAssetPath) || !hasActivePlayer()) {
                if (!prepareInternal(path, gen)) {
                    emitState("prepare_failed");
                    return;
                }
            }
            if (generation.get() != gen || !hasActivePlayer()) return;
            int clamped = (int) Math.min(Math.max(0L, targetMs), Math.max(0, durationMs));
            try {
                seekActivePlayer(clamped);
                currentPosMs = clamped;
                emitState("");
            } catch (Exception e) {
                emitState("seek_failed");
            }
        });
    }

    public void setMuted(boolean isMuted) {
        executor.execute(() -> {
            if (released) return;
            muted = isMuted;
            applyVolume();
            emitState("");
        });
    }

    public void stop() {
        generation.incrementAndGet();
        executor.execute(() -> {
            releasePlayerOnly();
            emitState("");
        });
    }

    public void destroy() {
        released = true;
        generation.incrementAndGet();
        mainHandler.removeCallbacksAndMessages(null);
        executor.execute(this::releasePlayerOnly);
        executor.shutdown();
    }

    private boolean prepareInternal(String path, int gen) {
        releasePlayerOnly();
        final AtomicReference<AdhanPcmPlayer> pcmRef = new AtomicReference<>();
        AdhanPcmPlayer candidate = new AdhanPcmPlayer(
                appContext,
                path,
                AudioAttributes.USAGE_MEDIA,
                muted,
                new AdhanPcmPlayer.Callback() {
                    @Override
                    public void onCompleted() {
                        executor.execute(() -> {
                            if (released || pcmPlayer == null || pcmPlayer != pcmRef.get()) return;
                            handleActiveCompletion();
                        });
                    }

                    @Override
                    public void onError(String reason) {
                        executor.execute(() -> {
                            if (released || pcmPlayer == null || pcmPlayer != pcmRef.get()) return;
                            releasePlayerOnly();
                            emitState("playback_error");
                        });
                    }
                }
        );
        pcmRef.set(candidate);
        if (candidate.prepare()) {
            if (generation.get() != gen || released) {
                candidate.release();
                return false;
            }
            pcmPlayer = candidate;
            loadedAssetPath = path;
            prepared = true;
            playing = false;
            durationMs = candidate.getDurationMs();
            currentPosMs = candidate.getCurrentPositionMs();
            applyVolume();
            return true;
        }
        candidate.release();
        return prepareFallbackMediaPlayer(path, gen);
    }

    private boolean prepareFallbackMediaPlayer(String path, int gen) {
        MediaPlayer mp = null;
        try (AssetFileDescriptor afd = AdhanAudioHelper.openAssetFdWithFallback(appContext, path)) {
            if (afd == null || generation.get() != gen) return false;
            mp = new MediaPlayer();
            mp.setAudioAttributes(AdhanAudioHelper.buildCleanVoiceAttributes(AudioAttributes.USAGE_MEDIA));
            mp.setDataSource(afd.getFileDescriptor(), afd.getStartOffset(), afd.getLength());
            mp.prepare();
            if (generation.get() != gen) {
                mp.release();
                return false;
            }
            int rawDur = Math.max(0, mp.getDuration());
            int endLim = AdhanAudioHelper.getEndLimitMs(appContext, path);
            int dur = (endLim > 0 && rawDur > endLim) ? endLim : rawDur;
            int cueMs = Math.min(AdhanAudioHelper.getStartOffsetMs(path), Math.max(0, dur - 500));
            if (cueMs > 0) {
                AdhanAudioHelper.seekExact(mp, cueMs);
            }
            final MediaPlayer boundPlayer = mp;
            boundPlayer.setOnCompletionListener(finished -> executor.execute(() -> {
                if (fallbackPlayer != boundPlayer) return;
                handleActiveCompletion();
            }));
            boundPlayer.setOnErrorListener((errMp, what, extra) -> {
                executor.execute(() -> {
                    if (fallbackPlayer != boundPlayer) return;
                    releasePlayerOnly();
                    emitState("playback_error");
                });
                return true;
            });

            fallbackPlayer = boundPlayer;
            loadedAssetPath = path;
            prepared = true;
            playing = false;
            durationMs = dur;
            currentPosMs = cueMs;
            applyVolume();
            return true;
        } catch (Exception e) {
            if (mp != null) {
                try { mp.release(); } catch (Exception ignored) {}
            }
            releasePlayerOnly();
            return false;
        }
    }

    private void handleActiveCompletion() {
        playing = false;
        mainHandler.removeCallbacks(progressTicker);
        abandonFocus();
        int resetPos = Math.min(AdhanAudioHelper.getStartOffsetMs(loadedAssetPath), Math.max(0, durationMs - 500));
        if (fallbackPlayer != null) {
            try {
                if (fallbackPlayer.isPlaying()) fallbackPlayer.pause();
            } catch (Exception ignored) {}
        }
        seekActivePlayer(resetPos);
        currentPosMs = resetPos;
        emitState("");
    }

    private boolean hasActivePlayer() {
        return pcmPlayer != null || fallbackPlayer != null;
    }

    private boolean isActivePlaying() {
        if (pcmPlayer != null) return pcmPlayer.isPlaying();
        return fallbackPlayer != null && fallbackPlayer.isPlaying();
    }

    private int readActivePositionMs() {
        if (pcmPlayer != null) return Math.max(0, pcmPlayer.getCurrentPositionMs());
        if (fallbackPlayer != null) return Math.max(0, fallbackPlayer.getCurrentPosition());
        return Math.max(0, currentPosMs);
    }

    private void seekActivePlayer(long targetMs) {
        if (pcmPlayer != null) {
            pcmPlayer.seekTo(targetMs);
        } else if (fallbackPlayer != null) {
            AdhanAudioHelper.seekExact(fallbackPlayer, targetMs);
        }
    }

    private void applyVolume() {
        if (pcmPlayer != null) {
            pcmPlayer.setMuted(muted);
        }
        if (fallbackPlayer != null) {
            float v = muted ? 0f : AdhanAudioHelper.getHeadroomVolume(loadedAssetPath);
            try {
                fallbackPlayer.setVolume(v, v);
            } catch (Exception ignored) {}
        }
    }

    private void releasePlayerOnly() {
        mainHandler.removeCallbacks(progressTicker);
        playing = false;
        prepared = false;
        currentPosMs = 0;
        durationMs = 0;
        if (pcmPlayer != null) {
            try {
                pcmPlayer.release();
            } catch (Exception ignored) {}
            pcmPlayer = null;
        }
        if (fallbackPlayer != null) {
            try {
                if (fallbackPlayer.isPlaying()) fallbackPlayer.stop();
            } catch (Exception ignored) {}
            try {
                fallbackPlayer.release();
            } catch (Exception ignored) {}
            fallbackPlayer = null;
        }
        abandonFocus();
    }

    private void requestFocus() {
        if (audioManager == null) return;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                if (focusRequest == null) {
                    focusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                            .setAudioAttributes(AdhanAudioHelper.buildCleanVoiceAttributes(AudioAttributes.USAGE_MEDIA))
                            .setOnAudioFocusChangeListener(focusChangeListener)
                            .build();
                }
                audioManager.requestAudioFocus(focusRequest);
            } else {
                audioManager.requestAudioFocus(focusChangeListener, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN);
            }
        } catch (Exception ignored) {}
    }

    private void abandonFocus() {
        if (audioManager == null) return;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                if (focusRequest != null) audioManager.abandonAudioFocusRequest(focusRequest);
            } else {
                audioManager.abandonAudioFocus(focusChangeListener);
            }
        } catch (Exception ignored) {}
    }

    private void emitState(String error) {
        if (listener == null || released) return;
        final String path = loadedAssetPath;
        final boolean isPlaying = playing;
        final boolean isMuted = muted;
        final int pos = currentPosMs;
        final int dur = durationMs;
        mainHandler.post(() -> {
            if (!released) {
                listener.onPreviewState(path, isPlaying, isMuted, pos, dur, error != null ? error : "");
            }
        });
    }
}
