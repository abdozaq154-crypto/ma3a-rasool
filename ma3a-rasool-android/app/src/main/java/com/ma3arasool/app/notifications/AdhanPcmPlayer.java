package com.ma3arasool.app.notifications;

import android.content.Context;
import android.content.res.AssetFileDescriptor;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioTrack;
import android.media.MediaCodec;
import android.media.MediaExtractor;
import android.media.MediaFormat;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.FloatBuffer;
import java.nio.ShortBuffer;

/**
 * Clean real-time Adhan PCM engine (MediaExtractor + MediaCodec -> 48kHz AudioTrack).
 * Performs DC-offset / sub-78Hz speaker-rattle removal, adaptive de-hiss/anti-shimmer low-pass,
 * 4-point cubic resampling to native 48kHz hardware rate, and soft-knee peak limiting.
 */
public final class AdhanPcmPlayer {
    public static final int TARGET_SAMPLE_RATE = 48000;
    private static final double HIGHPASS_HZ = 78.0;
    private static final int FADE_FRAMES = 1200; // 25ms smooth cosine ramp at 48kHz

    public interface Callback {
        void onCompleted();
        void onError(String reason);
    }

    private static final class Biquad {
        private double b0 = 1, b1 = 0, b2 = 0, a1 = 0, a2 = 0;
        private double x1, x2, y1, y2;

        void setHighPass(double fc, double sr) {
            double w0 = 2.0 * Math.PI * fc / sr;
            double cos = Math.cos(w0);
            double alpha = Math.sin(w0) / 1.4142135623730951;
            double a0 = 1.0 + alpha;
            b0 = ((1.0 + cos) * 0.5) / a0;
            b1 = (-(1.0 + cos)) / a0;
            b2 = b0;
            a1 = (-2.0 * cos) / a0;
            a2 = (1.0 - alpha) / a0;
            reset();
        }

        void setLowPass(double fc, double sr) {
            double clamped = Math.min(fc, sr * 0.45);
            double w0 = 2.0 * Math.PI * clamped / sr;
            double cos = Math.cos(w0);
            double alpha = Math.sin(w0) / 1.4142135623730951;
            double a0 = 1.0 + alpha;
            b0 = ((1.0 - cos) * 0.5) / a0;
            b1 = (1.0 - cos) / a0;
            b2 = b0;
            a1 = (-2.0 * cos) / a0;
            a2 = (1.0 - alpha) / a0;
            reset();
        }

        void reset() {
            x1 = x2 = y1 = y2 = 0.0;
        }

        float process(float in) {
            double x = Float.isFinite(in) ? in : 0.0;
            double y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
            if (!Double.isFinite(y)) {
                reset();
                return 0f;
            }
            x2 = x1;
            x1 = x;
            y2 = y1;
            y1 = y;
            return (float) y;
        }
    }

    private final Context appContext;
    private final String assetPath;
    private final int audioUsage;
    private final Callback callback;
    private final Object lock = new Object();

    private MediaExtractor extractor;
    private MediaCodec codec;
    private AudioTrack audioTrack;
    private Thread workerThread;

    private volatile boolean prepared = false;
    private volatile boolean playing = false;
    private volatile boolean completed = false;
    private volatile boolean released = false;
    private volatile boolean muted = false;
    private volatile long seekTargetMs = -1L;

    private int durationMs = 0;
    private int endLimitMs = 0;
    private volatile int currentPosMs = 0;
    private int srcSampleRate = TARGET_SAMPLE_RATE;
    private int srcChannels = 2;
    private int srcEncoding = AudioFormat.ENCODING_PCM_16BIT;
    private final float makeupGain;
    private final float lowpassHz;

    private final Biquad hpfL = new Biquad();
    private final Biquad hpfR = new Biquad();
    private final Biquad lpfL = new Biquad();
    private final Biquad lpfR = new Biquad();

    private final float[] histL = new float[4];
    private final float[] histR = new float[4];
    private int histPrimed = 0;
    private double resamplePhase = 0.0;
    private int fadeInPos = 0;

    public AdhanPcmPlayer(Context context, String assetPath, int audioUsage, boolean initialMuted, Callback callback) {
        this.appContext = context.getApplicationContext();
        this.assetPath = AdhanAudioHelper.normalizeAssetPath(assetPath);
        this.audioUsage = audioUsage;
        this.muted = initialMuted;
        this.callback = callback;
        this.makeupGain = AdhanAudioHelper.getMakeupGain(this.assetPath);
        this.lowpassHz = AdhanAudioHelper.getLowpassHz(this.assetPath);
    }

    public boolean prepare() {
        releaseInternal();
        synchronized (lock) {
            released = false;
        }
        try (AssetFileDescriptor afd = AdhanAudioHelper.openAssetFdWithFallback(appContext, assetPath)) {
            if (afd == null) return false;
            extractor = new MediaExtractor();
            extractor.setDataSource(afd.getFileDescriptor(), afd.getStartOffset(), afd.getLength());
            int trackIndex = -1;
            MediaFormat format = null;
            for (int i = 0; i < extractor.getTrackCount(); i++) {
                MediaFormat f = extractor.getTrackFormat(i);
                String mime = f.getString(MediaFormat.KEY_MIME);
                if (mime != null && mime.startsWith("audio/")) {
                    trackIndex = i;
                    format = f;
                    break;
                }
            }
            if (trackIndex < 0 || format == null) {
                release();
                return false;
            }
            extractor.selectTrack(trackIndex);
            String mime = format.getString(MediaFormat.KEY_MIME);
            if (mime == null) {
                release();
                return false;
            }
            srcSampleRate = format.containsKey(MediaFormat.KEY_SAMPLE_RATE)
                    ? Math.max(8000, format.getInteger(MediaFormat.KEY_SAMPLE_RATE))
                    : 44100;
            srcChannels = format.containsKey(MediaFormat.KEY_CHANNEL_COUNT)
                    ? Math.max(1, format.getInteger(MediaFormat.KEY_CHANNEL_COUNT))
                    : 2;
            long durUs = format.containsKey(MediaFormat.KEY_DURATION) ? format.getLong(MediaFormat.KEY_DURATION) : 0L;
            int rawDurMs = (int) Math.max(0L, durUs / 1000L);
            endLimitMs = AdhanAudioHelper.getEndLimitMs(appContext, assetPath);
            durationMs = (endLimitMs > 0 && rawDurMs > endLimitMs) ? endLimitMs : rawDurMs;

            codec = MediaCodec.createDecoderByType(mime);
            codec.configure(format, null, null, 0);
            codec.start();

            int minBuf = AudioTrack.getMinBufferSize(
                    TARGET_SAMPLE_RATE,
                    AudioFormat.CHANNEL_OUT_STEREO,
                    AudioFormat.ENCODING_PCM_16BIT
            );
            int targetBufBytes = Math.max(minBuf * 2, TARGET_SAMPLE_RATE * 4 * 240 / 1000);
            AudioAttributes attrs = AdhanAudioHelper.buildCleanVoiceAttributes(audioUsage);
            audioTrack = new AudioTrack.Builder()
                    .setAudioAttributes(attrs)
                    .setAudioFormat(new AudioFormat.Builder()
                            .setSampleRate(TARGET_SAMPLE_RATE)
                            .setChannelMask(AudioFormat.CHANNEL_OUT_STEREO)
                            .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                            .build())
                    .setTransferMode(AudioTrack.MODE_STREAM)
                    .setBufferSizeInBytes(targetBufBytes)
                    .build();
            applyAudioTrackMute();

            resetDspState();

            int cueMs = Math.min(AdhanAudioHelper.getStartOffsetMs(assetPath), Math.max(0, durationMs - 500));
            completed = false;
            currentPosMs = cueMs;
            seekTargetMs = cueMs;
            prepared = true;

            workerThread = new Thread(this::decodeLoop, "AdhanPcmWorker");
            workerThread.setPriority(Thread.MAX_PRIORITY);
            workerThread.start();
            return true;
        } catch (Exception e) {
            release();
            return false;
        }
    }

    public void play() {
        synchronized (lock) {
            if (!prepared || released) return;
            if (completed && seekTargetMs < 0L) {
                int cueMs = Math.min(AdhanAudioHelper.getStartOffsetMs(assetPath), Math.max(0, durationMs - 500));
                currentPosMs = cueMs;
                seekTargetMs = cueMs;
            }
            completed = false;
            fadeInPos = 0;
            playing = true;
            if (audioTrack != null) {
                try {
                    if (audioTrack.getPlayState() != AudioTrack.PLAYSTATE_PLAYING) {
                        audioTrack.play();
                    }
                } catch (Exception ignored) {}
            }
            lock.notifyAll();
        }
    }

    public void pause() {
        synchronized (lock) {
            if (!prepared || released) return;
            playing = false;
            if (audioTrack != null) {
                try {
                    if (audioTrack.getPlayState() == AudioTrack.PLAYSTATE_PLAYING) {
                        audioTrack.pause();
                    }
                } catch (Exception ignored) {}
            }
            lock.notifyAll();
        }
    }

    public void seekTo(long targetMs) {
        synchronized (lock) {
            if (!prepared || released) return;
            long maxMs = Math.max(0, durationMs);
            long clamped = Math.max(0L, Math.min(targetMs, maxMs));
            completed = false;
            currentPosMs = (int) clamped;
            seekTargetMs = clamped;
            if (audioTrack != null) {
                try {
                    audioTrack.pause();
                    audioTrack.flush();
                } catch (Exception ignored) {}
            }
            lock.notifyAll();
        }
    }

    public void setMuted(boolean isMuted) {
        muted = isMuted;
        applyAudioTrackMute();
    }

    public boolean isPlaying() {
        return playing;
    }

    public int getCurrentPositionMs() {
        return Math.max(0, currentPosMs);
    }

    public int getDurationMs() {
        return Math.max(0, durationMs);
    }

    public void release() {
        releaseInternal();
    }

    private void releaseInternal() {
        Thread threadToJoin;
        synchronized (lock) {
            released = true;
            playing = false;
            prepared = false;
            threadToJoin = workerThread;
            workerThread = null;
            lock.notifyAll();
        }
        if (audioTrack != null) {
            try { audioTrack.pause(); } catch (Exception ignored) {}
            try { audioTrack.flush(); } catch (Exception ignored) {}
        }
        if (threadToJoin != null && threadToJoin != Thread.currentThread()) {
            try { threadToJoin.join(350L); } catch (InterruptedException ignored) {}
        }
        if (audioTrack != null) {
            try { audioTrack.stop(); } catch (Exception ignored) {}
            try { audioTrack.release(); } catch (Exception ignored) {}
            audioTrack = null;
        }
        if (codec != null) {
            try { codec.stop(); } catch (Exception ignored) {}
            try { codec.release(); } catch (Exception ignored) {}
            codec = null;
        }
        if (extractor != null) {
            try { extractor.release(); } catch (Exception ignored) {}
            extractor = null;
        }
    }

    private void applyAudioTrackMute() {
        AudioTrack t = audioTrack;
        if (t == null) return;
        float v = muted ? 0f : 1.0f;
        try { t.setVolume(v); } catch (Exception ignored) {}
    }

    private void resetDspState() {
        hpfL.setHighPass(HIGHPASS_HZ, TARGET_SAMPLE_RATE);
        hpfR.setHighPass(HIGHPASS_HZ, TARGET_SAMPLE_RATE);
        lpfL.setLowPass(lowpassHz, TARGET_SAMPLE_RATE);
        lpfR.setLowPass(lowpassHz, TARGET_SAMPLE_RATE);
        for (int i = 0; i < 4; i++) {
            histL[i] = 0f;
            histR[i] = 0f;
        }
        histPrimed = 0;
        resamplePhase = 0.0;
        fadeInPos = 0;
    }

    private void decodeLoop() {
        final MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
        final short[] outShorts = new short[2048];
        int outCount = 0;
        boolean inputEos = false;
        boolean outputEos = false;
        long skipUntilUs = -1L;

        try {
            while (true) {
                long pendingSeek;
                boolean shouldPlay;
                synchronized (lock) {
                    if (released) break;
                    pendingSeek = seekTargetMs;
                    if (pendingSeek >= 0L) {
                        seekTargetMs = -1L;
                    }
                    shouldPlay = playing;
                    if (!shouldPlay && pendingSeek < 0L) {
                        lock.wait(120L);
                        continue;
                    }
                }

                if (pendingSeek >= 0L) {
                    long targetUs = pendingSeek * 1000L;
                    extractor.seekTo(targetUs, MediaExtractor.SEEK_TO_PREVIOUS_SYNC);
                    codec.flush();
                    resetDspState();
                    outCount = 0;
                    inputEos = false;
                    outputEos = false;
                    skipUntilUs = targetUs;
                    currentPosMs = (int) pendingSeek;
                    synchronized (lock) {
                        if (playing && !released && audioTrack != null) {
                            try {
                                if (audioTrack.getPlayState() != AudioTrack.PLAYSTATE_PLAYING) {
                                    audioTrack.play();
                                }
                            } catch (Exception ignored) {}
                        }
                    }
                    continue;
                }

                if (!inputEos) {
                    int inIdx = codec.dequeueInputBuffer(8000L);
                    if (inIdx >= 0) {
                        ByteBuffer inBuf = codec.getInputBuffer(inIdx);
                        if (inBuf != null) {
                            int sampleSize = extractor.readSampleData(inBuf, 0);
                            if (sampleSize < 0) {
                                codec.queueInputBuffer(inIdx, 0, 0, 0L, MediaCodec.BUFFER_FLAG_END_OF_STREAM);
                                inputEos = true;
                            } else {
                                long ptsUs = extractor.getSampleTime();
                                codec.queueInputBuffer(inIdx, 0, sampleSize, Math.max(0L, ptsUs), 0);
                                extractor.advance();
                            }
                        }
                    }
                }

                int outIdx = codec.dequeueOutputBuffer(info, 8000L);
                if (outIdx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                    MediaFormat outFmt = codec.getOutputFormat();
                    if (outFmt.containsKey(MediaFormat.KEY_SAMPLE_RATE)) {
                        srcSampleRate = Math.max(8000, outFmt.getInteger(MediaFormat.KEY_SAMPLE_RATE));
                    }
                    if (outFmt.containsKey(MediaFormat.KEY_CHANNEL_COUNT)) {
                        srcChannels = Math.max(1, outFmt.getInteger(MediaFormat.KEY_CHANNEL_COUNT));
                    }
                    srcEncoding = outFmt.containsKey(MediaFormat.KEY_PCM_ENCODING)
                            ? outFmt.getInteger(MediaFormat.KEY_PCM_ENCODING)
                            : AudioFormat.ENCODING_PCM_16BIT;
                    continue;
                }
                if (outIdx < 0) {
                    continue;
                }

                if ((info.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) {
                    outputEos = true;
                }

                ByteBuffer outBuf = codec.getOutputBuffer(outIdx);
                if (outBuf != null && info.size > 0) {
                    outBuf.position(info.offset);
                    outBuf.limit(info.offset + info.size);

                    int totalSamples = (srcEncoding == AudioFormat.ENCODING_PCM_FLOAT)
                            ? (info.size / 4) : (info.size / 2);
                    int totalFrames = totalSamples / Math.max(1, srcChannels);

                    long framePtsUs = info.presentationTimeUs;
                    int frameStart = 0;
                    if (skipUntilUs >= 0L && framePtsUs < skipUntilUs) {
                        long frameDurUs = (totalFrames * 1_000_000L) / Math.max(1, srcSampleRate);
                        if (framePtsUs + frameDurUs <= skipUntilUs) {
                            frameStart = totalFrames;
                        } else {
                            long deltaUs = skipUntilUs - framePtsUs;
                            frameStart = (int) Math.min(totalFrames, (deltaUs * srcSampleRate) / 1_000_000L);
                            skipUntilUs = -1L;
                        }
                    } else if (skipUntilUs >= 0L) {
                        skipUntilUs = -1L;
                    }

                    ShortBuffer sb = (srcEncoding == AudioFormat.ENCODING_PCM_FLOAT) ? null : outBuf.order(ByteOrder.LITTLE_ENDIAN).asShortBuffer();
                    FloatBuffer fb = (srcEncoding == AudioFormat.ENCODING_PCM_FLOAT) ? outBuf.order(ByteOrder.LITTLE_ENDIAN).asFloatBuffer() : null;

                    double ratio = (double) srcSampleRate / (double) TARGET_SAMPLE_RATE;
                    boolean oneToOne = (srcSampleRate == TARGET_SAMPLE_RATE);

                    for (int f = frameStart; f < totalFrames; f++) {
                        if (released || !playing || seekTargetMs >= 0L) break;

                        int base = f * srcChannels;
                        float rawL, rawR;
                        if (fb != null) {
                            rawL = fb.get(base);
                            rawR = srcChannels > 1 ? fb.get(base + 1) : rawL;
                        } else {
                            rawL = sb.get(base) / 32768f;
                            rawR = srcChannels > 1 ? (sb.get(base + 1) / 32768f) : rawL;
                        }

                        long curFrameMs = (framePtsUs / 1000L) + ((f * 1000L) / Math.max(1, srcSampleRate));
                        currentPosMs = (int) curFrameMs;
                        if (durationMs > 0 && curFrameMs >= durationMs) {
                            outputEos = true;
                            break;
                        }

                        if (oneToOne) {
                            outCount = pushFilteredSample(rawL, rawR, curFrameMs, outShorts, outCount);
                            if (outCount >= outShorts.length) {
                                writeTrackChunk(outShorts, outCount);
                                outCount = 0;
                            }
                        } else {
                            histL[0] = histL[1]; histL[1] = histL[2]; histL[2] = histL[3]; histL[3] = rawL;
                            histR[0] = histR[1]; histR[1] = histR[2]; histR[2] = histR[3]; histR[3] = rawR;
                            if (histPrimed < 2) {
                                histPrimed++;
                                continue;
                            }
                            while (resamplePhase < 1.0) {
                                float t = (float) resamplePhase;
                                float interpL = catmullRom(histL[0], histL[1], histL[2], histL[3], t);
                                float interpR = catmullRom(histR[0], histR[1], histR[2], histR[3], t);
                                outCount = pushFilteredSample(interpL, interpR, curFrameMs, outShorts, outCount);
                                if (outCount >= outShorts.length) {
                                    writeTrackChunk(outShorts, outCount);
                                    outCount = 0;
                                }
                                resamplePhase += ratio;
                            }
                            resamplePhase -= 1.0;
                        }
                    }
                }

                codec.releaseOutputBuffer(outIdx, false);

                if (outputEos && !released && playing && seekTargetMs < 0L) {
                    if (outCount > 0) {
                        writeTrackChunk(outShorts, outCount);
                        outCount = 0;
                    }
                    try {
                        if (audioTrack != null) audioTrack.stop();
                    } catch (Exception ignored) {}
                    // Let hardware buffer drain (~220ms) before reporting completion.
                    for (int step = 0; step < 11 && !released && playing && seekTargetMs < 0L; step++) {
                        try { Thread.sleep(20L); } catch (InterruptedException ignored) { break; }
                    }
                    if (!released && playing && seekTargetMs < 0L) {
                        playing = false;
                        completed = true;
                        outputEos = false;
                        if (callback != null) callback.onCompleted();
                    }
                }
            }
        } catch (Exception e) {
            if (!released && callback != null) {
                callback.onError("decode_error");
            }
        }
    }

    private int pushFilteredSample(float inL, float inR, long curMs, short[] outShorts, int outCount) {
        float yL = lpfL.process(hpfL.process(inL)) * makeupGain;
        float yR = lpfR.process(hpfR.process(inR)) * makeupGain;

        yL = softLimit(yL);
        yR = softLimit(yR);

        if (fadeInPos < FADE_FRAMES) {
            float env = 0.5f * (1f - (float) Math.cos(Math.PI * fadeInPos / FADE_FRAMES));
            yL *= env;
            yR *= env;
            fadeInPos++;
        }

        if (endLimitMs > 0 && curMs >= endLimitMs - 240L) {
            float tail = Math.max(0f, Math.min(1f, (endLimitMs - curMs) / 240f));
            yL *= tail;
            yR *= tail;
        }

        outShorts[outCount++] = toPcm16(yL);
        outShorts[outCount++] = toPcm16(yR);
        return outCount;
    }

    private void writeTrackChunk(short[] buf, int count) {
        AudioTrack t = audioTrack;
        if (t == null || released || !playing || count <= 0) return;
        int offset = 0;
        while (offset < count && !released && playing && seekTargetMs < 0L) {
            int written = t.write(buf, offset, count - offset);
            if (written < 0) {
                throw new IllegalStateException("AudioTrack write failed: " + written);
            }
            if (written == 0) break;
            offset += written;
        }
    }

    private static float catmullRom(float p0, float p1, float p2, float p3, float t) {
        float t2 = t * t;
        float t3 = t2 * t;
        return 0.5f * (
                (2f * p1)
                + (-p0 + p2) * t
                + (2f * p0 - 5f * p1 + 4f * p2 - p3) * t2
                + (-p0 + 3f * p1 - 3f * p2 + p3) * t3
        );
    }

    private static float softLimit(float x) {
        float ax = Math.abs(x);
        if (ax <= 0.72f) return x;
        float sign = x >= 0f ? 1f : -1f;
        return sign * (0.72f + 0.14f * (float) Math.tanh((ax - 0.72f) / 0.28f));
    }

    private static short toPcm16(float x) {
        float clamped = Math.max(-0.98f, Math.min(0.98f, x));
        return (short) Math.round(clamped * 32767f);
    }
}
