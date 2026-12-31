package com.ma3arasool.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.appwidget.AppWidgetManager;
import android.content.ClipData;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.res.AssetFileDescriptor;
import android.graphics.Color;
import android.location.Address;
import android.location.Geocoder;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Settings;
import android.util.Log;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.ConsoleMessage;
import android.webkit.GeolocationPermissions;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.location.LocationManagerCompat;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import com.ma3arasool.app.notifications.NativeAdhanPreviewPlayer;
import com.ma3arasool.app.notifications.NotificationHelper;
import com.ma3arasool.app.notifications.NotificationScheduler;

import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public class MainActivity extends AppCompatActivity {
    private static final String ALLOWED_APP_ORIGIN = "https://appassets.androidplatform.net";
    private static final String BASE_URL = ALLOWED_APP_ORIGIN + "/assets/www/index.html";
    private static final int MAX_BRIDGE_MSG_LEN = 131072;
    private static final Set<String> ALLOWED_SCREENS = Collections.unmodifiableSet(new HashSet<>(Arrays.asList(
            "home", "quran", "prayer", "library", "wird", "journal", "profile"
    )));

    private QaOpening qaOpening;
    private FrameLayout rootContainer;
    private WebView webView;
    private WebViewAssetLoader assetLoader;
    private JavaScriptReplyProxy bridgeReplyProxy;
    private View fullscreenView;
    private FrameLayout fullscreenContainer;
    private WebChromeClient.CustomViewCallback fullscreenCallback;

    private boolean pendingNativeGeoRequest = false;
    private ValueCallback<Uri[]> pendingFileCallback;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService bgExecutor = Executors.newSingleThreadExecutor();
    private final ExecutorService notifExecutor = Executors.newSingleThreadExecutor();
    private NativeAdhanPreviewPlayer adhanPreviewPlayer;
    private com.ma3arasool.app.billing.PlaySupportBillingManager supportBillingManager;
    private final Runnable coalescedUiRefreshRunnable = () -> {
        if (isDestroyed() || notifExecutor.isShutdown()) return;
        notifExecutor.execute(() -> NotificationHelper.postPrayerLockscreenCountdown(getApplicationContext()));
    };
    private static final Pattern RANGE_PATTERN = Pattern.compile("bytes=(\\d*)-(\\d*)");

    private final ActivityResultLauncher<String> notifPermissionLauncher =
            registerForActivityResult(new ActivityResultContracts.RequestPermission(), granted -> {
                if (granted) {
                    notifExecutor.execute(() -> {
                        NotificationScheduler.rescheduleAll(MainActivity.this);
                        NotificationHelper.postPrayerLockscreenCountdown(MainActivity.this);
                    });
                    maybePromptExactAlarmOnce();
                }
                boolean permanentlyDenied = !granted
                        && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                        && !ActivityCompat.shouldShowRequestPermissionRationale(
                                MainActivity.this, Manifest.permission.POST_NOTIFICATIONS);
                sendPermissionsState();
                sendNotifPermissionResult(granted, permanentlyDenied);
            });

    private final ActivityResultLauncher<String[]> locationPermissionLauncher =
            registerForActivityResult(new ActivityResultContracts.RequestMultiplePermissions(), result -> {
                boolean granted = Boolean.TRUE.equals(result.get(Manifest.permission.ACCESS_FINE_LOCATION))
                        || Boolean.TRUE.equals(result.get(Manifest.permission.ACCESS_COARSE_LOCATION));
                sendPermissionsState();
                if (pendingNativeGeoRequest) {
                    pendingNativeGeoRequest = false;
                    if (granted) {
                        fetchNativeLocation();
                    } else {
                        sendNativeLocationError("denied");
                    }
                }
            });

    private final ActivityResultLauncher<Intent> fileChooserLauncher =
            registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), result -> {
                if (pendingFileCallback == null) return;
                Uri[] uris = WebChromeClient.FileChooserParams.parseResult(result.getResultCode(), result.getData());
                if (uris == null && result.getResultCode() == RESULT_OK && result.getData() != null) {
                    ClipData clip = result.getData().getClipData();
                    if (clip != null && clip.getItemCount() > 0) {
                        List<Uri> list = new ArrayList<>();
                        for (int i = 0; i < clip.getItemCount(); i++) {
                            Uri itemUri = clip.getItemAt(i).getUri();
                            if (itemUri != null) list.add(itemUri);
                        }
                        if (!list.isEmpty()) {
                            uris = list.toArray(new Uri[0]);
                        }
                    }
                }
                pendingFileCallback.onReceiveValue(uris);
                pendingFileCallback = null;
            });

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setVolumeControlStream(com.ma3arasool.app.notifications.AdhanPlaybackService.getActiveVolumeStream());

        NotificationHelper.ensureChannels(this);
        supportBillingManager = new com.ma3arasool.app.billing.PlaySupportBillingManager(this, msg -> {
            try {
                if (bridgeReplyProxy != null && webView != null && isTrustedAppWebViewUrl(webView.getUrl())) {
                    postBridgeMessage(msg);
                } else {
                    String type = msg.optString("type", "");
                    if ("billingProducts".equals(type)) {
                        evaluateTrustedJs("window.__onAndroidBillingProducts && window.__onAndroidBillingProducts(" + msg + ");");
                    } else if ("billingResult".equals(type)) {
                        evaluateTrustedJs("window.__onAndroidBillingResult && window.__onAndroidBillingResult(" + msg + ");");
                    }
                }
            } catch (Exception ignored) {}
        });
        adhanPreviewPlayer = new NativeAdhanPreviewPlayer(this, (assetPath, playing, muted, currentMs, durationMs, error) -> {
            try {
                JSONObject msg = new JSONObject();
                msg.put("type", "adhanPreviewState");
                msg.put("assetPath", assetPath);
                msg.put("playing", playing);
                msg.put("muted", muted);
                msg.put("currentMs", currentMs);
                msg.put("durationMs", durationMs);
                msg.put("error", error);
                if (bridgeReplyProxy != null && webView != null && isTrustedAppWebViewUrl(webView.getUrl())) {
                    postBridgeMessage(msg);
                } else {
                    evaluateTrustedJs("window.__onAndroidAdhanPreviewState && window.__onAndroidAdhanPreviewState(" + msg + ");");
                }
            } catch (Exception ignored) {}
        });

        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            WebView.setWebContentsDebuggingEnabled(true);
        }

        assetLoader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        boolean initialNight = (getResources().getConfiguration().uiMode
                & android.content.res.Configuration.UI_MODE_NIGHT_MASK)
                == android.content.res.Configuration.UI_MODE_NIGHT_YES;
        rootContainer = new FrameLayout(this);
        webView = new WebView(this);
        rootContainer.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));
        if (savedInstanceState == null && sanitizeScreenExtra(getIntent()) == null && "com.ma3arasool.app".equals(getPackageName())) {
            qaOpening = new QaOpening(this);
            rootContainer.addView(qaOpening, new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        }
        setContentView(rootContainer);

        applySystemBarTheme(initialNight);

        // Apply safe-area padding cleanly for Android 15/16+ enforced Edge-to-Edge and soft keyboard (IME).
        ViewCompat.setOnApplyWindowInsetsListener(rootContainer, (view, windowInsets) -> {
            if (fullscreenView != null) {
                view.setPadding(0, 0, 0, 0);
                return windowInsets;
            }
            Insets bars = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
            );
            Insets ime = windowInsets.getInsets(WindowInsetsCompat.Type.ime());
            view.setPadding(bars.left, bars.top, bars.right, Math.max(bars.bottom, ime.bottom));
            return windowInsets;
        });
        ViewCompat.requestApplyInsets(rootContainer);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setGeolocationEnabled(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        webView.setHapticFeedbackEnabled(false);
        webView.setOnLongClickListener(v -> {
            WebView.HitTestResult hit = webView.getHitTestResult();
            return hit == null || hit.getType() != WebView.HitTestResult.EDIT_TEXT_TYPE;
        });

        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(
                    webView,
                    "AndroidNativeBridge",
                    Collections.singleton(ALLOWED_APP_ORIGIN),
                    this::onBridgeWebMessage
            );
        }

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                WebResourceResponse rangeResp = maybeServeRangeAsset(request);
                if (rangeResp != null) return rangeResp;
                return assetLoader.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (url == null) return true;
                String scheme = url.getScheme() != null ? url.getScheme().toLowerCase(Locale.ROOT) : "";
                String host = url.getHost() != null ? url.getHost().toLowerCase(Locale.ROOT) : "";
                String path = url.getPath() != null ? url.getPath() : "";
                if ("https".equals(scheme)
                        && "appassets.androidplatform.net".equals(host)
                        && path.startsWith("/assets/")) {
                    return false;
                }
                if (!"http".equals(scheme) && !"https".equals(scheme)) {
                    return true;
                }
                if (!request.isForMainFrame()) {
                    if ("https".equals(scheme) && ("www.youtube.com".equals(host)
                            || "youtube.com".equals(host)
                            || "www.youtube-nocookie.com".equals(host)
                            || host.endsWith(".youtube.com")
                            || host.endsWith(".youtube-nocookie.com"))) {
                        return false;
                    }
                    return true;
                }
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, url));
                } catch (Exception ignored) {}
                return true;
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onShowCustomView(View view, CustomViewCallback callback) {
                enterFullscreenVideo(view, callback);
            }

            @Override
            public void onHideCustomView() {
                exitFullscreenVideo();
            }

            @Override
            public boolean onConsoleMessage(ConsoleMessage cm) {
                if (cm != null && cm.messageLevel() == ConsoleMessage.MessageLevel.ERROR) {
                    String src = cm.sourceId() != null ? Uri.parse(cm.sourceId()).getLastPathSegment() : "";
                    Log.w("Ma3aRasoolWeb", (src != null ? src : "") + ":" + cm.lineNumber() + " " + cm.message());
                }
                return super.onConsoleMessage(cm);
            }

            @Override
            public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
                if (callback != null) {
                    callback.invoke(origin, false, false);
                }
            }

            @Override
            public boolean onShowFileChooser(
                    WebView webView,
                    ValueCallback<Uri[]> filePathCallback,
                    FileChooserParams fileChooserParams
            ) {
                if (!isTrustedAppWebViewUrl(webView != null ? webView.getUrl() : null)) {
                    filePathCallback.onReceiveValue(null);
                    return false;
                }
                if (pendingFileCallback != null) {
                    pendingFileCallback.onReceiveValue(null);
                }
                pendingFileCallback = filePathCallback;
                try {
                    fileChooserLauncher.launch(fileChooserParams.createIntent());
                    return true;
                } catch (Exception e) {
                    pendingFileCallback = null;
                    return false;
                }
            }
        });

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (fullscreenView != null) {
                    exitFullscreenVideo();
                    return;
                }
                if (webView != null && isTrustedAppWebViewUrl(webView.getUrl())) {
                    webView.evaluateJavascript(
                            "(function(){return window.__handleAndroidBack ? window.__handleAndroidBack() : false;})()",
                            value -> {
                                if (webView == null) {
                                    finish();
                                    return;
                                }
                                if (!"true".equals(value)) {
                                    if (webView.canGoBack()) webView.goBack();
                                    else finish();
                                }
                            }
                    );
                } else if (webView != null && webView.canGoBack()) {
                    webView.goBack();
                } else {
                    finish();
                }
            }
        });

        loadInitialUrl(getIntent());

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !NotificationHelper.hasNotificationPermission(this)) {
            notifPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS);
        } else {
            notifExecutor.execute(() -> NotificationScheduler.rescheduleAll(MainActivity.this));
            maybePromptExactAlarmOnce();
        }
    }

    private void enterFullscreenVideo(View view, WebChromeClient.CustomViewCallback callback) {
        if (view == null) return;
        if (fullscreenView != null) {
            if (callback != null) {
                try { callback.onCustomViewHidden(); } catch (Exception ignored) {}
            }
            return;
        }
        fullscreenView = view;
        fullscreenCallback = callback;
        fullscreenContainer = new FrameLayout(this);
        fullscreenContainer.setBackgroundColor(Color.BLACK);
        fullscreenContainer.addView(view, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));
        ViewGroup decor = (ViewGroup) getWindow().getDecorView();
        decor.addView(fullscreenContainer, new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));
        if (webView != null) webView.setVisibility(View.INVISIBLE);

        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(getWindow(), decor);
        if (controller != null) {
            controller.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            controller.hide(WindowInsetsCompat.Type.systemBars());
        }
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR);
    }

    private void exitFullscreenVideo() {
        if (fullscreenView == null) return;
        ViewGroup decor = (ViewGroup) getWindow().getDecorView();
        if (fullscreenContainer != null) {
            fullscreenContainer.removeAllViews();
            decor.removeView(fullscreenContainer);
            fullscreenContainer = null;
        }
        fullscreenView = null;
        if (webView != null) webView.setVisibility(View.VISIBLE);
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(getWindow(), decor);
        if (controller != null) {
            controller.show(WindowInsetsCompat.Type.systemBars());
        }
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
        if (rootContainer != null) {
            ViewCompat.requestApplyInsets(rootContainer);
        }
        if (fullscreenCallback != null) {
            try { fullscreenCallback.onCustomViewHidden(); } catch (Exception ignored) {}
            fullscreenCallback = null;
        }
    }

    @SuppressWarnings("deprecation")
    private void applySystemBarTheme(boolean dark) {
        int pageColor = Color.parseColor(dark ? "#161513" : "#F7F4EE");
        int navColor = Color.parseColor(dark ? "#1C1A18" : "#FDFBF7");
        if (rootContainer != null) {
            rootContainer.setBackgroundColor(pageColor);
        }
        if (webView != null) {
            webView.setBackgroundColor(pageColor);
        }
        try {
            getWindow().setStatusBarColor(pageColor);
            getWindow().setNavigationBarColor(navColor);
            WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
            if (controller != null) {
                controller.setAppearanceLightStatusBars(!dark);
                controller.setAppearanceLightNavigationBars(!dark);
            }
        } catch (Exception ignored) {}
    }

    private void scheduleCoalescedWidgetsAndLockscreenRefresh() {
        // A background notification sync can finish after onDestroy cleared the queue.
        // Serialize scheduling and shutdown on the main thread.
        mainHandler.post(() -> {
            if (isDestroyed() || notifExecutor.isShutdown()) return;
            mainHandler.removeCallbacks(coalescedUiRefreshRunnable);
            mainHandler.postDelayed(coalescedUiRefreshRunnable, 380L);
        });
    }

    private WebResourceResponse maybeServeRangeAsset(WebResourceRequest request) {
        if (request == null || request.getUrl() == null) return null;
        Uri url = request.getUrl();
        if (!"https".equalsIgnoreCase(url.getScheme()) || !"appassets.androidplatform.net".equalsIgnoreCase(url.getHost())) {
            return null;
        }
        String rawPath = url.getPath();
        if (rawPath == null || !rawPath.startsWith("/assets/")) return null;
        String lower = rawPath.toLowerCase(Locale.ROOT);
        Map<String, String> reqHeaders = request.getRequestHeaders();
        String rangeHeader = null;
        if (reqHeaders != null) {
            for (Map.Entry<String, String> entry : reqHeaders.entrySet()) {
                if ("range".equalsIgnoreCase(entry.getKey())) {
                    rangeHeader = entry.getValue();
                    break;
                }
            }
        }
        boolean isSeekableAudio = lower.endsWith(".mp3") || lower.endsWith(".ogg")
                || lower.endsWith(".m4a") || lower.endsWith(".wav");
        if (!isSeekableAudio) return null;

        String assetPath = Uri.decode(rawPath.substring("/assets/".length()));
        if (assetPath.isEmpty() || assetPath.contains("..") || assetPath.contains("\0")) return null;

        String mimeType = "application/octet-stream";
        if (lower.endsWith(".mp3")) mimeType = "audio/mpeg";
        else if (lower.endsWith(".ogg")) mimeType = "audio/ogg";
        else if (lower.endsWith(".m4a")) mimeType = "audio/mp4";
        else if (lower.endsWith(".wav")) mimeType = "audio/wav";
        else if (lower.endsWith(".pdf")) mimeType = "application/pdf";

        AssetFileDescriptor afd = null;
        try {
            afd = getAssets().openFd(assetPath);
            long totalLen = afd.getLength();
            if (totalLen <= 0 || afd.getStartOffset() < 0) {
                afd.close();
                return null;
            }
            long start = 0L;
            long end = totalLen - 1L;
            boolean isPartial = false;

            if (rangeHeader != null && !rangeHeader.trim().isEmpty()) {
                Matcher matcher = RANGE_PATTERN.matcher(rangeHeader.trim());
                if (!matcher.find()) {
                    afd.close();
                    return null;
                }
                String startStr = matcher.group(1);
                String endStr = matcher.group(2);
                if (startStr != null && !startStr.isEmpty()) {
                    start = Long.parseLong(startStr);
                    end = (endStr != null && !endStr.isEmpty()) ? Long.parseLong(endStr) : (totalLen - 1L);
                } else if (endStr != null && !endStr.isEmpty()) {
                    long suffix = Long.parseLong(endStr);
                    start = Math.max(0L, totalLen - suffix);
                    end = totalLen - 1L;
                }
                end = Math.min(end, totalLen - 1L);
                if (start < 0L || start >= totalLen || start > end) {
                    afd.close();
                    Map<String, String> errHeaders = new HashMap<>();
                    errHeaders.put("Content-Range", "bytes */" + totalLen);
                    return new WebResourceResponse(mimeType, null, 416, "Range Not Satisfiable", errHeaders, null);
                }
                isPartial = true;
            }

            long chunkLen = (end - start) + 1L;
            final AssetFileDescriptor ownedAfd = afd;
            long absOffset = ownedAfd.getStartOffset() + start;
            InputStream rawRange = new AssetChannelRangeInputStream(ownedAfd, absOffset, chunkLen);
            InputStream buffered = new BufferedInputStream(rawRange, 65536);

            Map<String, String> respHeaders = new HashMap<>();
            respHeaders.put("Accept-Ranges", "bytes");
            respHeaders.put("Content-Length", String.valueOf(chunkLen));
            respHeaders.put("Cache-Control", "no-cache");
            respHeaders.put("Access-Control-Allow-Origin", ALLOWED_APP_ORIGIN);
            if (isPartial) {
                respHeaders.put("Content-Range", "bytes " + start + "-" + end + "/" + totalLen);
                return new WebResourceResponse(mimeType, null, 206, "Partial Content", respHeaders, buffered);
            }
            return new WebResourceResponse(mimeType, null, 200, "OK", respHeaders, buffered);
        } catch (Exception ignored) {
            if (afd != null) {
                try { afd.close(); } catch (Exception ignoredClose) {}
            }
            return null;
        }
    }

    /** Thread-safe stateless positional InputStream backed by pread (FileChannel.read) on AssetFileDescriptor. */
    private static final class AssetChannelRangeInputStream extends InputStream {
        private final AssetFileDescriptor afd;
        private final FileInputStream fis;
        private final FileChannel channel;
        private long position;
        private long remaining;

        AssetChannelRangeInputStream(AssetFileDescriptor afd, long startOffset, long length) {
            this.afd = afd;
            this.fis = new FileInputStream(afd.getFileDescriptor());
            this.channel = this.fis.getChannel();
            this.position = startOffset;
            this.remaining = length;
        }

        @Override
        public int read() throws IOException {
            byte[] single = new byte[1];
            int n = read(single, 0, 1);
            return n == 1 ? (single[0] & 0xFF) : -1;
        }

        @Override
        public int read(@NonNull byte[] b, int off, int len) throws IOException {
            if (remaining <= 0L) return -1;
            int toRead = (int) Math.min(len, remaining);
            ByteBuffer buf = ByteBuffer.wrap(b, off, toRead);
            int totalRead = 0;
            while (buf.hasRemaining() && remaining > 0L) {
                int n = channel.read(buf, position);
                if (n < 0) break;
                if (n == 0) continue;
                position += n;
                remaining -= n;
                totalRead += n;
            }
            return totalRead > 0 ? totalRead : -1;
        }

        @Override
        public void close() throws IOException {
            try {
                channel.close();
            } catch (Exception ignored) {
            } finally {
                try {
                    fis.close();
                } catch (Exception ignored) {
                } finally {
                    try { afd.close(); } catch (Exception ignored) {}
                }
            }
        }
    }

    private static final String KEY_EXACT_ALARM_PROMPTED = "exact_alarm_prompted_v1";
    private boolean exactAlarmDialogVisible = false;

    private void maybePromptExactAlarmOnce() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return;
        if (NotificationScheduler.canScheduleExactAlarms(this)) return;
        if (exactAlarmDialogVisible) return;
        if (NotificationHelper.prefs(this).getBoolean(KEY_EXACT_ALARM_PROMPTED, false)) return;
        exactAlarmDialogVisible = true;
        mainHandler.postDelayed(() -> {
            if (isFinishing() || isDestroyed() || NotificationScheduler.canScheduleExactAlarms(this)) {
                exactAlarmDialogVisible = false;
                return;
            }
            NotificationHelper.prefs(this).edit().putBoolean(KEY_EXACT_ALARM_PROMPTED, true).apply();
            try {
                new android.app.AlertDialog.Builder(this)
                        .setTitle("تفعيل الأذان والتنبيهات في وقتها بالثانية")
                        .setMessage("نظام أندرويد يحتاج موافقتك لتشغيل صوت الأذان وتنبيه قبل الصلاة والشروق والثلث الأخير بدون تأخير.\n\nاضغط «تفعيل الآن» ثم فعّل مفتاح السماح مرة واحدة فقط.")
                        .setPositiveButton("تفعيل الآن", (d, w) -> {
                            exactAlarmDialogVisible = false;
                            openExactAlarmSettings();
                        })
                        .setNegativeButton("لاحقًا", (d, w) -> exactAlarmDialogVisible = false)
                        .setOnDismissListener(d -> exactAlarmDialogVisible = false)
                        .show();
            } catch (Exception ignored) {
                exactAlarmDialogVisible = false;
            }
        }, 450L);
    }

    @Override
    public boolean dispatchKeyEvent(android.view.KeyEvent event) {
        int key = event.getKeyCode();
        if (key == android.view.KeyEvent.KEYCODE_VOLUME_DOWN || key == android.view.KeyEvent.KEYCODE_VOLUME_UP) {
            // The service can start or finish while this Activity stays in the foreground.
            int stream = com.ma3arasool.app.notifications.AdhanPlaybackService.getActiveVolumeStream();
            if (getVolumeControlStream() != stream) setVolumeControlStream(stream);
        }
        return super.dispatchKeyEvent(event);
    }

    @Override
    protected void onResume() {
        super.onResume();
        setVolumeControlStream(com.ma3arasool.app.notifications.AdhanPlaybackService.getActiveVolumeStream());
        if (supportBillingManager != null) {
            supportBillingManager.onResume();
        }
        sendPermissionsState();
        notifExecutor.execute(() -> NotificationScheduler.rescheduleAll(MainActivity.this));
        scheduleCoalescedWidgetsAndLockscreenRefresh();
    }

    @Override
    protected void onPause() {
        if (adhanPreviewPlayer != null) {
            adhanPreviewPlayer.pause();
        }
        super.onPause();
    }

    private boolean isTrustedAppWebViewUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.isEmpty()) return false;
        try {
            Uri uri = Uri.parse(rawUrl);
            String scheme = uri.getScheme();
            String host = uri.getHost();
            String path = uri.getPath();
            return "https".equalsIgnoreCase(scheme)
                    && "appassets.androidplatform.net".equalsIgnoreCase(host)
                    && path != null
                    && path.startsWith("/assets/www/");
        } catch (Exception ignored) {
            return false;
        }
    }

    private String sanitizeScreenExtra(Intent intent) {
        if (intent == null) return null;
        try {
            String screen = intent.getStringExtra("screen");
            if (screen == null) return null;
            String normalized = screen.trim().toLowerCase(Locale.ROOT);
            return ALLOWED_SCREENS.contains(normalized) ? normalized : null;
        } catch (Exception ignored) {
            return null;
        }
    }

    private void evaluateTrustedJs(String script) {
        if (webView == null || !isTrustedAppWebViewUrl(webView.getUrl())) return;
        webView.evaluateJavascript(script, null);
    }

    private void postBridgeMessage(JSONObject payload) {
        if (payload == null || !WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return;
        if (bridgeReplyProxy != null && webView != null && isTrustedAppWebViewUrl(webView.getUrl())) {
            try {
                bridgeReplyProxy.postMessage(payload.toString());
            } catch (Exception ignored) {}
        }
    }

    private boolean isBatteryOptimizationIgnored() {
        try {
            PowerManager pm = getSystemService(PowerManager.class);
            return pm == null || pm.isIgnoringBatteryOptimizations(getPackageName());
        } catch (Exception ignored) {
            return true;
        }
    }

    private void openBatteryOptimizationSettings() {
        runOnUiThread(() -> {
            // Open THIS app's own App Info page directly so the user immediately sees "البطارية -> غير مقيد"
            // instead of getting lost in Samsung/Android's filtered global battery optimization list.
            try {
                Intent appDetails = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                        Uri.fromParts("package", getPackageName(), null))
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(appDetails);
            } catch (Exception ignored) {
                try {
                    Intent fallback = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
                            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(fallback);
                } catch (Exception ignoredFallback) {}
            }
        });
    }

    private void sendPermissionsState() {
        try {
            JSONObject msg = new JSONObject();
            msg.put("type", "permissions");
            msg.put("locationGranted", hasLocationPermission());
            msg.put("notificationGranted", NotificationHelper.hasNotificationPermission(this));
            msg.put("exactAlarmGranted", NotificationScheduler.canScheduleExactAlarms(this));
            msg.put("batteryOptimizationIgnored", isBatteryOptimizationIgnored());
            msg.put("widgetTheme", NotificationHelper.getWidgetTheme(this));
            boolean widgetPinSupported = false;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                AppWidgetManager awm = AppWidgetManager.getInstance(this);
                widgetPinSupported = awm != null && awm.isRequestPinAppWidgetSupported();
            }
            msg.put("widgetPinSupported", widgetPinSupported);
            postBridgeMessage(msg);
        } catch (Exception ignored) {}
    }

    private void sendNotifPermissionResult(boolean granted, boolean permanentlyDenied) {
        try {
            JSONObject msg = new JSONObject();
            msg.put("type", "notifPermissionResult");
            msg.put("granted", granted);
            msg.put("permanentlyDenied", permanentlyDenied);
            postBridgeMessage(msg);
        } catch (Exception ignored) {}
        if (bridgeReplyProxy == null && webView != null) {
            webView.post(() -> evaluateTrustedJs(
                    "window.__onAndroidNotifPermissionResult && window.__onAndroidNotifPermissionResult(" + granted + ", " + permanentlyDenied + ");"
            ));
        }
    }

    private void openAppNotificationSettings() {
        runOnUiThread(() -> {
            try {
                Intent intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                        .putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName())
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(intent);
            } catch (Exception ignored) {
                try {
                    Intent fallback = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                            Uri.fromParts("package", getPackageName(), null))
                            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(fallback);
                } catch (Exception ignoredFallback) {}
            }
        });
    }

    private void openExactAlarmSettings() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return;
        runOnUiThread(() -> {
            try {
                Intent intent = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                        Uri.fromParts("package", getPackageName(), null))
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(intent);
            } catch (Exception ignored) {}
        });
    }

    private void loadInitialUrl(Intent intent) {
        String screen = sanitizeScreenExtra(intent);
        String url = (screen != null)
                ? BASE_URL + "?screen=" + Uri.encode(screen)
                : BASE_URL;
        webView.loadUrl(qaOpening == null ? url : url+"?qaIntro=1");
    }

    @Override
    protected void onNewIntent(@NonNull Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        String screen = sanitizeScreenExtra(intent);
        if (screen != null && webView != null) {
            evaluateTrustedJs("window.__navigateToScreen && window.__navigateToScreen(" + JSONObject.quote(screen) + ");");
        }
    }

    @Override
    protected void onDestroy() {
        mainHandler.removeCallbacksAndMessages(null);
        exitFullscreenVideo();
        if (adhanPreviewPlayer != null) {
            adhanPreviewPlayer.destroy();
            adhanPreviewPlayer = null;
        }
        if (supportBillingManager != null) {
            supportBillingManager.destroy();
            supportBillingManager = null;
        }
        bridgeReplyProxy = null;
        if (pendingFileCallback != null) {
            pendingFileCallback.onReceiveValue(null);
            pendingFileCallback = null;
        }
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        bgExecutor.shutdownNow();
        notifExecutor.shutdownNow();
        super.onDestroy();
    }

    private boolean hasLocationPermission() {
        return ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION)
                == PackageManager.PERMISSION_GRANTED
                || ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION)
                == PackageManager.PERMISSION_GRANTED;
    }

    @SuppressLint("MissingPermission")
    private void fetchNativeLocation() {
        LocationManager lm = getSystemService(LocationManager.class);
        if (lm == null || !LocationManagerCompat.isLocationEnabled(lm)) {
            sendNativeLocationError("disabled");
            return;
        }

        List<String> providers = new ArrayList<>();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && lm.isProviderEnabled(LocationManager.FUSED_PROVIDER)) {
            providers.add(LocationManager.FUSED_PROVIDER);
        }
        if (lm.isProviderEnabled(LocationManager.GPS_PROVIDER)) providers.add(LocationManager.GPS_PROVIDER);
        if (lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) providers.add(LocationManager.NETWORK_PROVIDER);
        if (lm.isProviderEnabled(LocationManager.PASSIVE_PROVIDER)) providers.add(LocationManager.PASSIVE_PROVIDER);

        Location bestCached = null;
        for (String provider : providers) {
            try {
                Location loc = lm.getLastKnownLocation(provider);
                if (loc != null && (bestCached == null || loc.getTime() > bestCached.getTime())) {
                    bestCached = loc;
                }
            } catch (Exception ignored) {}
        }

        if (bestCached != null && (System.currentTimeMillis() - bestCached.getTime()) < 5 * 60 * 1000L) {
            deliverNativeLocation(bestCached);
            return;
        }

        final AtomicBoolean resolved = new AtomicBoolean(false);
        final Location fallbackCached = bestCached;
        final List<CancellationSignal> signals = new ArrayList<>();
        final List<LocationListener> listeners = new ArrayList<>();

        final Runnable cleanup = () -> {
            for (CancellationSignal sig : signals) {
                try { sig.cancel(); } catch (Exception ignored) {}
            }
            for (LocationListener listener : listeners) {
                try { lm.removeUpdates(listener); } catch (Exception ignored) {}
            }
        };

        mainHandler.postDelayed(() -> {
            if (resolved.compareAndSet(false, true)) {
                cleanup.run();
                if (fallbackCached != null) deliverNativeLocation(fallbackCached);
                else sendNativeLocationError("timeout");
            }
        }, 10000);

        boolean requestedAny = false;
        for (String provider : providers) {
            if (LocationManager.PASSIVE_PROVIDER.equals(provider)) continue;
            requestedAny = true;
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    CancellationSignal signal = new CancellationSignal();
                    signals.add(signal);
                    lm.getCurrentLocation(provider, signal, getMainExecutor(), location -> {
                        if (location != null && resolved.compareAndSet(false, true)) {
                            cleanup.run();
                            deliverNativeLocation(location);
                        }
                    });
                } else {
                    LocationListener listener = new LocationListener() {
                        @Override
                        public void onLocationChanged(@NonNull Location location) {
                            if (resolved.compareAndSet(false, true)) {
                                cleanup.run();
                                deliverNativeLocation(location);
                            }
                        }
                    };
                    listeners.add(listener);
                    lm.requestSingleUpdate(provider, listener, Looper.getMainLooper());
                }
            } catch (Exception ignored) {}
        }

        if (!requestedAny) {
            if (resolved.compareAndSet(false, true)) {
                if (fallbackCached != null) deliverNativeLocation(fallbackCached);
                else sendNativeLocationError("unavailable");
            }
        }
    }

    private void deliverNativeLocation(@NonNull Location location) {
        final double lat = location.getLatitude();
        final double lon = location.getLongitude();
        bgExecutor.execute(() -> {
            String label = "";
            try {
                if (Geocoder.isPresent()) {
                    Geocoder geocoder = new Geocoder(MainActivity.this, new Locale("ar"));
                    List<Address> list = geocoder.getFromLocation(lat, lon, 1);
                    if (list != null && !list.isEmpty()) {
                        Address addr = list.get(0);
                        String city = addr.getLocality();
                        if (city == null || city.isEmpty()) city = addr.getSubAdminArea();
                        if (city == null || city.isEmpty()) city = addr.getAdminArea();
                        String country = addr.getCountryName();
                        if (city != null && !city.isEmpty() && country != null && !country.isEmpty()) {
                            label = city + " — " + country;
                        } else if (city != null && !city.isEmpty()) {
                            label = city;
                        } else if (country != null) {
                            label = country;
                        }
                    }
                }
            } catch (Exception ignored) {}

            try {
                JSONObject json = new JSONObject();
                json.put("latitude", lat);
                json.put("longitude", lon);
                if (!label.isEmpty()) json.put("label", NotificationHelper.cleanDisplayText(label, 80));
                JSONObject msg = new JSONObject();
                msg.put("type", "locationResult");
                msg.put("payload", json);
                mainHandler.post(() -> {
                    if (bridgeReplyProxy != null && webView != null && isTrustedAppWebViewUrl(webView.getUrl())) {
                        postBridgeMessage(msg);
                    } else {
                        evaluateTrustedJs("window.__onAndroidLocationResult && window.__onAndroidLocationResult(" + json + ");");
                    }
                });
            } catch (Exception ignored) {}
        });
    }

    private void sendNativeLocationError(String code) {
        try {
            JSONObject json = new JSONObject();
            json.put("error", code);
            JSONObject msg = new JSONObject();
            msg.put("type", "locationResult");
            msg.put("payload", json);
            mainHandler.post(() -> {
                if (bridgeReplyProxy != null && webView != null && isTrustedAppWebViewUrl(webView.getUrl())) {
                    postBridgeMessage(msg);
                } else {
                    evaluateTrustedJs("window.__onAndroidLocationResult && window.__onAndroidLocationResult(" + json + ");");
                }
            });
        } catch (Exception ignored) {}
    }

    private void onBridgeWebMessage(
            WebView view,
            WebMessageCompat message,
            Uri sourceOrigin,
            boolean isMainFrame,
            JavaScriptReplyProxy replyProxy
    ) {
        if (isDestroyed() || notifExecutor.isShutdown()) return;
        if (!isMainFrame || sourceOrigin == null || !ALLOWED_APP_ORIGIN.equalsIgnoreCase(sourceOrigin.toString())) {
            return;
        }
        if (view == null || !isTrustedAppWebViewUrl(view.getUrl())) {
            return;
        }
        String raw = message.getData();
        if (raw == null || raw.isEmpty() || raw.length() > MAX_BRIDGE_MSG_LEN) {
            return;
        }

        bridgeReplyProxy = replyProxy;
        final JSONObject req;
        try {
            req = new JSONObject(raw);
        } catch (Exception ignored) {
            return;
        }

        String action = req.optString("action", "");
        String requestId = req.optString("requestId", "");

        switch (action) {
            case "hello":
                sendPermissionsState();
                break;

            case "qaOpeningReady": {
                runOnUiThread(() -> {
                    if (qaOpening != null && webView != null && !isFinishing() && !isDestroyed()) {
                        qaOpening.contentReady(webView);
                        qaOpening = null;
                    }
                });
                break;
            }
            case "setBookImmersive": {
                if (!"com.ma3arasool.app".equals(getPackageName())) break;
                final boolean reading = req.optBoolean("active", false);
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed() || fullscreenView != null) return;
                    WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(
                            getWindow(), getWindow().getDecorView());
                    if (reading) {
                        bars.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                        bars.hide(WindowInsetsCompat.Type.systemBars());
                    } else {
                        bars.show(WindowInsetsCompat.Type.systemBars());
                        bars.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_DEFAULT);
                    }
                    ViewCompat.requestApplyInsets(rootContainer);
                });
                break;
            }

            case "setSystemTheme": {
                final boolean dark = "dark".equalsIgnoreCase(req.optString("theme", "dark"));
                runOnUiThread(() -> applySystemBarTheme(dark));
                break;
            }

            case "showQaLocationSettings": {
                if ("com.ma3arasool.app".equals(getPackageName())) {
                    runOnUiThread(() -> {
                        try {
                            startActivity(new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS));
                        } catch (android.content.ActivityNotFoundException | SecurityException unavailable) {
                            sendNativeLocationError("disabled");
                        }
                    });
                }
                break;
            }

            case "requestNativeLocation": {
                // If GPS is off, requesting a permission first cannot enable location.
                if ("com.ma3arasool.app".equals(getPackageName())) {
                    LocationManager manager = getSystemService(LocationManager.class);
                    if (manager == null || !LocationManagerCompat.isLocationEnabled(manager)) {
                        sendNativeLocationError("disabled");
                        break;
                    }
                }
                boolean allowPrompt = req.optBoolean("allowPrompt", false);
                runOnUiThread(() -> {
                    if (hasLocationPermission()) {
                        fetchNativeLocation();
                    } else if (allowPrompt) {
                        pendingNativeGeoRequest = true;
                        locationPermissionLauncher.launch(new String[]{
                                Manifest.permission.ACCESS_FINE_LOCATION,
                                Manifest.permission.ACCESS_COARSE_LOCATION
                        });
                    } else {
                        sendNativeLocationError("prompt_needed");
                    }
                });
                break;
            }

            case "requestNotifications":
                runOnUiThread(() -> {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                            && !NotificationHelper.hasNotificationPermission(MainActivity.this)) {
                        notifPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS);
                    } else {
                        notifExecutor.execute(() -> {
                            NotificationScheduler.rescheduleAll(MainActivity.this);
                            NotificationHelper.postPrayerLockscreenCountdown(MainActivity.this);
                        });
                        sendPermissionsState();
                        sendNotifPermissionResult(true, false);
                    }
                });
                break;

            case "openNotificationSettings":
                openAppNotificationSettings();
                break;

            case "openExactAlarmSettings":
                openExactAlarmSettings();
                break;

            case "openBatteryOptimizationSettings":
                openBatteryOptimizationSettings();
                break;

            case "setWidgetTheme": {
                final String theme = req.optString("theme", "emerald");
                notifExecutor.execute(() -> {
                    NotificationHelper.setWidgetTheme(MainActivity.this, theme);
                    sendPermissionsState();
                });
                break;
            }

            case "saveWidgetConfig": {
                final String widgetType = req.optString("widgetType", "calendar");
                final String configJson = req.optString("configJson", "");
                notifExecutor.execute(() -> {
                    com.ma3arasool.app.notifications.WidgetConfig.save(MainActivity.this, widgetType, configJson);
                });
                sendActionResult(replyProxy, requestId, true);
                break;
            }

            case "pinWidgetByType": {
                final String widgetType = req.optString("widgetType", "countdown");
                final String configJson = req.optString("configJson", "");
                if (!configJson.isEmpty()) {
                    com.ma3arasool.app.notifications.WidgetConfig.save(MainActivity.this, widgetType, configJson);
                }
                boolean ok = handlePinWidgetByType(widgetType);
                sendActionResult(replyProxy, requestId, ok);
                break;
            }

            case "stopAdhanPlayback":
                try {
                    Intent stopIntent = new Intent(this, com.ma3arasool.app.notifications.AdhanPlaybackService.class);
                    stopIntent.setAction(com.ma3arasool.app.notifications.AdhanPlaybackService.ACTION_STOP_ADHAN);
                    startService(stopIntent);
                } catch (Exception ignored) {}
                break;

            case "adhanPreviewLoad":
                if (adhanPreviewPlayer != null) {
                    adhanPreviewPlayer.load(req.optString("assetPath", ""), req.optBoolean("muted", false));
                }
                break;

            case "adhanPreviewPlay":
                if (adhanPreviewPlayer != null) {
                    adhanPreviewPlayer.play(
                            req.optString("assetPath", ""),
                            req.optLong("seekMs", -1L),
                            req.optBoolean("muted", false)
                    );
                }
                break;

            case "adhanPreviewPause":
                if (adhanPreviewPlayer != null) {
                    adhanPreviewPlayer.pause();
                }
                break;

            case "adhanPreviewSeek":
                if (adhanPreviewPlayer != null) {
                    adhanPreviewPlayer.seek(
                            req.optString("assetPath", ""),
                            req.optLong("seekMs", 0L),
                            req.optBoolean("muted", false)
                    );
                }
                break;

            case "adhanPreviewMute":
                if (adhanPreviewPlayer != null) {
                    adhanPreviewPlayer.setMuted(req.optBoolean("muted", false));
                }
                break;

            case "adhanPreviewStop":
                if (adhanPreviewPlayer != null) {
                    adhanPreviewPlayer.stop();
                }
                break;

            case "syncNotificationState": {
                final String stateJson = req.optString("stateJson", "");
                if (!stateJson.isEmpty()) {
                    notifExecutor.execute(() -> {
                        String prevRaw = NotificationHelper.prefs(MainActivity.this)
                                .getString(NotificationHelper.KEY_STATE_JSON, "");
                        JSONObject sanitized = NotificationHelper.sanitizeStateJson(MainActivity.this, stateJson);
                        String nextRaw = sanitized.toString();
                        if (nextRaw.equals(prevRaw)) {
                            return;
                        }
                        NotificationHelper.saveState(MainActivity.this, sanitized);
                        NotificationScheduler.rescheduleAll(MainActivity.this);
                        scheduleCoalescedWidgetsAndLockscreenRefresh();
                    });
                }
                break;
            }

            case "updateNextPrayer": {
                final String prayerJson = req.optString("prayerJson", "");
                notifExecutor.execute(() -> {
                    String sanitized = NotificationHelper.sanitizeNextPrayerJson(prayerJson);
                    String prevRaw = NotificationHelper.prefs(MainActivity.this)
                            .getString(NotificationHelper.KEY_NEXT_PRAYER_JSON, "");
                    if (sanitized.equals(prevRaw)) {
                        return;
                    }
                    NotificationHelper.prefs(MainActivity.this)
                            .edit()
                            .putString(NotificationHelper.KEY_NEXT_PRAYER_JSON, sanitized)
                            .commit();
                    NotificationScheduler.scheduleNextAdhanAlarm(MainActivity.this);
                    NotificationScheduler.scheduleNextPrePrayerAlarm(MainActivity.this);
                    NotificationScheduler.scheduleNextIqamaAlarm(MainActivity.this);
                    scheduleCoalescedWidgetsAndLockscreenRefresh();
                });
                break;
            }

            case "shareText": {
                String title = NotificationHelper.cleanDisplayText(req.optString("title", "مع الرسول ﷺ"), 120);
                String textRaw = req.optString("text", "");
                String text = textRaw.length() > 2000 ? textRaw.substring(0, 2000) : textRaw;
                runOnUiThread(() -> {
                    try {
                        Intent sendIntent = new Intent(Intent.ACTION_SEND);
                        sendIntent.setType("text/plain");
                        sendIntent.putExtra(Intent.EXTRA_SUBJECT, title.isEmpty() ? "مع الرسول ﷺ" : title);
                        sendIntent.putExtra(Intent.EXTRA_TEXT, text);
                        startActivity(Intent.createChooser(sendIntent, title.isEmpty() ? "مشاركة التطبيق" : title));
                    } catch (Exception ignored) {}
                });
                break;
            }

            case "openPlayStoreRate": {
                boolean ok = handleOpenPlayStoreRate();
                sendActionResult(replyProxy, requestId, ok);
                break;
            }

            case "querySupportProducts": {
                if (supportBillingManager != null) {
                    supportBillingManager.refreshProducts();
                }
                break;
            }

            case "cancelSupportPreparation": {
                if (supportBillingManager != null) supportBillingManager.cancelPreparation();
                break;
            }

            case "launchSupportPurchase": {
                final String productId = req.optString("productId", "");
                if (supportBillingManager != null) {
                    supportBillingManager.launchSupportPurchase(MainActivity.this, productId);
                }
                break;
            }

            case "sendSuggestionEmail": {
                String recipient = req.optString("recipient", "");
                String subject = req.optString("subject", "");
                String body = req.optString("body", "");
                boolean ok = handleSendSuggestionEmail(recipient, subject, body);
                sendActionResult(replyProxy, requestId, ok);
                break;
            }

            case "pinPrayerWidget": {
                boolean ok = handlePinPrayerWidget();
                sendActionResult(replyProxy, requestId, ok);
                break;
            }

            default:
                break;
        }
    }

    private boolean handlePinPrayerWidget() {
        return handlePinWidgetByType("countdown");
    }

    private boolean handlePinWidgetByType(String widgetType) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return false;
        try {
            AppWidgetManager awm = AppWidgetManager.getInstance(this);
            if (awm == null || !awm.isRequestPinAppWidgetSupported()) return false;
            Class<?> cls;
            if ("table".equalsIgnoreCase(widgetType)) {
                cls = com.ma3arasool.app.notifications.PrayerTableWidgetProvider.class;
            } else if ("date".equalsIgnoreCase(widgetType) || "calendar".equalsIgnoreCase(widgetType)) {
                cls = com.ma3arasool.app.notifications.DatePrayerWidgetProvider.class;
            } else if ("progress".equalsIgnoreCase(widgetType)) {
                cls = com.ma3arasool.app.notifications.PrayerProgressWidgetProvider.class;
            } else if ("occasions".equalsIgnoreCase(widgetType)) {
                cls = com.ma3arasool.app.notifications.OccasionsWidgetProvider.class;
            } else if ("clock".equalsIgnoreCase(widgetType)) {
                cls = com.ma3arasool.app.notifications.ClockPrayerWidgetProvider.class;
            } else if ("dhikr".equalsIgnoreCase(widgetType)) {
                cls = com.ma3arasool.app.notifications.DhikrWidgetProvider.class;
            } else {
                cls = com.ma3arasool.app.notifications.PrayerCountdownWidgetProvider.class;
            }
            ComponentName provider = new ComponentName(this, cls);
            NotificationHelper.updateAllAppWidgets(this);
            return awm.requestPinAppWidget(provider, null, null);
        } catch (Exception e) {
            return false;
        }
    }

    private void sendActionResult(JavaScriptReplyProxy replyProxy, String requestId, boolean ok) {
        if (replyProxy == null || requestId.isEmpty()) return;
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return;
        try {
            JSONObject resp = new JSONObject();
            resp.put("type", "actionResult");
            resp.put("requestId", requestId);
            resp.put("ok", ok);
            replyProxy.postMessage(resp.toString());
        } catch (Exception ignored) {}
    }

    private boolean handleOpenPlayStoreRate() {
        final String pkg = "com.ma3arasool.app";
        try {
            Intent marketIntent = new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + pkg));
            marketIntent.setPackage("com.android.vending");
            marketIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(marketIntent);
            return true;
        } catch (Exception e) {
            try {
                Intent webIntent = new Intent(Intent.ACTION_VIEW,
                        Uri.parse("https://play.google.com/store/apps/details?id=" + pkg));
                webIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(webIntent);
                return true;
            } catch (Exception ignored) {
                return false;
            }
        }
    }

    private boolean handleSendSuggestionEmail(String recipient, String subject, String body) {
        try {
            String cleanRecipient = NotificationHelper.cleanDisplayText(recipient, 160);
            if (!cleanRecipient.isEmpty() && !cleanRecipient.matches("^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}$")) {
                cleanRecipient = "";
            }
            String cleanSubject = NotificationHelper.cleanDisplayText(subject, 200);
            String cleanBody = body != null ? (body.length() > 4000 ? body.substring(0, 4000) : body) : "";
            String uri = "mailto:" + Uri.encode(cleanRecipient)
                    + "?subject=" + Uri.encode(cleanSubject)
                    + "&body=" + Uri.encode(cleanBody);
            Intent intent = new Intent(Intent.ACTION_SENDTO, Uri.parse(uri));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            try {
                startActivity(intent);
                return true;
            } catch (Exception primaryError) {
                Intent fallback = new Intent(Intent.ACTION_SEND);
                fallback.setType("message/rfc822");
                if (!cleanRecipient.isEmpty()) {
                    fallback.putExtra(Intent.EXTRA_EMAIL, new String[]{cleanRecipient});
                }
                fallback.putExtra(Intent.EXTRA_SUBJECT, cleanSubject);
                fallback.putExtra(Intent.EXTRA_TEXT, cleanBody);
                Intent chooser = Intent.createChooser(fallback, "إرسال عبر البريد");
                chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(chooser);
                return true;
            }
        } catch (Exception e) {
            return false;
        }
    }
}


