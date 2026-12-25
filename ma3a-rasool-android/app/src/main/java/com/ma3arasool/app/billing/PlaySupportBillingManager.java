package com.ma3arasool.app.billing;

import android.app.Activity;
import android.content.Context;
import android.os.Handler;
import android.os.Looper;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;

import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.ConsumeParams;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.PurchasesUpdatedListener;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryPurchasesParams;

import org.json.JSONArray;
import org.json.JSONObject;

import java.lang.ref.WeakReference;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Manages voluntary one-time consumable app support purchases through Google Play Billing (v8+).
 * Product IDs match the 6 support tiers in the Profile ("ملفي") support sheet:
 * support_tier_50, support_tier_100, support_tier_250,
 * support_tier_500, support_tier_1000, support_tier_2000.
 */
public final class PlaySupportBillingManager implements PurchasesUpdatedListener {
    public static final List<String> SUPPORT_PRODUCT_IDS = Collections.unmodifiableList(Arrays.asList(
            "support_tier_50",
            "support_tier_100",
            "support_tier_250",
            "support_tier_500",
            "support_tier_1000",
            "support_tier_2000"
    ));

    private static final Set<String> ALLOWED_PRODUCT_IDS = Collections.unmodifiableSet(
            new HashSet<>(SUPPORT_PRODUCT_IDS)
    );

    public interface EventListener {
        void onBillingEvent(JSONObject payload);
    }

    private final Context appContext;
    private final EventListener listener;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    // All mutable state is confined to the main thread. Never store tokens in the WebView.
    private final Set<String> consumingTokens = new HashSet<>();
    private final Set<String> completedTokens = new HashSet<>();
    private final Map<String, String> displayedPrices = new HashMap<>();
    private BillingClient billingClient;
    private boolean destroyed;
    private boolean connecting;
    private boolean productsRequested;
    private boolean queryingProducts;
    private boolean queryingPurchases;
    private String checkoutId;
    private WeakReference<Activity> checkoutActivity;
    private int requestGeneration;
    private final Runnable checkoutTimeout = () -> {
        if (checkoutActivity != null) failQuery("network_error");
    };

    public PlaySupportBillingManager(@NonNull Context context, @NonNull EventListener listener) {
        this.appContext = context.getApplicationContext();
        this.listener = listener;
        initClient();
    }

    private void initClient() {
        try {
            PendingPurchasesParams pendingParams = PendingPurchasesParams.newBuilder()
                    .enableOneTimeProducts()
                    .build();
            billingClient = BillingClient.newBuilder(appContext)
                    .setListener(this)
                    .enablePendingPurchases(pendingParams)
                    .enableAutoServiceReconnection()
                    .build();
        } catch (Exception ignored) {
            billingClient = null;
        }
    }

    public void onResume() {
        // Also reconnect after a cold start to finish purchases completed while the app was closed.
        connectOrQuery();
    }

    public void refreshProducts() {
        if (destroyed || queryingProducts || checkoutId != null) return;
        productsRequested = true;
        connectOrQuery();
    }

    public void launchSupportPurchase(@NonNull Activity activity, @Nullable String rawProductId) {
        if (destroyed || checkoutId != null) return;
        String id = rawProductId == null ? "" : rawProductId.trim();
        if (!ALLOWED_PRODUCT_IDS.contains(id) || !displayedPrices.containsKey(id) || queryingProducts) {
            emitPurchaseResult("product_not_configured", id);
            return;
        }
        checkoutId = id;
        checkoutActivity = new WeakReference<>(activity);
        mainHandler.postDelayed(checkoutTimeout, 15000L);
        productsRequested = true;
        connectOrQuery();
    }

    // A late Play response must not open a payment dialog after leaving the support sheet.
    public void cancelPreparation() {
        mainHandler.removeCallbacks(checkoutTimeout);
        if (checkoutActivity != null) {
            checkoutActivity = null;
            checkoutId = null;
        }
        productsRequested = false;
        queryingProducts = false;
        requestGeneration++;
    }

    private void connectOrQuery() {
        if (destroyed || connecting) return;
        if (billingClient == null) {
            failQuery("billing_unavailable");
            return;
        }
        if (billingClient.isReady()) {
            queryOutstanding();
            if (productsRequested) queryProducts();
            return;
        }
        connecting = true;
        try {
            billingClient.startConnection(new BillingClientStateListener() {
                @Override public void onBillingSetupFinished(@NonNull BillingResult result) {
                    mainHandler.post(() -> {
                        if (destroyed) return;
                        connecting = false;
                        int code = result.getResponseCode();
                        if (code != BillingClient.BillingResponseCode.OK || !billingClient.isReady()) {
                            failQuery(mapBillingCodeToReason(code));
                            return;
                        }
                        queryOutstanding();
                        if (productsRequested) queryProducts();
                    });
                }

                @Override public void onBillingServiceDisconnected() {
                    mainHandler.post(() -> {
                        if (destroyed) return;
                        connecting = false;
                        queryingPurchases = false;
                        if (productsRequested || queryingProducts) failQuery("network_error");
                    });
                }
            });
        } catch (RuntimeException e) {
            connecting = false;
            failQuery("billing_unavailable");
        }
    }

    private void failQuery(String reason) {
        if (!productsRequested && !queryingProducts) return;
        productsRequested = false;
        queryingProducts = false;
        requestGeneration++;
        displayedPrices.clear();
        emitProducts(new JSONArray(), reason);
        if (checkoutActivity != null) finishCheckout(reason, checkoutId);
    }

    private void queryProducts() {
        if (queryingProducts) return;
        productsRequested = false;
        queryingProducts = true;
        int request = ++requestGeneration;
        List<QueryProductDetailsParams.Product> products = new ArrayList<>();
        for (String id : SUPPORT_PRODUCT_IDS) {
            products.add(QueryProductDetailsParams.Product.newBuilder().setProductId(id)
                    .setProductType(BillingClient.ProductType.INAPP).build());
        }
        try {
            QueryProductDetailsParams params = QueryProductDetailsParams.newBuilder().setProductList(products).build();
            billingClient.queryProductDetailsAsync(params, (result, data) -> mainHandler.post(() -> {
                if (destroyed || request != requestGeneration) return;
                int code = result.getResponseCode();
                if (code != BillingClient.BillingResponseCode.OK || data == null) {
                    failQuery(mapBillingCodeToReason(code));
                    return;
                }
                try {
                    applyProducts(data.getProductDetailsList());
                } catch (Exception invalidResult) {
                    failQuery("error");
                }
            }));
        } catch (RuntimeException e) {
            failQuery("billing_unavailable");
        }
    }

    @Nullable
    private static ProductDetails.OneTimePurchaseOfferDetails primaryOffer(ProductDetails details) {
        List<ProductDetails.OneTimePurchaseOfferDetails> offers = details.getOneTimePurchaseOfferDetailsList();
        return offers == null || offers.isEmpty() ? details.getOneTimePurchaseOfferDetails() : offers.get(0);
    }

    private void applyProducts(List<ProductDetails> products) throws org.json.JSONException {
        // Re-query at checkout. Use exactly the offer that supplied the price, never stale ProductDetails.
        String oldPrice = displayedPrices.get(checkoutId);
        displayedPrices.clear();
        JSONArray items = new JSONArray();
        ProductDetails selected = null;
        ProductDetails.OneTimePurchaseOfferDetails selectedOffer = null;
        for (ProductDetails product : products) {
            String id = product.getProductId();
            if (!ALLOWED_PRODUCT_IDS.contains(id) || !BillingClient.ProductType.INAPP.equals(product.getProductType())) continue;
            ProductDetails.OneTimePurchaseOfferDetails offer = primaryOffer(product);
            if (offer == null || offer.getFormattedPrice().trim().isEmpty()) continue;
            displayedPrices.put(id, offer.getFormattedPrice());
            items.put(new JSONObject().put("productId", id).put("formattedPrice", offer.getFormattedPrice())
                    .put("currencyCode", offer.getPriceCurrencyCode()).put("priceAmountMicros", offer.getPriceAmountMicros()));
            if (id.equals(checkoutId)) {
                selected = product;
                selectedOffer = offer;
            }
        }
        queryingProducts = false;
        emitProducts(items, items.length() == 0 ? "product_not_configured" : "");
        if (checkoutActivity == null) return;
        mainHandler.removeCallbacks(checkoutTimeout);
        Activity activity = checkoutActivity.get();
        checkoutActivity = null;
        if (selected == null || selectedOffer == null) {
            finishCheckout("product_not_configured", checkoutId);
        } else if (!selectedOffer.getFormattedPrice().equals(oldPrice)) {
            finishCheckout("price_changed", checkoutId);
        } else if (activity == null || activity.isFinishing() || activity.isDestroyed()
                || (activity instanceof androidx.lifecycle.LifecycleOwner
                && !((androidx.lifecycle.LifecycleOwner) activity).getLifecycle().getCurrentState()
                .isAtLeast(androidx.lifecycle.Lifecycle.State.RESUMED))) {
            finishCheckout("canceled", checkoutId);
        } else {
            launchFlow(activity, selected, selectedOffer.getOfferToken());
        }
    }

    private void launchFlow(Activity activity, ProductDetails details, @Nullable String offerToken) {
        try {
            BillingFlowParams.ProductDetailsParams.Builder item =
                    BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(details);
            if (offerToken != null && !offerToken.isEmpty()) item.setOfferToken(offerToken);
            BillingFlowParams params = BillingFlowParams.newBuilder()
                    .setProductDetailsParamsList(Collections.singletonList(item.build())).build();
            int code = billingClient.launchBillingFlow(activity, params).getResponseCode();
            if (code != BillingClient.BillingResponseCode.OK) handleFailure(code);
        } catch (RuntimeException e) {
            finishCheckout("error", checkoutId);
        }
    }

    private void handleFailure(int code) {
        if (code == BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED) {
            finishCheckout("retrying_owned", checkoutId);
            queryOutstanding();
        } else {
            finishCheckout(mapBillingCodeToReason(code), checkoutId);
        }
    }

    @Override
    public void onPurchasesUpdated(@NonNull BillingResult result, @Nullable List<Purchase> purchases) {
        mainHandler.post(() -> {
            if (destroyed) return;
            int code = result.getResponseCode();
            if (code != BillingClient.BillingResponseCode.OK || purchases == null || purchases.isEmpty()) {
                handleFailure(code);
                return;
            }
            for (Purchase purchase : purchases) handlePurchase(purchase, true);
        });
    }

    private void queryOutstanding() {
        if (destroyed || queryingPurchases || billingClient == null || !billingClient.isReady()) return;
        queryingPurchases = true;
        try {
            QueryPurchasesParams params = QueryPurchasesParams.newBuilder()
                    .setProductType(BillingClient.ProductType.INAPP).build();
            billingClient.queryPurchasesAsync(params, (result, purchases) -> mainHandler.post(() -> {
                if (destroyed) return;
                queryingPurchases = false;
                if (result.getResponseCode() == BillingClient.BillingResponseCode.OK && purchases != null) {
                    for (Purchase purchase : purchases) handlePurchase(purchase, false);
                }
            }));
        } catch (RuntimeException ignored) {
            queryingPurchases = false;
        }
    }

    private void handlePurchase(@Nullable Purchase purchase, boolean fromUi) {
        if (purchase == null || purchase.getProducts() == null || purchase.getProducts().size() != 1
                || !appContext.getPackageName().equals(purchase.getPackageName())
                || !ALLOWED_PRODUCT_IDS.contains(purchase.getProducts().get(0))) {
            if (fromUi) finishCheckout("error", checkoutId);
            return;
        }
        String id = purchase.getProducts().get(0);
        if (purchase.getPurchaseState() == Purchase.PurchaseState.PENDING) {
            if (fromUi || id.equals(checkoutId)) finishCheckout("pending", id);
            return;
        }
        String token = purchase.getPurchaseToken();
        if (purchase.getPurchaseState() != Purchase.PurchaseState.PURCHASED || token == null || token.isEmpty()) {
            if (fromUi) finishCheckout("error", id);
            return;
        }
        if (completedTokens.contains(token) || !consumingTokens.add(token)) return;
        if (id.equals(checkoutId) && checkoutActivity != null) {
            // A previous payment arrived during price validation. Never open a second purchase.
            cancelPreparation();
            emitPurchaseResult("processing", id);
        }
        try {
            ConsumeParams params = ConsumeParams.newBuilder().setPurchaseToken(token).build();
            billingClient.consumeAsync(params, (result, returnedToken) -> mainHandler.post(() -> {
                if (destroyed) return;
                consumingTokens.remove(token);
                if (result.getResponseCode() == BillingClient.BillingResponseCode.OK && token.equals(returnedToken)) {
                    completedTokens.add(token);
                    finishCheckout("purchased", id);
                } else {
                    // Do not report success or prompt for another payment. Retry on the next resume.
                    finishCheckout("processing", id);
                }
            }));
        } catch (RuntimeException e) {
            consumingTokens.remove(token);
            finishCheckout("processing", id);
        }
    }

    private void finishCheckout(String status, @Nullable String id) {
        if (checkoutId != null && checkoutId.equals(id)) {
            if (checkoutActivity != null) cancelPreparation();
            checkoutId = null;
            checkoutActivity = null;
        }
        emitPurchaseResult(status, id);
    }

    private void emitProducts(JSONArray products, String error) {
        try {
            listener.onBillingEvent(new JSONObject().put("type", "billingProducts")
                    .put("ready", products.length() > 0).put("products", products).put("error", error));
        } catch (org.json.JSONException ignored) {}
    }

    private void emitPurchaseResult(String status, @Nullable String id) {
        try {
            listener.onBillingEvent(new JSONObject().put("type", "billingResult")
                    .put("status", status).put("productId", id == null ? "" : id));
        } catch (org.json.JSONException ignored) {}
    }

    private static String mapBillingCodeToReason(int code) {
        switch (code) {
            case BillingClient.BillingResponseCode.USER_CANCELED:
                return "canceled";
            case BillingClient.BillingResponseCode.ITEM_UNAVAILABLE:
                return "product_not_configured";
            case BillingClient.BillingResponseCode.BILLING_UNAVAILABLE:
            case BillingClient.BillingResponseCode.FEATURE_NOT_SUPPORTED:
                return "billing_unavailable";
            case BillingClient.BillingResponseCode.NETWORK_ERROR:
            case BillingClient.BillingResponseCode.SERVICE_UNAVAILABLE:
            case BillingClient.BillingResponseCode.SERVICE_DISCONNECTED:
                return "network_error";
            default:
                return "error";
        }
    }

    public void destroy() {
        destroyed = true;
        cancelPreparation();
        checkoutId = null;
        mainHandler.removeCallbacksAndMessages(null);
        if (billingClient != null) {
            try {
                billingClient.endConnection();
            } catch (Exception ignored) {}
            billingClient = null;
        }
    }
}
