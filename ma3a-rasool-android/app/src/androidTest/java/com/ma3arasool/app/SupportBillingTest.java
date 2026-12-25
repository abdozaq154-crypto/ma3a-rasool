package com.ma3arasool.app;

import static org.junit.Assert.*;

import android.app.Instrumentation;
import android.content.Context;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewCompat;

import com.ma3arasool.app.billing.PlaySupportBillingManager;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;

import java.util.Collections;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

@RunWith(AndroidJUnit4.class)
public class SupportBillingTest {
    private final Instrumentation instrumentation = InstrumentationRegistry.getInstrumentation();
    private final Context context = instrumentation.getTargetContext();
    private WebView webView;

    private String js(String expression) throws Exception {
        LinkedBlockingQueue<String> result = new LinkedBlockingQueue<>();
        instrumentation.runOnMainSync(() -> webView.evaluateJavascript(
                "(() => {" + expression + "})()", result::offer));
        String value = result.poll(5, TimeUnit.SECONDS);
        assertNotNull("No WebView response", value);
        return value;
    }

    private void await(String predicate) throws Exception {
        for (int i = 0; i < 120; i++) {
            if ("true".equals(js("return Boolean(" + predicate + ");"))) return;
            Thread.sleep(100L);
        }
        fail("WebView condition timed out: " + predicate);
    }

    private static WebView findWebView(View view) {
        if (view instanceof WebView) return (WebView) view;
        if (view instanceof ViewGroup) {
            ViewGroup group = (ViewGroup) view;
            for (int i = 0; i < group.getChildCount(); i++) {
                WebView found = findWebView(group.getChildAt(i));
                if (found != null) return found;
            }
        }
        return null;
    }

    @Test public void testDevBridgeQueriesStoreWithoutPurchasing() throws Exception {
        assertTrue(context.getPackageName().endsWith(".dev"));
        Instrumentation.ActivityMonitor monitor = instrumentation.addMonitor(MainActivity.class.getName(), null, false);
        context.startActivity(new android.content.Intent(context, MainActivity.class)
                .addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK));
        android.app.Activity activity = instrumentation.waitForMonitorWithTimeout(monitor, 8000);
        assertNotNull("Development activity did not start", activity);
        try {
            instrumentation.runOnMainSync(() -> webView = findWebView(activity.getWindow().getDecorView()));
            assertNotNull(webView);
            await("typeof window.__onAndroidBillingProducts === 'function'");
            assertEquals("true", js("return !document.querySelector('[data-adhan-silent],.adhan-silent-card')"
                    + " && !document.getElementById('adhan-volume-hint').hidden;"));
            js("const report = window.__onAndroidBillingProducts;"
                    + "window.__onAndroidBillingProducts = m => { window.testStoreReply = m; report(m); };"
                    + "document.querySelector('[data-open-info=support]').click();");
            await("window.testStoreReply && Array.isArray(window.testStoreReply.products)");
            assertEquals("true", js("return document.getElementById('support-continue-btn').disabled"
                    + " || document.getElementById('support-continue-btn').textContent === 'إعادة المحاولة';"));
            assertEquals("true", js("return document.querySelectorAll('[data-support-tier]').length"
                    + " === window.testStoreReply.products.length;"));
        } finally {
            instrumentation.runOnMainSync(activity::finish);
        }
    }

    @Test public void testSupportSheetWithSimulatedPlayResponses() throws Exception {
        // Separate WebView. No link to the actual billing client, even when testing repeated taps.
        LinkedBlockingQueue<String> requests = new LinkedBlockingQueue<>();
        instrumentation.runOnMainSync(() -> {
            WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                    .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(context)).build();
            webView = new WebView(context);
            webView.getSettings().setJavaScriptEnabled(true);
            webView.getSettings().setDomStorageEnabled(true);
            webView.setWebViewClient(new WebViewClient() {
                @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                    return loader.shouldInterceptRequest(request.getUrl());
                }
            });
            WebViewCompat.addWebMessageListener(webView, "AndroidNativeBridge",
                    Collections.singleton("https://appassets.androidplatform.net"),
                    (view, message, origin, top, proxy) -> {
                        if (top && message.getData() != null && message.getData().contains("Support"))
                            requests.offer(message.getData());
                    });
            webView.loadUrl("https://appassets.androidplatform.net/assets/www/index.html");
        });
        try {
            await("typeof window.__onAndroidBillingResult === 'function'");
            js("document.querySelector('[data-open-info=support]').click();");
            assertEquals("querySupportProducts", new JSONObject(requests.poll(3, TimeUnit.SECONDS)).getString("action"));
            String next = "document.getElementById('support-continue-btn')";
            String note = "document.getElementById('support-tier-note').textContent";
            assertEquals("true", js("return " + next + ".disabled && !document.querySelector('[data-support-tier]');"));
            JSONArray offers = new JSONArray();
            for (String id : PlaySupportBillingManager.SUPPORT_PRODUCT_IDS) {
                offers.put(new JSONObject().put("productId", id).put("formattedPrice", "USD " + offers.length() + ".50"));
            }
            String simulatePrices = "window.__onAndroidBillingProducts({ready:true, products:" + offers + "});";
            js(simulatePrices);
            assertEquals("6", js("return document.querySelectorAll('[data-support-tier]').length;"));
            assertEquals("true", js("return " + next + ".disabled;"));
            js("document.querySelector('[data-support-tier=support_tier_250]').click();");
            assertEquals("true", js("return " + next + ".textContent.includes('USD 2.50');"));
            js(next + ".click();" + next + ".click();");
            JSONObject launch = new JSONObject(requests.poll(3, TimeUnit.SECONDS));
            assertEquals("launchSupportPurchase", launch.getString("action"));
            assertEquals("support_tier_250", launch.getString("productId"));
            assertNull("Repeated tap must not submit twice", requests.poll(250, TimeUnit.MILLISECONDS));
            js("window.__onAndroidBillingResult({status:'canceled'});");
            assertEquals("true", js("return !" + next + ".disabled && " + note + ".includes('أُلغيت');"));
            for (String status : new String[]{"pending", "processing", "retrying_owned", "price_changed"}) {
                js(simulatePrices + "window.__onAndroidBillingResult({status:'" + status + "',productId:'support_tier_250'});");
                assertEquals("true", js("return " + next + ".disabled && !" + note + ".includes('بنجاح');"));
            }
            js("window.__onAndroidBillingResult({status:'purchased',productId:'support_tier_250'});");
            assertEquals("true", js("return " + note + ".includes('بنجاح');"));
            js("window.__onAndroidBillingProducts({ready:true,products:[{productId:'support_tier_50',formattedPrice:'€4'},"
                    + "{productId:'unknown',formattedPrice:'€7'}]});");
            assertEquals("1", js("return document.querySelectorAll('[data-support-tier]').length;"));
            js("window.__onAndroidBillingProducts({ready:false,products:[],error:'network_error'});");
            assertEquals("true", js("return !document.querySelector('[data-support-tier]') && "
                    + next + ".textContent === 'إعادة المحاولة';"));
        } finally {
            instrumentation.runOnMainSync(() -> webView.destroy());
        }
    }
}
