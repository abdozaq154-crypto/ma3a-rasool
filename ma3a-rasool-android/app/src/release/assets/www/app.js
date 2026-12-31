(() => {
  "use strict";

  const nativeBridge = (() => {
    const rawBridge = window.AndroidNativeBridge;
    const supported = Boolean(rawBridge && typeof rawBridge.postMessage === "function");
    const cachedPerms = {
      locationGranted: false,
      notificationGranted: null,
      exactAlarmGranted: true,
      batteryOptimizationIgnored: true,
      widgetTheme: "emerald",
      widgetPinSupported: false,
      initialized: false,
    };
    const pendingActions = new Map();
    let seq = 0;

    function send(payload) {
      if (!supported) return false;
      try {
        rawBridge.postMessage(JSON.stringify(payload));
        return true;
      } catch {
        return false;
      }
    }

    function sendRequest(action, extra = {}, timeoutMs = 4000) {
      if (!supported) return Promise.resolve(false);
      return new Promise((resolve) => {
        const requestId = `req_${++seq}_${Date.now()}`;
        const timer = window.setTimeout(() => {
          pendingActions.delete(requestId);
          resolve(false);
        }, timeoutMs);
        pendingActions.set(requestId, (ok) => {
          window.clearTimeout(timer);
          resolve(Boolean(ok));
        });
        if (!send({ action, requestId, ...extra })) {
          window.clearTimeout(timer);
          pendingActions.delete(requestId);
          resolve(false);
        }
      });
    }

    function init() {
      if (!supported || cachedPerms.initialized) return;
      if (typeof rawBridge.addEventListener === "function") {
        rawBridge.addEventListener("message", (event) => {
          let msg;
          try {
            msg = typeof event.data === "string" ? JSON.parse(event.data) : event.data;
          } catch {
            return;
          }
          if (!msg || typeof msg !== "object") return;
          if (msg.type === "permissions") {
            const firstSync = !cachedPerms.initialized;
            cachedPerms.locationGranted = Boolean(msg.locationGranted);
            cachedPerms.notificationGranted = Boolean(msg.notificationGranted);
            if (typeof msg.exactAlarmGranted === "boolean") {
              cachedPerms.exactAlarmGranted = msg.exactAlarmGranted;
            }
            if (typeof msg.batteryOptimizationIgnored === "boolean") {
              cachedPerms.batteryOptimizationIgnored = msg.batteryOptimizationIgnored;
            }
            if (typeof msg.widgetTheme === "string" && msg.widgetTheme) {
              cachedPerms.widgetTheme = msg.widgetTheme;
            }
            if (typeof msg.widgetPinSupported === "boolean") {
              cachedPerms.widgetPinSupported = msg.widgetPinSupported;
            }
            cachedPerms.initialized = true;
            if (typeof restoreNotificationOnboarding === "function") restoreNotificationOnboarding();
            if (typeof restoreReminderSettings === "function") restoreReminderSettings();
            if (typeof updateSeerahNudgeUi === "function") updateSeerahNudgeUi();
            if (typeof updateAdhanExactAlarmUi === "function") updateAdhanExactAlarmUi();
            if (typeof updateReminderExactAlarmUi === "function") updateReminderExactAlarmUi();
            if (typeof syncPrePrayerAlertsUi === "function") syncPrePrayerAlertsUi();
            if (typeof syncWidgetStudioUi === "function") syncWidgetStudioUi();
            if (typeof syncLockscreenCountdown === "function") syncLockscreenCountdown();
            if (firstSync && cachedPerms.locationGranted && typeof prayerLocation !== "undefined" && !prayerLocation) {
              requestPrayerLocation?.(true);
            }
          } else if (msg.type === "locationResult") {
            window.__onAndroidLocationResult?.(msg.payload);
          } else if (msg.type === "notifPermissionResult") {
            cachedPerms.notificationGranted = Boolean(msg.granted);
            window.__onAndroidNotifPermissionResult?.(Boolean(msg.granted), Boolean(msg.permanentlyDenied));
          } else if (msg.type === "adhanPreviewState") {
            window.__onAndroidAdhanPreviewState?.(msg);
          } else if (msg.type === "billingProducts") {
            window.__onAndroidBillingProducts?.(msg);
          } else if (msg.type === "billingResult") {
            window.__onAndroidBillingResult?.(msg);
          } else if (msg.type === "actionResult" && msg.requestId) {
            const cb = pendingActions.get(msg.requestId);
            if (cb) {
              pendingActions.delete(msg.requestId);
              cb(Boolean(msg.ok));
            }
          }
        });
      }
      send({ action: "hello" });
    }

    return {
      init,
      isAvailable: () => supported,
      hasNotificationPermission: () => cachedPerms.notificationGranted,
      setNotificationPermission: granted => { cachedPerms.notificationGranted = Boolean(granted); },
      hasLocationPermission: () => cachedPerms.locationGranted,
      hasExactAlarmPermission: () => cachedPerms.exactAlarmGranted,
      isBatteryOptimizationIgnored: () => Boolean(cachedPerms.batteryOptimizationIgnored),
      getWidgetTheme: () => cachedPerms.widgetTheme || "emerald",
      isWidgetPinSupported: () => Boolean(cachedPerms.widgetPinSupported),
      pinPrayerWidget: () => sendRequest("pinPrayerWidget"),
      pinWidgetByType: (widgetType, configJson = "") => sendRequest("pinWidgetByType", { widgetType, configJson }),
      saveWidgetConfig: (widgetType, configJson) => sendRequest("saveWidgetConfig", { widgetType, configJson }),
      setWidgetTheme: (theme) => { cachedPerms.widgetTheme = theme; return send({ action: "setWidgetTheme", theme }); },
      openBatteryOptimizationSettings: () => send({ action: "openBatteryOptimizationSettings" }),
      requestNativeLocation: (allowPrompt) => send({ action: "requestNativeLocation", allowPrompt: Boolean(allowPrompt) }),
      requestNotifications: () => send({ action: "requestNotifications" }),
      openNotificationSettings: () => send({ action: "openNotificationSettings" }),
      openExactAlarmSettings: () => send({ action: "openExactAlarmSettings" }),
      stopAdhanPlayback: () => send({ action: "stopAdhanPlayback" }),
      adhanPreviewLoad: (assetPath, muted) => send({ action: "adhanPreviewLoad", assetPath, muted: Boolean(muted) }),
      adhanPreviewPlay: (assetPath, seekMs, muted) => send({ action: "adhanPreviewPlay", assetPath, seekMs: typeof seekMs === "number" ? seekMs : -1, muted: Boolean(muted) }),
      adhanPreviewPause: () => send({ action: "adhanPreviewPause" }),
      adhanPreviewSeek: (assetPath, seekMs, muted) => send({ action: "adhanPreviewSeek", assetPath, seekMs: Math.max(0, Math.round(seekMs || 0)), muted: Boolean(muted) }),
      adhanPreviewMute: (muted) => send({ action: "adhanPreviewMute", muted: Boolean(muted) }),
      adhanPreviewStop: () => send({ action: "adhanPreviewStop" }),
      syncNotificationState: (stateJson) => send({ action: "syncNotificationState", stateJson }),
      updateNextPrayer: (prayerJson) => send({ action: "updateNextPrayer", prayerJson }),
      shareText: (title, text) => send({ action: "shareText", title, text }),
      openPlayStoreRate: () => sendRequest("openPlayStoreRate"),
      querySupportProducts: () => send({ action: "querySupportProducts" }),
      cancelSupportPreparation: () => send({ action: "cancelSupportPreparation" }),
      launchSupportPurchase: (productId) => send({ action: "launchSupportPurchase", productId }),
      openingReady: () => send({action:"qaOpeningReady"}),
      setBookImmersive: (active) => send({action:"setBookImmersive", active}),
      setSystemTheme: (theme) => send({ action: "setSystemTheme", theme: theme === "dark" ? "dark" : "light" }),
      sendSuggestionEmail: (recipient, subject, body) => sendRequest("sendSuggestionEmail", { recipient, subject, body }),
    };
  })();

  const SUPPORT_EMAIL = "abdozaq3@gmail.com";

  const STORAGE_KEY = "ma3a-rasool:v1";
  const GOAL = 33;
  const TASBEEH_DHIKR = [
    { key: "salawat", text: "اللهم صلِّ وسلم على نبينا محمد" },
    { key: "tasbih", text: "سبحان الله" },
    { key: "hamd", text: "الحمد لله" },
    { key: "tahleel", text: "لا إله إلا الله" },
    { key: "takbeer", text: "الله أكبر" },
    { key: "hawqala", text: "لا حول ولا قوة إلا بالله" },
    { key: "subhanBihamdih", text: "سبحان الله وبحمده" },
    { key: "subhanAdheem", text: "سبحان الله وبحمده، سبحان الله العظيم" },
    { key: "baqiyat", text: "سبحان الله، والحمد لله، ولا إله إلا الله، والله أكبر" },
    { key: "tawheed100", text: "لا إله إلا الله وحده لا شريك له، له الملك وله الحمد، وهو على كل شيء قدير" },
    { key: "istighfar", text: "أستغفر الله وأتوب إليه" },
    { key: "istighfarHayy", text: "أستغفر الله العظيم الذي لا إله إلا هو الحي القيوم وأتوب إليه" },
    { key: "salawatIbrahim", text: "اللهم صلِّ على محمد وعلى آل محمد، كما صليت على إبراهيم وعلى آل إبراهيم، إنك حميد مجيد" },
    { key: "adaadKhalqih", text: "سبحان الله وبحمده، عدد خلقه، ورضا نفسه، وزنة عرشه، ومداد كلماته" },
    { key: "yunusDua", text: "لا إله إلا أنت سبحانك إني كنت من الظالمين" },
  ];
  const QURAN_DUAS = [
    { text: "رَبَّنَا تَقَبَّلْ مِنَّا إِنَّكَ أَنْتَ السَّمِيعُ الْعَلِيمُ ✦ رَبَّنَا وَاجْعَلْنَا مُسْلِمَيْنِ لَكَ وَمِنْ ذُرِّيَّتِنَا أُمَّةً مُسْلِمَةً لَكَ وَأَرِنَا مَنَاسِكَنَا وَتُبْ عَلَيْنَا إِنَّكَ أَنْتَ التَّوَّابُ الرَّحِيمُ", surah: "البقرة", reference: "١٢٧–١٢٨", url: "https://quran.com/2/127-128" },
    { text: "رَبَّنَا آتِنَا فِي الدُّنْيَا حَسَنَةً وَفِي الْآخِرَةِ حَسَنَةً وَقِنَا عَذَابَ النَّارِ", surah: "البقرة", reference: "٢٠١", url: "https://quran.com/2/201" },
    { text: "سَمِعْنَا وَأَطَعْنَا غُفْرَانَكَ رَبَّنَا وَإِلَيْكَ الْمَصِيرُ", surah: "البقرة", reference: "٢٨٥", url: "https://quran.com/2/285" },
    { text: "رَبَّنَا لَا تُؤَاخِذْنَا إِنْ نَسِينَا أَوْ أَخْطَأْنَا ✦ رَبَّنَا وَلَا تَحْمِلْ عَلَيْنَا إِصْرًا كَمَا حَمَلْتَهُ عَلَى الَّذِينَ مِنْ قَبْلِنَا ✦ رَبَّنَا وَلَا تُحَمِّلْنَا مَا لَا طَاقَةَ لَنَا بِهِ وَاعْفُ عَنَّا وَاغْفِرْ لَنَا وَارْحَمْنَا أَنْتَ مَوْلَانَا فَانْصُرْنَا عَلَى الْقَوْمِ الْكَافِرِينَ", surah: "البقرة", reference: "٢٨٦", url: "https://quran.com/2/286" },
    { text: "رَبَّنَا لَا تُزِغْ قُلُوبَنَا بَعْدَ إِذْ هَدَيْتَنَا وَهَبْ لَنَا مِنْ لَدُنْكَ رَحْمَةً إِنَّكَ أَنْتَ الْوَهَّابُ", surah: "آل عمران", reference: "٨", url: "https://quran.com/3/8" },
    { text: "رَبَّنَا إِنَّنَا آمَنَّا فَاغْفِرْ لَنَا ذُنُوبَنَا وَقِنَا عَذَابَ النَّارِ", surah: "آل عمران", reference: "١٦", url: "https://quran.com/3/16" },
    { text: "رَبِّ هَبْ لِي مِنْ لَدُنْكَ ذُرِّيَّةً طَيِّبَةً إِنَّكَ سَمِيعُ الدُّعَاءِ", surah: "آل عمران", reference: "٣٨", url: "https://quran.com/3/38" },
    { text: "رَبَّنَا آمَنَّا بِمَا أَنْزَلْتَ وَاتَّبَعْنَا الرَّسُولَ فَاكْتُبْنَا مَعَ الشَّاهِدِينَ", surah: "آل عمران", reference: "٥٣", url: "https://quran.com/3/53" },
    { text: "رَبَّنَا اغْفِرْ لَنَا ذُنُوبَنَا وَإِسْرَافَنَا فِي أَمْرِنَا وَثَبِّتْ أَقْدَامَنَا وَانْصُرْنَا عَلَى الْقَوْمِ الْكَافِرِينَ", surah: "آل عمران", reference: "١٤٧", url: "https://quran.com/3/147" },
    { text: "رَبَّنَا مَا خَلَقْتَ هَذَا بَاطِلًا سُبْحَانَكَ فَقِنَا عَذَابَ النَّارِ ✦ رَبَّنَا إِنَّكَ مَنْ تُدْخِلِ النَّارَ فَقَدْ أَخْزَيْتَهُ وَمَا لِلظَّالِمِينَ مِنْ أَنْصَارٍ ✦ رَبَّنَا إِنَّنَا سَمِعْنَا مُنَادِيًا يُنَادِي لِلْإِيمَانِ أَنْ آمِنُوا بِرَبِّكُمْ فَآمَنَّا رَبَّنَا فَاغْفِرْ لَنَا ذُنُوبَنَا وَكَفِّرْ عَنَّا سَيِّئَاتِنَا وَتَوَفَّنَا مَعَ الْأَبْرَارِ ✦ رَبَّنَا وَآتِنَا مَا وَعَدْتَنَا عَلَى رُسُلِكَ وَلَا تُخْزِنَا يَوْمَ الْقِيَامَةِ إِنَّكَ لَا تُخْلِفُ الْمِيعَادَ", surah: "آل عمران", reference: "١٩١–١٩٤", url: "https://quran.com/3/191-194" },
    { text: "رَبَّنَا آمَنَّا فَاكْتُبْنَا مَعَ الشَّاهِدِينَ", surah: "المائدة", reference: "٨٣", url: "https://quran.com/5/83" },
    { text: "رَبَّنَا ظَلَمْنَا أَنْفُسَنَا وَإِنْ لَمْ تَغْفِرْ لَنَا وَتَرْحَمْنَا لَنَكُونَنَّ مِنَ الْخَاسِرِينَ", surah: "الأعراف", reference: "٢٣", url: "https://quran.com/7/23" },
    { text: "رَبَّنَا لَا تَجْعَلْنَا مَعَ الْقَوْمِ الظَّالِمِينَ", surah: "الأعراف", reference: "٤٧", url: "https://quran.com/7/47" },
    { text: "حَسْبِيَ اللَّهُ لَا إِلَهَ إِلَّا هُوَ عَلَيْهِ تَوَكَّلْتُ وَهُوَ رَبُّ الْعَرْشِ الْعَظِيمِ", surah: "التوبة", reference: "١٢٩", url: "https://quran.com/9/129" },
    { text: "رَبَّنَا لَا تَجْعَلْنَا فِتْنَةً لِلْقَوْمِ الظَّالِمِينَ ✦ وَنَجِّنَا بِرَحْمَتِكَ مِنَ الْقَوْمِ الْكَافِرِينَ", surah: "يونس", reference: "٨٥–٨٦", url: "https://quran.com/10/85-86" },
    { text: "رَبِّ إِنِّي أَعُوذُ بِكَ أَنْ أَسْأَلَكَ مَا لَيْسَ لِي بِهِ عِلْمٌ وَإِلَّا تَغْفِرْ لِي وَتَرْحَمْنِي أَكُنْ مِنَ الْخَاسِرِينَ", surah: "هود", reference: "٤٧", url: "https://quran.com/11/47" },
    { text: "رَبِّ اجْعَلْ هَذَا الْبَلَدَ آمِنًا وَاجْنُبْنِي وَبَنِيَّ أَنْ نَعْبُدَ الْأَصْنَامَ", surah: "إبراهيم", reference: "٣٥", url: "https://quran.com/14/35" },
    { text: "رَبِّ اجْعَلْنِي مُقِيمَ الصَّلَاةِ وَمِنْ ذُرِّيَّتِي رَبَّنَا وَتَقَبَّلْ دُعَاءِ", surah: "إبراهيم", reference: "٤٠", url: "https://quran.com/14/40" },
    { text: "رَبَّنَا اغْفِرْ لِي وَلِوَالِدَيَّ وَلِلْمُؤْمِنِينَ يَوْمَ يَقُومُ الْحِسَابُ", surah: "إبراهيم", reference: "٤١", url: "https://quran.com/14/41" },
    { text: "رَبَّنَا آتِنَا مِنْ لَدُنْكَ رَحْمَةً وَهَيِّئْ لَنَا مِنْ أَمْرِنَا رَشَدًا", surah: "الكهف", reference: "١٠", url: "https://quran.com/18/10" },
    { text: "رَبِّ اشْرَحْ لِي صَدْرِي ✦ وَيَسِّرْ لِي أَمْرِي ✦ وَاحْلُلْ عُقْدَةً مِنْ لِسَانِي ✦ يَفْقَهُوا قَوْلِي", surah: "طه", reference: "٢٥–٢٨", url: "https://quran.com/20/25-28" },
    { text: "رَبِّ زِدْنِي عِلْمًا", surah: "طه", reference: "١١٤", url: "https://quran.com/20/114" },
    { text: "لَا إِلَهَ إِلَّا أَنْتَ سُبْحَانَكَ إِنِّي كُنْتُ مِنَ الظَّالِمِينَ", surah: "الأنبياء", reference: "٨٧", url: "https://quran.com/21/87" },
    { text: "رَبِّ لَا تَذَرْنِي فَرْدًا وَأَنْتَ خَيْرُ الْوَارِثِينَ", surah: "الأنبياء", reference: "٨٩", url: "https://quran.com/21/89" },
    { text: "رَبِّ أَعُوذُ بِكَ مِنْ هَمَزَاتِ الشَّيَاطِينِ ✦ وَأَعُوذُ بِكَ رَبِّ أَنْ يَحْضُرُونِ", surah: "المؤمنون", reference: "٩٧–٩٨", url: "https://quran.com/23/97-98" },
    { text: "رَبَّنَا آمَنَّا فَاغْفِرْ لَنَا وَارْحَمْنَا وَأَنْتَ خَيْرُ الرَّاحِمِينَ", surah: "المؤمنون", reference: "١٠٩", url: "https://quran.com/23/109" },
    { text: "رَبِّ اغْفِرْ وَارْحَمْ وَأَنْتَ خَيْرُ الرَّاحِمِينَ", surah: "المؤمنون", reference: "١١٨", url: "https://quran.com/23/118" },
    { text: "رَبَّنَا اصْرِفْ عَنَّا عَذَابَ جَهَنَّمَ إِنَّ عَذَابَهَا كَانَ غَرَامًا ✦ إِنَّهَا سَاءَتْ مُسْتَقَرًّا وَمُقَامًا", surah: "الفرقان", reference: "٦٥–٦٦", url: "https://quran.com/25/65-66" },
    { text: "رَبَّنَا هَبْ لَنَا مِنْ أَزْوَاجِنَا وَذُرِّيَّاتِنَا قُرَّةَ أَعْيُنٍ وَاجْعَلْنَا لِلْمُتَّقِينَ إِمَامًا", surah: "الفرقان", reference: "٧٤", url: "https://quran.com/25/74" },
    { text: "رَبِّ هَبْ لِي حُكْمًا وَأَلْحِقْنِي بِالصَّالِحِينَ ✦ وَاجْعَلْ لِي لِسَانَ صِدْقٍ فِي الْآخِرِينَ ✦ وَاجْعَلْنِي مِنْ وَرَثَةِ جَنَّةِ النَّعِيمِ ✦ وَلَا تُخْزِنِي يَوْمَ يُبْعَثُونَ", surah: "الشعراء", reference: "٨٣–٨٧", url: "https://quran.com/26/83-87" },
    { text: "رَبِّ أَوْزِعْنِي أَنْ أَشْكُرَ نِعْمَتَكَ الَّتِي أَنْعَمْتَ عَلَيَّ وَعَلَى وَالِدَيَّ وَأَنْ أَعْمَلَ صَالِحًا تَرْضَاهُ وَأَدْخِلْنِي بِرَحْمَتِكَ فِي عِبَادِكَ الصَّالِحِينَ", surah: "النمل", reference: "١٩", url: "https://quran.com/27/19" },
    { text: "رَبِّ إِنِّي ظَلَمْتُ نَفْسِي فَاغْفِرْ لِي", surah: "القصص", reference: "١٦", url: "https://quran.com/28/16" },
    { text: "رَبِّ نَجِّنِي مِنَ الْقَوْمِ الظَّالِمِينَ", surah: "القصص", reference: "٢١", url: "https://quran.com/28/21" },
    { text: "عَسَى رَبِّي أَنْ يَهْدِيَنِي سَوَاءَ السَّبِيلِ", surah: "القصص", reference: "٢٢", url: "https://quran.com/28/22" },
    { text: "رَبِّ إِنِّي لِمَا أَنْزَلْتَ إِلَيَّ مِنْ خَيْرٍ فَقِيرٌ", surah: "القصص", reference: "٢٤", url: "https://quran.com/28/24" },
    { text: "رَبِّ انْصُرْنِي عَلَى الْقَوْمِ الْمُفْسِدِينَ", surah: "العنكبوت", reference: "٣٠", url: "https://quran.com/29/30" },
    { text: "رَبِّ هَبْ لِي مِنَ الصَّالِحِينَ", surah: "الصافات", reference: "١٠٠", url: "https://quran.com/37/100" },
    { text: "رَبِّ أَوْزِعْنِي أَنْ أَشْكُرَ نِعْمَتَكَ الَّتِي أَنْعَمْتَ عَلَيَّ وَعَلَى وَالِدَيَّ وَأَنْ أَعْمَلَ صَالِحًا تَرْضَاهُ وَأَصْلِحْ لِي فِي ذُرِّيَّتِي إِنِّي تُبْتُ إِلَيْكَ وَإِنِّي مِنَ الْمُسْلِمِينَ", surah: "الأحقاف", reference: "١٥", url: "https://quran.com/46/15" },
    { text: "رَبَّنَا اغْفِرْ لَنَا وَلِإِخْوَانِنَا الَّذِينَ سَبَقُونَا بِالْإِيمَانِ وَلَا تَجْعَلْ فِي قُلُوبِنَا غِلًّا لِلَّذِينَ آمَنُوا رَبَّنَا إِنَّكَ رَءُوفٌ رَحِيمٌ", surah: "الحشر", reference: "١٠", url: "https://quran.com/59/10" },
    { text: "رَبَّنَا عَلَيْكَ تَوَكَّلْنَا وَإِلَيْكَ أَنَبْنَا وَإِلَيْكَ الْمَصِيرُ", surah: "الممتحنة", reference: "٤", url: "https://quran.com/60/4" },
    { text: "رَبَّنَا لَا تَجْعَلْنَا فِتْنَةً لِلَّذِينَ كَفَرُوا وَاغْفِرْ لَنَا رَبَّنَا إِنَّكَ أَنْتَ الْعَزِيزُ الْحَكِيمُ", surah: "الممتحنة", reference: "٥", url: "https://quran.com/60/5" },
    { text: "رَبَّنَا أَتْمِمْ لَنَا نُورَنَا وَاغْفِرْ لَنَا إِنَّكَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ", surah: "التحريم", reference: "٨", url: "https://quran.com/66/8" },
    { text: "رَبِّ اغْفِرْ لِي وَلِوَالِدَيَّ وَلِمَنْ دَخَلَ بَيْتِيَ مُؤْمِنًا وَلِلْمُؤْمِنِينَ وَالْمُؤْمِنَاتِ وَلَا تَزِدِ الظَّالِمِينَ إِلَّا تَبَارًا", surah: "نوح", reference: "٢٨", url: "https://quran.com/71/28" },
  ];
  const BUILTIN_ADHAN = "./assets/beautiful-adhan.ogg";
  const PRAYERS = ["الفجر", "الظهر", "العصر", "المغرب", "العشاء"];
  const PRAYER_TIMES = [
    ["fajr", "الفجر"], ["sunrise", "الشروق"], ["dhuhr", "الظهر"],
    ["asr", "العصر"], ["maghrib", "المغرب"], ["isha", "العشاء"],
  ];
  const SCHEDULED_PRAYERS = [
    ["fajr", "الفجر"], ["dhuhr", "الظهر"], ["asr", "العصر"],
    ["maghrib", "المغرب"], ["isha", "العشاء"],
  ];
  const IQAMA_MINUTES = { fajr: 25, dhuhr: 15, asr: 15, maghrib: 10, isha: 15 };
  const PRAYER_CALCULATION_PROFILES = [
    { method: "Egyptian", madhab: "Shafi", matches: ({ latitude, longitude }) => latitude >= 22 && latitude <= 32.5 && longitude >= 24 && longitude <= 37 },
    { method: "NorthAmerica", madhab: "Shafi", matches: ({ latitude, longitude }) => latitude >= 15 && latitude <= 72 && longitude >= -170 && longitude <= -50 },
    { method: "Karachi", madhab: "Hanafi", matches: ({ latitude, longitude }) => latitude >= 5 && latitude <= 40 && longitude >= 60 && longitude <= 100 },
    { method: "UmmAlQura", madhab: "Shafi", matches: ({ latitude, longitude }) => latitude >= 12 && latitude <= 34 && longitude >= 34 && longitude <= 60 },
  ];
  const HADITHS = [
    { text: "إنما الأعمال بالنيات، وإنما لكل امرئ ما نوى", source: "صحيح البخاري · ١", url: "https://sunnah.com/bukhari:1" },
    { text: "لا يؤمن أحدكم حتى يحب لأخيه ما يحب لنفسه", source: "صحيح البخاري · ١٣", url: "https://sunnah.com/bukhari:13" },
    { text: "المسلم من سلم المسلمون من لسانه ويده", source: "صحيح البخاري · ١٠", url: "https://sunnah.com/bukhari:10" },
    { text: "يسروا ولا تعسروا، وبشروا ولا تنفروا", source: "صحيح البخاري · ٦٩", url: "https://sunnah.com/bukhari:69" },
    { text: "من يرد الله به خيرًا يفقهه في الدين", source: "صحيح البخاري · ٧١", url: "https://sunnah.com/bukhari:71" },
    { text: "خيركم من تعلم القرآن وعلمه", source: "صحيح البخاري · ٥٠٢٧", url: "https://sunnah.com/bukhari:5027" },
    { text: "أحب الأعمال إلى الله أدومها وإن قل", source: "صحيح البخاري · ٦٤٦٥", url: "https://sunnah.com/bukhari:6465" },
    { text: "من لا يرحم لا يُرحم", source: "صحيح البخاري · ٥٩٩٧", url: "https://sunnah.com/bukhari:5997" },
    { text: "ليس الشديد بالصرعة، إنما الشديد الذي يملك نفسه عند الغضب", source: "صحيح البخاري · ٦١١٤", url: "https://sunnah.com/bukhari:6114" },
    { text: "كن في الدنيا كأنك غريب أو عابر سبيل", source: "صحيح البخاري · ٦٤١٦", url: "https://sunnah.com/bukhari:6416" },
    { text: "الدين النصيحة", source: "صحيح مسلم · ٥٥أ", url: "https://sunnah.com/muslim:55a" },
    { text: "المؤمن للمؤمن كالبنيان يشد بعضه بعضًا", source: "صحيح مسلم · ٢٥٨٥", url: "https://sunnah.com/muslim:2585" },
    { text: "كل معروف صدقة", source: "صحيح البخاري · ٦٠٢١", url: "https://sunnah.com/bukhari:6021" },
    { text: "الطهور شطر الإيمان", source: "صحيح مسلم · ٢٢٣", url: "https://sunnah.com/muslim:223" },
    { text: "ما نقصت صدقة من مال", source: "صحيح مسلم · ٢٥٨٨", url: "https://sunnah.com/muslim:2588" },
    { text: "إن الله رفيق يحب الرفق", source: "صحيح مسلم · ٢٥٩٣", url: "https://sunnah.com/muslim:2593" },
    { text: "من نفس عن مؤمن كربة من كرب الدنيا نفس الله عنه كربة من كرب يوم القيامة", source: "صحيح مسلم · ٢٦٩٩أ", url: "https://sunnah.com/muslim:2699a" },
    { text: "من دل على خير فله مثل أجر فاعله", source: "صحيح مسلم · ١٨٩٣أ", url: "https://sunnah.com/muslim:1893a" },
    { text: "أقرب ما يكون العبد من ربه وهو ساجد، فأكثروا الدعاء", source: "صحيح مسلم · ٤٨٢", url: "https://sunnah.com/muslim:482" },
    { text: "من صلى علي صلاة صلى الله عليه بها عشرًا", source: "صحيح مسلم · ٤٠٨", url: "https://sunnah.com/muslim:408" },
    { text: "لا يدخل الجنة من كان في قلبه مثقال ذرة من كبر", source: "صحيح مسلم · ٩١", url: "https://sunnah.com/muslim:91" },
    { text: "الإيمان بضع وسبعون شعبة، والحياء شعبة من الإيمان", source: "صحيح مسلم · ٣٥أ", url: "https://sunnah.com/muslim:35a" },
    { text: "إن الله كتب الإحسان على كل شيء", source: "صحيح مسلم · ١٩٥٥أ", url: "https://sunnah.com/muslim:1955a" },
    { text: "البر حسن الخلق، والإثم ما حاك في صدرك وكرهت أن يطلع عليه الناس", source: "صحيح مسلم · ٢٥٥٣أ", url: "https://sunnah.com/muslim:2553a" },
    { text: "كلمتان خفيفتان على اللسان، ثقيلتان في الميزان، حبيبتان إلى الرحمن: سبحان الله وبحمده، سبحان الله العظيم", source: "صحيح البخاري · ٦٤٠٦", url: "https://sunnah.com/bukhari:6406" },
    { text: "المؤمن القوي خير وأحب إلى الله من المؤمن الضعيف، وفي كل خير", source: "صحيح مسلم · ٢٦٦٤", url: "https://sunnah.com/muslim:2664" },
    { text: "انظروا إلى من هو أسفل منكم، ولا تنظروا إلى من هو فوقكم؛ فهو أجدر ألا تزدروا نعمة الله عليكم", source: "صحيح مسلم · ٢٩٦٣أ", url: "https://sunnah.com/muslim:2963a" },
    { text: "عجبًا لأمر المؤمن، إن أمره كله خير", source: "صحيح مسلم · ٢٩٩٩أ", url: "https://sunnah.com/muslim:2999a" },
    { text: "على كل سلامى من الناس صدقة، كل يوم تطلع فيه الشمس", source: "صحيح مسلم · ١٠٠٩أ", url: "https://sunnah.com/muslim:1009a" },
    { text: "ومن كان يؤمن بالله واليوم الآخر فليقل خيرًا أو ليصمت", source: "صحيح البخاري · ٦٠١٨", url: "https://sunnah.com/bukhari:6018" },
    { text: "إن الرفق لا يكون في شيء إلا زانه، ولا ينزع من شيء إلا شانه", source: "صحيح مسلم · ٢٥٩٤أ", url: "https://sunnah.com/muslim:2594a" },
    { text: "اتق الله حيثما كنت، وأتبع السيئة الحسنة تمحها، وخالق الناس بخلق حسن", source: "سنن الترمذي · ١٩٨٧ (حسن صحيح)", url: "https://sunnah.com/tirmidhi:1987" },
    { text: "الكلمة الطيبة صدقة", source: "صحيح البخاري · ٢٩٨٩", url: "https://sunnah.com/bukhari:2989" },
    { text: "تبسمك في وجه أخيك لك صدقة، وأمرك بالمعروف ونهيك عن المنكر صدقة، وإماطتك الأذى عن الطريق لك صدقة", source: "سنن الترمذي · ١٩٥٦ (صحيح)", url: "https://sunnah.com/tirmidhi:1956" },
    { text: "لا تحقرن من المعروف شيئًا، ولو أن تلقى أخاك بوجه طلق", source: "صحيح مسلم · ٢٦٢٦", url: "https://sunnah.com/muslim:2626" },
    { text: "الراحمون يرحمهم الرحمن، ارحموا من في الأرض يرحمكم من في السماء", source: "سنن الترمذي · ١٩٢٤ (صحيح)", url: "https://sunnah.com/tirmidhi:1924" },
    { text: "سبحان الله والحمد لله تملآن ما بين السماوات والأرض", source: "صحيح مسلم · ٢٢٣", url: "https://sunnah.com/muslim:223" },
    { text: "مثل الذي يذكر ربه والذي لا يذكر ربه مثل الحي والميت", source: "صحيح البخاري · ٦٤٠٧", url: "https://sunnah.com/bukhari:6407" },
    { text: "ألا أدلكم على ما يمحو الله به الخطايا ويرفع به الدرجات: إسباغ الوضوء على المكاره، وكثرة الخطا إلى المساجد، وانتظار الصلاة بعد الصلاة", source: "صحيح مسلم · ٢٥١", url: "https://sunnah.com/muslim:251" },
    { text: "من سلك طريقًا يلتمس فيه علمًا سهل الله له به طريقًا إلى الجنة", source: "صحيح مسلم · ٢٦٩٩أ", url: "https://sunnah.com/muslim:2699a" },
    { text: "إن الله لا ينظر إلى صوركم وأموالكم، ولكن ينظر إلى قلوبكم وأعمالكم", source: "صحيح مسلم · ٢٥٦٤ج", url: "https://sunnah.com/muslim:2564c" },
    { text: "آية المنافق ثلاث: إذا حدث كذب، وإذا وعد أخلف، وإذا اؤتمن خان", source: "صحيح البخاري · ٣٣", url: "https://sunnah.com/bukhari:33" },
    { text: "إن من أحبكم إلي وأقربكم مني مجلسًا يوم القيامة أحاسنكم أخلاقًا", source: "سنن الترمذي · ٢٠١٨ (صحيح)", url: "https://sunnah.com/tirmidhi:2018" },
    { text: "والله في عون العبد ما كان العبد في عون أخيه", source: "صحيح مسلم · ٢٦٩٩أ", url: "https://sunnah.com/muslim:2699a" },
    { text: "من كان يؤمن بالله واليوم الآخر فليكرم ضيفه، ومن كان يؤمن بالله واليوم الآخر فليصل رحمه", source: "صحيح البخاري · ٦١٣٨", url: "https://sunnah.com/bukhari:6138" },
    { text: "لا تباغضوا ولا تحاسدوا ولا تدابروا، وكونوا عباد الله إخوانًا", source: "صحيح البخاري · ٦٠٦٥", url: "https://sunnah.com/bukhari:6065" },
    { text: "الظلم ظلمات يوم القيامة", source: "صحيح البخاري · ٢٤٤٧", url: "https://sunnah.com/bukhari:2447" },
    { text: "المرء مع من أحب", source: "صحيح البخاري · ٦١٦٨", url: "https://sunnah.com/bukhari:6168" },
    { text: "نعمتان مغبون فيهما كثير من الناس: الصحة والفراغ", source: "صحيح البخاري · ٦٤١٢", url: "https://sunnah.com/bukhari:6412" },
    { text: "اتقوا النار ولو بشق تمرة", source: "صحيح البخاري · ١٤١٧", url: "https://sunnah.com/bukhari:1417" },
    { text: "ما أصاب المسلم من نصب ولا وصب ولا هم ولا حزن ولا أذى ولا غم، حتى الشوكة يشاكها إلا كفر الله بها من خطاياه", source: "صحيح البخاري · ٥٦٤١", url: "https://sunnah.com/bukhari:5641" },
    { text: "دعوة المرء المسلم لأخيه بظهر الغيب مستجابة", source: "صحيح مسلم · ٢٧٣٣", url: "https://sunnah.com/muslim:2733" },
    { text: "إن الصدق يهدي إلى البر، وإن البر يهدي إلى الجنة", source: "صحيح البخاري · ٦٠٩٤", url: "https://sunnah.com/bukhari:6094" },
    { text: "يقول الله تعالى: أنا عند ظن عبدي بي، وأنا معه إذا ذكرني", source: "صحيح البخاري · ٧٤٠٥", url: "https://sunnah.com/bukhari:7405" },
    { text: "بادروا بالأعمال فتنًا كقطع الليل المظلم", source: "صحيح مسلم · ١١٨", url: "https://sunnah.com/muslim:118" },
    { text: "القرآن حجة لك أو عليك", source: "صحيح مسلم · ٢٢٣", url: "https://sunnah.com/muslim:223" },
    { text: "يا أيها الناس أفشوا السلام، وأطعموا الطعام، وصلوا الأرحام، وصلوا بالليل والناس نيام، تدخلوا الجنة بسلام", source: "سنن ابن ماجه · ٣٢٥١ (صحيح)", url: "https://sunnah.com/ibnmajah:3251" },
    { text: "الحياء لا يأتي إلا بخير", source: "صحيح البخاري · ٦١١٧", url: "https://sunnah.com/bukhari:6117" },
    { text: "إن قلوب بني آدم كلها بين إصبعين من أصابع الرحمن كقلب واحد يصرفه حيث يشاء", source: "صحيح مسلم · ٢٦٥٤", url: "https://sunnah.com/muslim:2654" },
    { text: "من قال سبحان الله وبحمده في يوم مائة مرة حطت خطاياه وإن كانت مثل زبد البحر", source: "صحيح البخاري · ٦٤٠٥", url: "https://sunnah.com/bukhari:6405" },
    // مجموعة إضافية موثّقة من الصحيحين (البخاري ومسلم)
    { text: "بني الإسلام على خمس: شهادة أن لا إله إلا الله وأن محمدًا رسول الله، وإقام الصلاة، وإيتاء الزكاة، والحج، وصوم رمضان", source: "صحيح البخاري · ٨", url: "https://sunnah.com/bukhari:8" },
    { text: "لا يؤمن أحدكم حتى أكون أحب إليه من والده وولده والناس أجمعين", source: "صحيح البخاري · ١٥", url: "https://sunnah.com/bukhari:15" },
    { text: "ثلاث من كن فيه وجد حلاوة الإيمان: أن يكون الله ورسوله أحب إليه مما سواهما، وأن يحب المرء لا يحبه إلا لله، وأن يكره أن يعود في الكفر كما يكره أن يقذف في النار", source: "صحيح البخاري · ١٦", url: "https://sunnah.com/bukhari:16" },
    { text: "تطعم الطعام، وتقرأ السلام على من عرفت ومن لم تعرف", source: "صحيح البخاري · ٢٨", url: "https://sunnah.com/bukhari:28" },
    { text: "من صام رمضان إيمانًا واحتسابًا غفر له ما تقدم من ذنبه", source: "صحيح البخاري · ٣٨", url: "https://sunnah.com/bukhari:38" },
    { text: "ألا وإن في الجسد مضغة، إذا صلحت صلح الجسد كله، وإذا فسدت فسد الجسد كله، ألا وهي القلب", source: "صحيح البخاري · ٥٢", url: "https://sunnah.com/bukhari:52" },
    { text: "لا يزال العبد في صلاة ما كان في المسجد ينتظر الصلاة ما لم يحدث", source: "صحيح البخاري · ١٧٦", url: "https://sunnah.com/bukhari:176" },
    { text: "من بنى مسجدًا يبتغي به وجه الله بنى الله له مثله في الجنة", source: "صحيح البخاري · ٤٥٠", url: "https://sunnah.com/bukhari:450" },
    { text: "أرأيتم لو أن نهرًا بباب أحدكم يغتسل فيه كل يوم خمسًا، ما تقول: ذلك يبقي من درنه؟ قالوا: لا يبقي من درنه شيئًا، قال: فذلك مثل الصلوات الخمس يمحو الله بها الخطايا", source: "صحيح البخاري · ٥٢٨", url: "https://sunnah.com/bukhari:528" },
    { text: "من صلى البردين دخل الجنة", source: "صحيح البخاري · ٥٧٤", url: "https://sunnah.com/bukhari:574" },
    { text: "صلاة الجماعة تفضل صلاة الفذ بسبع وعشرين درجة", source: "صحيح البخاري · ٦٤٥", url: "https://sunnah.com/bukhari:645" },
    { text: "بينما رجل يمشي بطريق وجد غصن شوك على الطريق فأخره، فشكر الله له فغفر له", source: "صحيح البخاري · ٦٥٢", url: "https://sunnah.com/bukhari:652" },
    { text: "سبعة يظلهم الله في ظله يوم لا ظل إلا ظله: الإمام العادل، وشاب نشأ في عبادة ربه، ورجل قلبه معلق في المساجد، ورجلان تحابا في الله اجتمعا عليه وتفرقا عليه", source: "صحيح البخاري · ٦٦٠", url: "https://sunnah.com/bukhari:660" },
    { text: "من غدا إلى المسجد وراح أعد الله له نزله من الجنة كلما غدا أو راح", source: "صحيح البخاري · ٦٦٢", url: "https://sunnah.com/bukhari:662" },
    { text: "ما من أيام العمل الصالح فيهن أحب إلى الله من هذه الأيام العشر — يعني عشر ذي الحجة", source: "صحيح البخاري · ٩٦٩", url: "https://sunnah.com/bukhari:969" },
    { text: "ينزل ربنا تبارك وتعالى كل ليلة إلى السماء الدنيا حين يبقى ثلث الليل الآخر يقول: من يدعوني فأستجيب له، من يسألني فأعطيه، من يستغفرني فأغفر له", source: "صحيح البخاري · ١١٤٥", url: "https://sunnah.com/bukhari:1145" },
    { text: "إنما الصبر عند الصدمة الأولى", source: "صحيح البخاري · ١٢٨٣", url: "https://sunnah.com/bukhari:1283" },
    { text: "إن في الجنة بابًا يقال له الريان، يدخل منه الصائمون يوم القيامة، لا يدخل منه أحد غيرهم", source: "صحيح البخاري · ١٨٩٦", url: "https://sunnah.com/bukhari:1896" },
    { text: "من قام ليلة القدر إيمانًا واحتسابًا غفر له ما تقدم من ذنبه", source: "صحيح البخاري · ١٩٠١", url: "https://sunnah.com/bukhari:1901" },
    { text: "الصيام جنة، فإذا كان يوم صوم أحدكم فلا يرفث ولا يصخب، فإن سابه أحد أو قاتله فليقل: إني امرؤ صائم", source: "صحيح البخاري · ١٩٠٤", url: "https://sunnah.com/bukhari:1904" },
    { text: "من أحب أن يبسط له في رزقه، وأن ينسأ له في أثره، فليصل رحمه", source: "صحيح البخاري · ٢٠٦٧", url: "https://sunnah.com/bukhari:2067" },
    { text: "ما أكل أحد طعامًا قط خيرًا من أن يأكل من عمل يده، وإن نبي الله داود عليه السلام كان يأكل من عمل يده", source: "صحيح البخاري · ٢٠٧٢", url: "https://sunnah.com/bukhari:2072" },
    { text: "ما من مسلم يغرس غرسًا أو يزرع زرعًا فيأكل منه طير أو إنسان أو بهيمة إلا كان له به صدقة", source: "صحيح البخاري · ٢٣٢٠", url: "https://sunnah.com/bukhari:2320" },
    { text: "المسلم أخو المسلم، لا يظلمه ولا يسلمه، ومن كان في حاجة أخيه كان الله في حاجته", source: "صحيح البخاري · ٢٤٤٢", url: "https://sunnah.com/bukhari:2442" },
    { text: "انصر أخاك ظالمًا أو مظلومًا، قالوا: يا رسول الله هذا ننصره مظلومًا فكيف ننصره ظالمًا؟ قال: تأخذ فوق يديه", source: "صحيح البخاري · ٢٤٤٤", url: "https://sunnah.com/bukhari:2444" },
    { text: "إن الله إذا أحب عبدًا دعا جبريل فقال: إني أحب فلانًا فأحبه، فيحبه جبريل، ثم ينادي في السماء فيقول: إن الله يحب فلانًا فأحبوه، فيحبه أهل السماء، ثم يوضع له القبول في الأرض", source: "صحيح البخاري · ٣٢٠٩", url: "https://sunnah.com/bukhari:3209" },
    { text: "من قال: لا إله إلا الله وحده لا شريك له، له الملك وله الحمد وهو على كل شيء قدير، في يوم مائة مرة، كانت له عدل عشر رقاب، وكتبت له مائة حسنة، ومحيت عنه مائة سيئة", source: "صحيح البخاري · ٣٢٩٣", url: "https://sunnah.com/bukhari:3293" },
    { text: "ألا أدلك على كنز من كنوز الجنة؟ لا حول ولا قوة إلا بالله", source: "صحيح البخاري · ٤٢٠٥", url: "https://sunnah.com/bukhari:4205" },
    { text: "من قرأ بالآيتين من آخر سورة البقرة في ليلة كفتاه", source: "صحيح البخاري · ٥٠٠٩", url: "https://sunnah.com/bukhari:5009" },
    { text: "لا حسد إلا في اثنتين: رجل آتاه الله القرآن فهو يقوم به آناء الليل وآناء النهار، ورجل آتاه الله مالًا فهو ينفقه آناء الليل وآناء النهار", source: "صحيح البخاري · ٥٠٢٥", url: "https://sunnah.com/bukhari:5025" },
    { text: "أنا وكافل اليتيم في الجنة هكذا، وأشار بالسبابة والوسطى وفرج بينهما شيئًا", source: "صحيح البخاري · ٥٣٠٤", url: "https://sunnah.com/bukhari:5304" },
    { text: "الساعي على الأرملة والمسكين كالمجاهد في سبيل الله، أو القائم الليل الصائم النهار", source: "صحيح البخاري · ٥٣٥٣", url: "https://sunnah.com/bukhari:5353" },
    { text: "مثل المؤمن الذي يقرأ القرآن كمثل الأترجة، ريحها طيب وطعمها طيب", source: "صحيح البخاري · ٥٤٢٧", url: "https://sunnah.com/bukhari:5427" },
    { text: "من يرد الله به خيرًا يصب منه", source: "صحيح البخاري · ٥٦٤٥", url: "https://sunnah.com/bukhari:5645" },
    { text: "أحق الناس بحسن صحابتك: أمك، ثم أمك، ثم أمك، ثم أبوك", source: "صحيح البخاري · ٥٩٧١", url: "https://sunnah.com/bukhari:5971" },
    { text: "ما زال جبريل يوصيني بالجار حتى ظننت أنه سيورثه", source: "صحيح البخاري · ٦٠١٤", url: "https://sunnah.com/bukhari:6014" },
    { text: "إياكم والظن، فإن الظن أكذب الحديث، ولا تحسسوا ولا تجسسوا، وكونوا عباد الله إخوانًا", source: "صحيح البخاري · ٦٠٦٦", url: "https://sunnah.com/bukhari:6066" },
    { text: "لا يحل لمسلم أن يهجر أخاه فوق ثلاث ليال، يلتقيان فيعرض هذا ويعرض هذا، وخيرهما الذي يبدأ بالسلام", source: "صحيح البخاري · ٦٠٧٧", url: "https://sunnah.com/bukhari:6077" },
    { text: "لا تغضب — فردد مرارًا — قال: لا تغضب", source: "صحيح البخاري · ٦١١٦", url: "https://sunnah.com/bukhari:6116" },
    { text: "والله إني لأستغفر الله وأتوب إليه في اليوم أكثر من سبعين مرة", source: "صحيح البخاري · ٦٣٠٧", url: "https://sunnah.com/bukhari:6307" },
    { text: "لله أفرح بتوبة عبده من أحدكم سقط على بعيره وقد أضله في أرض فلاة", source: "صحيح البخاري · ٦٣٠٩", url: "https://sunnah.com/bukhari:6309" },
    { text: "ليس الغنى عن كثرة العرض، ولكن الغنى غنى النفس", source: "صحيح البخاري · ٦٤٤٦", url: "https://sunnah.com/bukhari:6446" },
    { text: "من يضمن لي ما بين لحييه وما بين رجليه أضمن له الجنة", source: "صحيح البخاري · ٦٤٧٤", url: "https://sunnah.com/bukhari:6474" },
    { text: "إن العبد ليتكلم بالكلمة من رضوان الله لا يلقي لها بالًا يرفعه الله بها درجات", source: "صحيح البخاري · ٦٤٧٨", url: "https://sunnah.com/bukhari:6478" },
    { text: "من أحب لقاء الله أحب الله لقاءه", source: "صحيح البخاري · ٦٥٠٧", url: "https://sunnah.com/bukhari:6507" },
    { text: "ذاق طعم الإيمان من رضي بالله ربًا، وبالإسلام دينًا، وبمحمد رسولًا", source: "صحيح مسلم · ٣٤", url: "https://sunnah.com/muslim:34" },
    { text: "ركعتا الفجر خير من الدنيا وما فيها", source: "صحيح مسلم · ٧٢٥أ", url: "https://sunnah.com/muslim:725a" },
    { text: "من صلى اثنتي عشرة ركعة في يوم وليلة بني له بهن بيت في الجنة", source: "صحيح مسلم · ٧٢٨أ", url: "https://sunnah.com/muslim:728a" },
    { text: "الماهر بالقرآن مع السفرة الكرام البررة، والذي يقرأ القرآن ويتتعتع فيه وهو عليه شاق له أجران", source: "صحيح مسلم · ٧٩٨أ", url: "https://sunnah.com/muslim:798a" },
    { text: "اقرؤوا القرآن فإنه يأتي يوم القيامة شفيعًا لأصحابه", source: "صحيح مسلم · ٨٠٤أ", url: "https://sunnah.com/muslim:804a" },
    { text: "من حفظ عشر آيات من أول سورة الكهف عصم من الدجال", source: "صحيح مسلم · ٨٠٩أ", url: "https://sunnah.com/muslim:809a" },
    { text: "قد أفلح من أسلم، ورزق كفافًا، وقنعه الله بما آتاه", source: "صحيح مسلم · ١٠٥٤", url: "https://sunnah.com/muslim:1054" },
    { text: "صيام يوم عرفة أحتسب على الله أن يكفر السنة التي قبله والسنة التي بعده، وصيام يوم عاشوراء أحتسب على الله أن يكفر السنة التي قبله", source: "صحيح مسلم · ١١٦٢ب", url: "https://sunnah.com/muslim:1162b" },
    { text: "أفضل الصيام بعد رمضان شهر الله المحرم، وأفضل الصلاة بعد الفريضة صلاة الليل", source: "صحيح مسلم · ١١٦٣أ", url: "https://sunnah.com/muslim:1163a" },
    { text: "من صام رمضان ثم أتبعه ستًا من شوال كان كصيام الدهر", source: "صحيح مسلم · ١١٦٤أ", url: "https://sunnah.com/muslim:1164a" },
    { text: "إذا مات الإنسان انقطع عنه عمله إلا من ثلاثة: إلا من صدقة جارية، أو علم ينتفع به، أو ولد صالح يدعو له", source: "صحيح مسلم · ١٦٣١", url: "https://sunnah.com/muslim:1631" },
    { text: "رغم أنفه، ثم رغم أنفه، ثم رغم أنفه، من أدرك والديه عند الكبر أحدهما أو كليهما ثم لم يدخل الجنة", source: "صحيح مسلم · ٢٥٥١", url: "https://sunnah.com/muslim:2551" },
    { text: "مثل المؤمنين في توادهم وتراحمهم وتعاطفهم مثل الجسد، إذا اشتكى منه عضو تداعى له سائر الجسد بالسهر والحمى", source: "صحيح مسلم · ٢٥٨٦أ", url: "https://sunnah.com/muslim:2586a" },
    { text: "وما زاد الله عبدًا بعفو إلا عزًا، وما تواضع أحد لله إلا رفعه الله", source: "صحيح مسلم · ٢٥٨٨", url: "https://sunnah.com/muslim:2588" },
    { text: "لأن أقول: سبحان الله، والحمد لله، ولا إله إلا الله، والله أكبر، أحب إلي مما طلعت عليه الشمس", source: "صحيح مسلم · ٢٦٩٥", url: "https://sunnah.com/muslim:2695" },
    { text: "من ستر مسلمًا ستره الله في الدنيا والآخرة", source: "صحيح مسلم · ٢٦٩٩أ", url: "https://sunnah.com/muslim:2699a" },
    { text: "إن الله يبسط يده بالليل ليتوب مسيء النهار، ويبسط يده بالنهار ليتوب مسيء الليل، حتى تطلع الشمس من مغربها", source: "صحيح مسلم · ٢٧٥٩", url: "https://sunnah.com/muslim:2759" },
    { text: "يدخل الجنة أقوام أفئدتهم مثل أفئدة الطير", source: "صحيح مسلم · ٢٨٤٠", url: "https://sunnah.com/muslim:2840" },
  ];
  const BOOKS_CATALOG = [
    {
      id: "raheeq",
      title: "الرحيق المختوم",
      shortTitle: "الرحيق المختوم",
      author: "الشيخ صفي الرحمن المباركفوري",
      description: "سيرة موجزة من مولد النبي ﷺ إلى وفاته.",
      url: "./assets/books/raheeq-almakhtoum.pdf",
      tint: "olive",
      badge: "سيرة مختصرة",
    },
    {
      id: "noor-al-yaqeen",
      title: "نور اليقين في سيرة سيد المرسلين",
      shortTitle: "نور اليقين",
      author: "الشيخ محمد الخضري بك",
      description: "أحداث السيرة بترتيبها الزمني.",
      url: "./assets/books/noor-al-yaqeen.pdf",
      tint: "gold",
      badge: "كلاسيكي ميسّر",
    },
    {
      id: "hatha-alhabib",
      title: "هذا الحبيب محمد ﷺ يا محب",
      shortTitle: "هذا الحبيب يا محب",
      author: "الشيخ أبو بكر جابر الجزائري",
      description: "سيرة وعِبر تربوية وإيمانية بأسلوب وعظي قريب من القلب.",
      url: "./assets/books/hatha-alhabib.pdf",
      tint: "teal",
      badge: "عِبر وإيمانيات",
    },
    {
      id: "shamail",
      title: "الشمائل المحمدية والخصائص المصطفوية",
      shortTitle: "الشمائل المحمدية",
      author: "الإمام أبو عيسى الترمذي",
      description: "وصف دقيق لخَلْق النبي ﷺ وخُلُقه، ومعيشته، وعبادته بالأسانيد.",
      url: "./assets/books/shamail-almuhammadiyah.pdf",
      tint: "plum",
      badge: "أخلاقه وشمائله ﷺ",
    },
    {
      id: "ibn-hisham",
      title: "السيرة النبوية لابن هشام",
      shortTitle: "سيرة ابن هشام",
      author: "عبد الملك بن هشام (تهذيب سيرة ابن إسحاق)",
      description: "الأصل التاريخي الأوثق والأشمل للسيرة النبوية عند أهل العلم.",
      url: "./assets/books/sirat-ibn-hisham.pdf",
      tint: "navy",
      badge: "المرجع الأم",
    },
  ];
  const MANUAL_CITIES = [
    { id: "cairo", name: "القاهرة — مصر", latitude: 30.0444, longitude: 31.2357 },
    { id: "alexandria", name: "الإسكندرية — مصر", latitude: 31.2001, longitude: 29.9187 },
    { id: "giza", name: "الجيزة — مصر", latitude: 30.0131, longitude: 31.2089 },
    { id: "mansoura", name: "المنصورة — مصر", latitude: 31.0409, longitude: 31.3785 },
    { id: "makkah", name: "مكة المكرمة — السعودية", latitude: 21.4225, longitude: 39.8262 },
    { id: "madinah", name: "المدينة المنورة — السعودية", latitude: 24.4672, longitude: 39.6111 },
    { id: "riyadh", name: "الرياض — السعودية", latitude: 24.7136, longitude: 46.6753 },
    { id: "jeddah", name: "جدة — السعودية", latitude: 21.4858, longitude: 39.1925 },
    { id: "dammam", name: "الدمام — السعودية", latitude: 26.4207, longitude: 50.0888 },
    { id: "dubai", name: "دبي — الإمارات", latitude: 25.2048, longitude: 55.2708 },
    { id: "abudhabi", name: "أبوظبي — الإمارات", latitude: 24.4539, longitude: 54.3773 },
    { id: "kuwait", name: "مدينة الكويت — الكويت", latitude: 29.3759, longitude: 47.9774 },
    { id: "doha", name: "الدوحة — قطر", latitude: 25.2854, longitude: 51.531 },
    { id: "manama", name: "المنامة — البحرين", latitude: 26.2285, longitude: 50.586 },
    { id: "muscat", name: "مسقط — عُمان", latitude: 23.588, longitude: 58.3829 },
    { id: "amman", name: "عمّان — الأردن", latitude: 31.9454, longitude: 35.9284 },
    { id: "jerusalem", name: "القدس الشريف — فلسطين", latitude: 31.7683, longitude: 35.2137 },
    { id: "beirut", name: "بيروت — لبنان", latitude: 33.8938, longitude: 35.5018 },
    { id: "damascus", name: "دمشق — سوريا", latitude: 33.5138, longitude: 36.2765 },
    { id: "baghdad", name: "بغداد — العراق", latitude: 33.3152, longitude: 44.3661 },
    { id: "tunis", name: "تونس — تونس", latitude: 36.8065, longitude: 10.1815 },
    { id: "algiers", name: "الجزائر — الجزائر", latitude: 36.7538, longitude: 3.0588 },
    { id: "rabat", name: "الرباط — المغرب", latitude: 34.0209, longitude: -6.8416 },
    { id: "istanbul", name: "إسطنبول — تركيا", latitude: 41.0082, longitude: 28.9784 },
  ];
  let DHIKR_CATEGORIES = [];


  let dhikrSessionCounts = {};
  let SEERAH_SERIES = [
    { id: "alaa-hamed", teacher: "م. علاء حامد", playlistId: "PLa4RNTLB5f-tnV8iZmeAmsWhRjv0lCpLb", playlistUrl: "https://www.youtube.com/playlist?list=PLa4RNTLB5f-tnV8iZmeAmsWhRjv0lCpLb", description: "سلسلة السيرة النبوية كاملةً (٥٠ حلقة).", episodes: [] },
    { id: "samir-mustafa", teacher: "د. سمير مصطفى", playlistId: "PL6C03BCFE87398A78", playlistUrl: "https://www.youtube.com/playlist?list=PL6C03BCFE87398A78", description: "سلسلة السيرة النبوية كاملةً (٣٤ حلقة).", episodes: [] },
    { id: "ahmed-amer", teacher: "أحمد عامر", playlistId: "PLSSxr3Rf2_X2oKwiy4UhzIdj4ACzB6dee", playlistUrl: "https://www.youtube.com/playlist?list=PLSSxr3Rf2_X2oKwiy4UhzIdj4ACzB6dee", reversedOnYoutube: true, description: "سلسلة السيرة النبوية كاملةً (٢٦ حلقة).", episodes: [] },
    { id: "othman-alkhamis", teacher: "د. عثمان الخميس", playlistId: "PLx3Fh1kiMbrfePumOQTRgOIuCILlsiFna", playlistUrl: "https://www.youtube.com/playlist?list=PLx3Fh1kiMbrfePumOQTRgOIuCILlsiFna", description: "سلسلة السيرة النبوية كاملةً (٢٤ حلقة).", episodes: [] },
  ];
  let savedBookEntry = null;
  let activeBookId = "raheeq";
  let activeBookTitle = "الرحيق المختوم";
  let bookZoom = 1;
  let bookPdfDocument = null;
  let bookPage = 1;
  let bookRequestedPage = 1;
  let bookRenderedPage = 0;
  let bookRenderToken = 0;
  let bookRenderTask = null;
  let bookLoadingTask = null;
  let bookOpenToken = 0;
  let bookFlipTimer = 0;
  let bookHighlightStroke = null;
  let bookPageCache = new Map();
  const bookCropProfiles = new Map();
  let pendingAdhanSeekRatio = null;
  const nativeAdhanState = {
    active: false,
    assetPath: "",
    playing: false,
    muted: false,
    currentSec: 0,
    durationSec: 0,
  };
  let pendingNotifAction = null;
  let notifSyncTimer = 0;
  let upcomingPrayersSnapshot = [];
  let pdfjsPromise;
  let bookAudioContext;
  let youtubeApiPromise;
  let seerahPlayer = null;
  let activePlaylistId = null;
  let activeSeriesIndex = -1;
  let activeSingleVideoId = null;
  let activeEpisodeMeta = null;
  let pendingSeerahAction = null;
  let seerahSaveTimer = 0;
  const playlistCache = new Map();
  let builtinAdhans = [];
  let quranData = null;
  let quranLoadingPromise = null;
  let mushafPagesCache = null;
  let activeMushafPage = 1;
  let mushafSpreadMode = true;
  let mushafFocusTarget = null;

  let quranFontSize = 20;
  let lockscreenUpdateTimer = 0;
  const DEFAULT_TASKS = [
    "قرأت وردًا من القرآن",
    "أحسنت إلى شخص من حولي",
    "تذكّرت نعمةً وشكرت الله عليها",
  ];
  const CHALLENGES = [
    { title: "ابدأ بالسلام", copy: "بادر بتحية طيبة لمن تلقاه اليوم." },
    { title: "قل كلمة ترفع الخاطر", copy: "اختر عبارة صادقة تُدخل السرور على قلب أحدهم." },
    { title: "اجعل الرفق اختيارك", copy: "امنح شخصًا وقتًا للاستماع، وتحدث معه بلين." },
    { title: "صِل من تحب", copy: "اطمئن على قريب أو صديق برسالة قصيرة." },
    { title: "اشكر من أحسن إليك", copy: "عبّر عن امتنانك لشخص صنع فرقًا في يومك." },
    { title: "قدّم مساعدة بسيطة", copy: "انتبه لفرصة صغيرة تخفف بها عن شخص حولك." },
    { title: "استمع بقلب حاضر", copy: "أصغِ اليوم لمن يحدثك، دون استعجال أو انشغال." },
  ];
  const numberFormat = new Intl.NumberFormat("ar-EG");
  let todayKey = getDateKey();
  let challenge = CHALLENGES[dayOfYear(todayKey) % CHALLENGES.length];
  let toastTimer;
  let reminderTimer;
  let prayerLibraryPromise;
  let adhanObjectUrl;
  let customAdhanEntries = [];
  let prayerTimesToday = null;
  let prayerTimesDateKey = null;
  let adhanPollTimer;
  let prayerAdvanceTimer;
  let yesterdayIshaSnapshot = null;
  let nextPrayerSnapshot = null;
  let prayerLocation = null;
  let data = readStore();
  data.preferences ||= {};
  data.preferences.adhanEnabled ??= true;
  let today = ensureToday();

  function getDateKey(date = new Date()) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  function dayOfYear(key) {
    const [year, month, day] = key.split("-").map(Number);
    const start = Date.UTC(year, 0, 1);
    const current = Date.UTC(year, month - 1, day);
    return Math.floor((current - start) / 86400000);
  }

  function readStore() {
    try {
      const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
      return stored && typeof stored === "object" && stored.days ? stored : { days: {} };
    } catch {
      return { days: {} };
    }
  }

  function ensureToday() {
    if (!data.days[todayKey] || typeof data.days[todayKey] !== "object") {
      data.days[todayKey] = {
        counts: { salawat: 0, tasbih: 0, hamd: 0, hawqala: 0 },
        prayers: {},
        challengeDone: false,
        mood: null,
        gratitudes: [],
        tasks: DEFAULT_TASKS.map((text, index) => ({ id: `starter-${index}`, text, done: false })),
        reflection: "",
      };
    }
    const current = data.days[todayKey];
    current.counts ||= {};
    TASBEEH_DHIKR.forEach(({ key }) => {
      current.counts[key] = Math.max(0, Number(current.counts[key]) || 0);
    });
    current.prayers ||= {};
    current.gratitudes ||= [];
    current.tasks ||= [];
    current.challengeDone = Boolean(current.challengeDone);
    current.counts.salawat = Math.max(0, Number(current.counts.salawat) || 0);
    return current;
  }

  function ensureActiveDay(refreshUi = true) {
    const currentKey = getDateKey();
    if (currentKey === todayKey) return false;
    todayKey = currentKey;
    challenge = CHALLENGES[dayOfYear(todayKey) % CHALLENGES.length];
    today = ensureToday();
    if (refreshUi) renderAll();
    return true;
  }

  function formatHistoryDate(dateKey) {
    try {
      const [year, month, day] = dateKey.split("-").map(Number);
      const date = new Date(year, (month || 1) - 1, day || 1);
      return new Intl.DateTimeFormat("ar-EG", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      }).format(date);
    } catch {
      return dateKey;
    }
  }

  function renderJournalHistory() {
    const list = document.querySelector("#journal-history-list");
    const countEl = document.querySelector("#journal-history-count");
    if (!list || !countEl) return;

    const moodLabels = {
      peaceful: "مطمئن",
      grateful: "ممتن",
      steadfast: "ساعٍ للثبات",
      hopeful: "مُقبِل",
      tired: "متعب",
    };

    const pastKeys = Object.keys(data.days || {})
      .filter((key) => /^\d{4}-\d{2}-\d{2}$/.test(key) && key !== todayKey)
      .filter((key) => {
        const entry = data.days[key];
        if (!entry || typeof entry !== "object") return false;
        const prayerCount = PRAYERS.filter((name) => entry.prayers?.[name]).length;
        const dhikrTotal = TASBEEH_DHIKR.reduce((sum, { key: dhikrKey }) => sum + (Number(entry.counts?.[dhikrKey]) || 0), 0);
        const tasksDone = (entry.tasks || []).filter((task) => task.done).length;
        const gratCount = (entry.gratitudes || []).length;
        return prayerCount > 0 || dhikrTotal > 0 || tasksDone > 0 || gratCount > 0 || Boolean(entry.challengeDone) || Boolean(entry.mood) || Boolean((entry.reflection || "").trim());
      })
      .sort((a, b) => b.localeCompare(a))
      .slice(0, 30);

    countEl.textContent = pastKeys.length
      ? `${formatNumber(pastKeys.length)} ${pastKeys.length === 1 ? "يوم محفوظ" : "أيام محفوظة"}`
      : "لا يوجد سجل سابق بعد";

    list.replaceChildren();
    if (!pastKeys.length) {
      const empty = document.createElement("p");
      empty.className = "empty-state";
      empty.textContent = "تُحفظ هنا صلواتك ومهامك وخواطرك تلقائيًا عند انتهاء كل يوم، وتتجدد يومياتك مع بداية كل يوم جديد.";
      list.append(empty);
      return;
    }

    pastKeys.forEach((key) => {
      const entry = data.days[key];
      const item = document.createElement("article");
      item.className = "journal-history-item";

      const prayerCount = PRAYERS.filter((name) => entry.prayers?.[name]).length;
      const dhikrTotal = TASBEEH_DHIKR.reduce((sum, { key: dhikrKey }) => sum + (Number(entry.counts?.[dhikrKey]) || 0), 0);
      const tasksDone = (entry.tasks || []).filter((task) => task.done).length;
      const tasksTotal = (entry.tasks || []).length;

      const head = document.createElement("div");
      head.className = "journal-history-head";
      const dateEl = document.createElement("strong");
      dateEl.textContent = formatHistoryDate(key);
      const statsEl = document.createElement("span");
      statsEl.className = "journal-history-stats";
      statsEl.textContent = `الصلوات ${formatNumber(prayerCount)}/${formatNumber(PRAYERS.length)} · التسبيح ${formatNumber(dhikrTotal)} · الأعمال ${formatNumber(tasksDone)}/${formatNumber(tasksTotal)}`;
      head.append(dateEl, statsEl);
      item.append(head);

      const metaParts = [];
      if (entry.challengeDone) metaParts.push("أتممت خطوة اليوم");
      if (entry.mood) metaParts.push(`الشعور: ${moodLabels[entry.mood] || entry.mood}`);
      if (entry.gratitudes?.length) metaParts.push(`نِعَم: ${entry.gratitudes.slice(0, 2).join("، ")}`);
      if (metaParts.length) {
        const metaEl = document.createElement("p");
        metaEl.className = "journal-history-meta";
        metaEl.textContent = metaParts.join(" · ");
        item.append(metaEl);
      }
      if ((entry.reflection || "").trim()) {
        const reflEl = document.createElement("p");
        reflEl.className = "journal-history-reflection";
        reflEl.textContent = entry.reflection.trim();
        item.append(reflEl);
      }

      list.append(item);
    });
  }

  let notifSnapshotTimer = 0;

  function scheduleNotifSnapshotSync() {
    window.clearTimeout(notifSnapshotTimer);
    notifSnapshotTimer = window.setTimeout(() => {
      syncSwNotificationSnapshot();
    }, 300);
  }

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      scheduleNotifSnapshotSync();
    } catch {
      showToast("تعذّر حفظ التغيير على هذا الجهاز.");
    }
  }

  function formatNumber(value) {
    return numberFormat.format(value);
  }

  function countDonePrayers() {
    return PRAYERS.filter((name) => today.prayers[name]).length;
  }

  function countDoneTasks() {
    return today.tasks.filter((task) => task.done).length;
  }

  function setDateLabels() {
    const options = { weekday: "long", day: "numeric", month: "long" };
    const label = new Intl.DateTimeFormat("ar-EG", options).format(new Date());
    document.querySelector("#today-date").textContent = label;
    document.querySelector("#account-date").textContent = label;
    document.querySelector("#journal-date").textContent = label;
  }

  function renderPrayers() {
    const targets = ["#home-prayer-list", "#journal-prayer-list"]
      .map((sel) => document.querySelector(sel))
      .filter(Boolean);
    targets.forEach((list) => {
      list.replaceChildren();
      PRAYERS.forEach((name) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = `prayer-chip${today.prayers[name] ? " done" : ""}`;
        button.dataset.prayer = name;
        button.setAttribute("aria-pressed", String(Boolean(today.prayers[name])));
        button.innerHTML = `<span aria-hidden="true">✓</span><span>${name}</span>`;
        list.append(button);
      });
    });
    updatePrayerResponse();
    const journalPrayersCount = document.querySelector("#journal-prayers-count");
    if (journalPrayersCount) {
      journalPrayersCount.textContent = `${formatNumber(countDonePrayers())} من ${formatNumber(PRAYERS.length)}`;
    }
  }

  function renderChallenge() {
    const homeTitle = document.querySelector("#challenge-title");
    const homeCopy = document.querySelector("#challenge-copy");
    const journalTitle = document.querySelector("#journal-challenge-title");
    const journalCopy = document.querySelector("#journal-challenge-copy");
    if (homeTitle) homeTitle.textContent = challenge.title;
    if (homeCopy) homeCopy.textContent = challenge.copy;
    if (journalTitle) journalTitle.textContent = challenge.title;
    if (journalCopy) journalCopy.textContent = challenge.copy;
    const complete = today.challengeDone;
    const homeButton = document.querySelector("#home-challenge-check");
    if (homeButton) {
      homeButton.classList.toggle("completed", complete);
      homeButton.setAttribute("aria-pressed", String(complete));
    }
    const journalButton = document.querySelector("#journal-challenge-button");
    journalButton.classList.toggle("completed", complete);
    journalButton.setAttribute("aria-pressed", String(complete));
    journalButton.innerHTML = complete ? "أحسنت، أتممتها <span aria-hidden=\"true\">✓</span>" : "أنجزت الخطوة <span aria-hidden=\"true\">✓</span>";
  }

  function renderCounter() {
    const index = currentTasbeehIndex();
    const dhikr = TASBEEH_DHIKR[index];
    const count = today.counts[dhikr.key];
    document.querySelector("#active-dhikr-title").textContent = dhikr.text;
    document.querySelector("#tasbeeh-position").textContent = `${formatNumber(index + 1)} من ${formatNumber(TASBEEH_DHIKR.length)}`;
    document.querySelector("#tasbeeh-count").textContent = formatNumber(count);
    const homeCount = document.querySelector("#home-salawat");
    if (homeCount) homeCount.textContent = `${formatNumber(today.counts.salawat)} / ${formatNumber(GOAL)}`;
    const ring = document.querySelector("#counter-ring");
    ring.style.setProperty("--progress", `${Math.min(100, (count / GOAL) * 100)}%`);
    const caption = document.querySelector("#counter-caption");
    caption.textContent = count >= GOAL ? "أتممت هدفك اليسير لهذا الذكر، زد ما شئت" : `بقي ${formatNumber(GOAL - count)} لتكمل هدفك اليسير`;
    document.querySelector("[data-counter-plus]").setAttribute("aria-label", `تسبيح، إضافة ${dhikr.text}`);
  }

  function currentTasbeehIndex() {
    const savedIndex = Number(data.preferences.tasbeehIndex);
    return Number.isInteger(savedIndex) && savedIndex >= 0 && savedIndex < TASBEEH_DHIKR.length ? savedIndex : 0;
  }

  function selectTasbeeh(offset) {
    const next = (currentTasbeehIndex() + offset + TASBEEH_DHIKR.length) % TASBEEH_DHIKR.length;
    data.preferences.tasbeehIndex = next;
    save();
    renderCounter();
  }

  function bindTasbeehSwipe() {
    const card = document.querySelector("#tasbeeh-card");
    let startX = null;
    card.addEventListener("pointerdown", (event) => {
      if (event.pointerType === "mouse" || event.target.closest("button, a, input")) return;
      startX = event.clientX;
    });
    card.addEventListener("pointerup", (event) => {
      if (startX === null) return;
      const distance = event.clientX - startX;
      startX = null;
      if (Math.abs(distance) < 48) return;
      selectTasbeeh(distance < 0 ? 1 : -1);
    });
    card.addEventListener("pointercancel", () => { startX = null; });
  }

  function renderQuranDuas() {
    const list = document.querySelector("#dua-expanded-list");
    const count = document.querySelector("#dua-count");
    count.textContent = formatNumber(QURAN_DUAS.length);
    list.replaceChildren();
    QURAN_DUAS.forEach((dua, index) => {
      const card = document.createElement("article");
      const head = document.createElement("div");
      const numPill = document.createElement("span");
      const surahBadge = document.createElement("span");
      const text = document.createElement("p");
      const footer = document.createElement("div");
      const source = document.createElement("button");
      const [, surahNum, ayahNum] = (dua.url || "").match(/quran\.com\/(\d+)\/(\d+)/) || [];
      card.className = "dua-card";
      head.className = "dua-card-head";
      numPill.className = "dua-num-pill";
      numPill.textContent = `دعاء ${formatNumber(index + 1)}`;
      surahBadge.className = "dua-surah-badge";
      surahBadge.textContent = `سورة ${dua.surah} · آية ${dua.reference}`;
      head.append(numPill, surahBadge);

      text.className = "dua-verse-text";
      const parts = dua.text.split(/\s*[✦۝]\s*/g).filter(Boolean);
      parts.forEach((segment, segIdx) => {
        if (segIdx > 0) {
          const sep = document.createElement("span");
          sep.className = "dua-ayah-sep";
          sep.setAttribute("aria-hidden", "true");
          sep.textContent = "✦";
          text.append(sep);
        }
        text.append(document.createTextNode(segment));
      });

      footer.className = "dua-card-footer";
      source.type = "button";
      source.className = "text-button quran-jump";
      if (surahNum) {
        source.dataset.openSurah = surahNum;
        if (ayahNum) source.dataset.openAyah = ayahNum;
      }
      source.textContent = "اقرأ الآية في صفحة المصحف ←";
      footer.append(source);
      card.append(head, text, footer);
      list.append(card);
    });
  }

  function toggleQuranDuas() {
    const button = document.querySelector("#dua-feature-toggle");
    const list = document.querySelector("#dua-expanded-list");
    const expanded = button.getAttribute("aria-expanded") !== "true";
    button.setAttribute("aria-expanded", String(expanded));
    button.classList.toggle("is-open", expanded);
    list.hidden = !expanded;
    document.querySelector("#dua-expand-action").textContent = expanded ? "أخفِ الأدعية" : "اعرض الأدعية بالترتيب";
  }

  function renderTasks() {
    const list = document.querySelector("#task-list");
    list.replaceChildren();
    today.tasks.forEach((task) => {
      const item = document.createElement("li");
      const label = document.createElement("label");
      const checkbox = document.createElement("input");
      const text = document.createElement("span");
      label.className = `task-item${task.done ? " done" : ""}`;
      checkbox.type = "checkbox";
      checkbox.checked = Boolean(task.done);
      checkbox.dataset.task = task.id;
      checkbox.setAttribute("aria-label", `تحديد: ${task.text}`);
      text.textContent = task.text;
      label.append(checkbox, text);
      item.append(label);
      list.append(item);
    });
    const summary = `${formatNumber(countDoneTasks())} من ${formatNumber(today.tasks.length)}`;
    document.querySelector("#task-count").textContent = summary;
    document.querySelector("#profile-tasks").textContent = summary;
    const journalTasksStat = document.querySelector("#journal-tasks-stat");
    if (journalTasksStat) journalTasksStat.textContent = summary;
  }

  function renderGratitudes() {
    const list = document.querySelector("#gratitude-list");
    list.replaceChildren();
    today.gratitudes.forEach((entry) => {
      const item = document.createElement("li");
      item.className = "entry-item";
      item.textContent = entry;
      list.append(item);
    });
  }

  function renderMood() {
    document.querySelectorAll("[data-mood]").forEach((button) => {
      const selected = today.mood === button.dataset.mood;
      button.classList.toggle("selected", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
  }

  function renderSummary() {
    const prayerSummary = `${formatNumber(countDonePrayers())} من ${formatNumber(PRAYERS.length)}`;
    const homeSummary = document.querySelector("#home-prayers");
    if (homeSummary) homeSummary.textContent = prayerSummary;
    const countSalawat=today.counts.salawat;
    document.querySelector("#profile-wird").textContent = countSalawat===1 ? "مرّة واحدة" : countSalawat===2 ? "مرّتان" : formatNumber(countSalawat)+(countSalawat%100>=3 && countSalawat%100<=10 ? " مرّات" : " مرّة");
    document.querySelector("#profile-prayers").textContent = prayerSummary;
    const jWird = document.querySelector("#journal-wird-stat");
    const jPrayers = document.querySelector("#journal-prayers-stat");
    const jCount = document.querySelector("#journal-prayers-count");
    if (jWird) jWird.textContent = formatNumber(today.counts.salawat);
    if (jPrayers) jPrayers.textContent = prayerSummary;
    if (jCount) jCount.textContent = prayerSummary;
  }

  let activeHadithIndex = null;

  function todayHadith() {
    return HADITHS[dayOfYear(getDateKey()) % HADITHS.length];
  }

  function currentDisplayedHadith() {
    if (activeHadithIndex === null) return todayHadith();
    return HADITHS[((activeHadithIndex % HADITHS.length) + HADITHS.length) % HADITHS.length];
  }

  function renderHadithArchiveList(filterQuery = "") {
    const list = document.querySelector("#hadith-library-list");
    if (!list) return;
    const todayIdx = dayOfYear(getDateKey()) % HADITHS.length;
    const q = String(filterQuery || "").trim().replace(/[\u064B-\u065F\u0670]/g, "");
    const frag = document.createDocumentFragment();
    let count = 0;
    HADITHS.forEach((hadith, index) => {
      if (q) {
        const hay = `${hadith.text} ${hadith.source}`.replace(/[\u064B-\u065F\u0670]/g, "");
        if (!hay.includes(q)) return;
      }
      count += 1;
      const article = document.createElement("article");
      article.className = "hadith-library-card";
      if (index === todayIdx) article.classList.add("is-today");
      const text = document.createElement("blockquote");
      const source = document.createElement("a");
      const label = document.createElement("span");
      text.textContent = `«${hadith.text}»`;
      source.href = hadith.url;
      source.target = "_blank";
      source.rel = "noreferrer";
      source.textContent = hadith.source;
      label.className = "today-label";
      label.textContent = index === todayIdx ? "حديث اليوم" : "";
      article.append(label, text, source);
      frag.append(article);
    });
    if (!count) {
      const empty = document.createElement("p");
      empty.className = "privacy-hint";
      empty.textContent = "لم يُعثر على حديث يطابق البحث.";
      frag.append(empty);
    }
    list.replaceChildren(frag);
  }

  let hadithArchiveRendered = false;

  function renderHadiths(animateCard = false) {
    const daily = currentDisplayedHadith();
    const cardEl = document.querySelector("#daily-hadith-card");
    const textEl = document.querySelector("#daily-hadith-text");
    const dailySource = document.querySelector("#daily-hadith-source");
    if (textEl) textEl.textContent = `«${daily.text}»`;
    if (dailySource) {
      dailySource.href = daily.url;
      dailySource.textContent = daily.source;
    }
    if (animateCard && cardEl) {
      cardEl.classList.remove("is-swapping");
      requestAnimationFrame(() => cardEl.classList.add("is-swapping"));
    }
    const summaryEl = document.querySelector("#hadith-archive-summary");
    if (summaryEl) {
      summaryEl.textContent = `أحاديث أخرى صحيحة (${formatNumber(HADITHS.length)} حديثًا)`;
    }
    // Defer building the 123-card archive DOM until the user opens the archive (keeps startup & splash silky 60-90fps!)
    const archiveEl = document.querySelector(".home-hadith-archive");
    if (archiveEl?.open || hadithArchiveRendered) {
      hadithArchiveRendered = true;
      const searchEl = document.querySelector("#hadith-search-input");
      renderHadithArchiveList(searchEl?.value || "");
    }
  }

  function showNextHadith() {
    const todayIdx = dayOfYear(getDateKey()) % HADITHS.length;
    if (activeHadithIndex === null) activeHadithIndex = todayIdx;
    activeHadithIndex = (activeHadithIndex + 1) % HADITHS.length;
    renderHadiths(true);
  }

  function makeDhikrCard(item, itemKey = "") {
    const card = document.createElement("article");
    const text = document.createElement("p");
    const footer = document.createElement("div");
    const validUrl = typeof item.url === "string" && /^https:\/\//i.test(item.url);
    const source = document.createElement(validUrl ? "a" : "small");
    const targetCount = Math.max(1, Number(item.count) || 1);
    const doneCount = Math.min(targetCount, Number(dhikrSessionCounts[itemKey]) || 0);
    const completed = doneCount >= targetCount;
    card.className = `dhikr-text-card${completed ? " is-done" : ""}`;
    text.textContent = item.text;
    footer.className = "dhikr-card-footer";
    const counterBtn = document.createElement("button");
    counterBtn.type = "button";
    counterBtn.className = `dhikr-repeat-btn${completed ? " done" : ""}`;
    counterBtn.dataset.dhikrCountKey = itemKey;
    counterBtn.dataset.dhikrTarget = String(targetCount);
    counterBtn.textContent = completed
      ? `✓ اكتمل (${formatNumber(targetCount)})`
      : `${formatNumber(doneCount)} / ${formatNumber(targetCount)} · اضغط للعد`;
    if (validUrl) {
      source.href = item.url;
      source.target = "_blank";
      source.rel = "noopener noreferrer";
    }
    source.textContent = item.source;
    source.className = "dhikr-source";
    footer.append(counterBtn, source);
    card.append(text, footer);
    return card;
  }


  async function loadDhikrCatalog() {
    try {
      const response = await fetch("./assets/adhkar/catalog.json");
      if (!response.ok) throw new Error("Dhikr data unavailable");
      const catalog = await response.json();
      DHIKR_CATEGORIES = catalog.map((category) => ({
        ...category,
        group: category.group || "مناسبات متنوعة",
        items: category.items.map((item) => ({
          text: item.text,
          count: Math.max(1, Number(item.count) || 1),
          note: `عدد المرات: ${formatNumber(Math.max(1, Number(item.count) || 1))}`,
          source: item.source,
        })),
      }));
      indexChapters();
      renderDhikrCatalog(document.querySelector("#dhikr-search").value);
    } catch {
      const categories = document.querySelector("#dhikr-categories");
      if (!DHIKR_CATEGORIES.length && categories) {
        categories.replaceChildren();
        const message = document.createElement("p");
        message.className = "empty-state";
        message.textContent = "تعذّر تحميل الأذكار. حدّث الصفحة وحاول مرة أخرى.";
        categories.append(message);
      }
    }
  }

  const DHIKR_SVGS = {
    beads: '<svg viewBox="0 0 24 24"><circle cx="12" cy="7" r="2.2"/><circle cx="7" cy="11" r="2"/><circle cx="17" cy="11" r="2"/><circle cx="9" cy="16.5" r="2"/><circle cx="15" cy="16.5" r="2"/><path d="M12 19v3"/></svg>',
    sparkles: '<svg viewBox="0 0 24 24"><path d="M12 3 13.8 8.2 19 10 13.8 11.8 12 17 10.2 11.8 5 10 10.2 8.2 12 3Z"/><path d="M19 16v4M17 18h4"/></svg>',
    prophetic: '<svg viewBox="0 0 24 24"><path d="M12 3v3M5 20h14M6 20v-7a6 6 0 0 1 12 0v7"/><path d="M10 20v-4a2 2 0 1 1 4 0v4"/></svg>',
    tawbah: '<svg viewBox="0 0 24 24"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 8v4l2.5 1.5"/></svg>',
    hands: '<svg viewBox="0 0 24 24"><path d="M7 13v-2.5a1.5 1.5 0 0 1 3 0V14"/><path d="M14 14v-3.5a1.5 1.5 0 0 1 3 0V13"/><path d="M4 13v3a4 4 0 0 0 4 4h2v-5H7.5M20 13v3a4 4 0 0 1-4 4h-2v-5h2.5"/></svg>',
    praise: '<svg viewBox="0 0 24 24"><path d="M12 20c4.5-2.5 7-6.5 7-11a7 7 0 0 0-14 0c0 4.5 2.5 8.5 7 11Z"/><path d="m9 11 2 2 4-4"/></svg>',
    sun: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2.5m0 15V22M4.9 4.9l1.8 1.8m10.6 10.6 1.8 1.8M2 12h2.5m15 0H22M4.9 19.1l1.8-1.8m10.6-10.6 1.8-1.8"/></svg>',
    sunrise: '<svg viewBox="0 0 24 24"><path d="M3 17h18M7 17a5 5 0 0 1 10 0"/><path d="M12 4v4m-5.5.5 2 2M17.5 8.5l-2 2"/></svg>',
    moon: '<svg viewBox="0 0 24 24"><path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5a8.5 8.5 0 1 0 10.7 10.7Z"/></svg>',
    hilal: '<svg viewBox="0 0 24 24"><path d="M15.5 5.2A7 7 0 1 0 19 16.5a5.8 5.8 0 0 1-3.5-11.3Z"/><path d="m17 6 .8 1.8 1.8.8-1.8.8L17 11.2l-.8-1.8-1.8-.8 1.8-.8Z"/></svg>',
    sleep: '<svg viewBox="0 0 24 24"><path d="M3 17h18v-4a2 2 0 0 0-2-2H8V9a2 2 0 0 0-2-2H3v10Zm0 0v3m18-3v3"/><path d="M14 5h4l-4 4h4"/></svg>',
    dream: '<svg viewBox="0 0 24 24"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.5"/></svg>',
    wudu: '<svg viewBox="0 0 24 24"><path d="M12 3s6 6.8 6 11a6 6 0 1 1-12 0c0-4.2 6-11 6-11Z"/><path d="M9.5 14.5a2.5 2.5 0 0 0 2.5 2.5"/></svg>',
    adhan: '<svg viewBox="0 0 24 24"><path d="M11 5 6 9H3v6h3l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7m3-9.5a8.5 8.5 0 0 1 0 12"/></svg>',
    mosque: '<svg viewBox="0 0 24 24"><path d="M4 21h16M6 21V11l6-5 6 5v10"/><path d="M10 21v-4a2 2 0 1 1 4 0v4"/><path d="M12 3v3"/></svg>',
    walk: '<svg viewBox="0 0 24 24"><circle cx="13" cy="5" r="2"/><path d="M10 21 12 14l3 2.5V21M7 13l3-4 4 1 3 3"/></svg>',
    prayerMat: '<svg viewBox="0 0 24 24"><rect x="6" y="4" width="12" height="16" rx="1.5"/><path d="M9 17V9l3-2.5L15 9v8M6 20v2m4-2v2m4-2v2m4-2v2"/></svg>',
    sujood: '<svg viewBox="0 0 24 24"><path d="M3 19h18"/><path d="M6 19c1-4 4-6 7-5l4 3"/><circle cx="18" cy="15.5" r="1.8"/></svg>',
    tashahhud: '<svg viewBox="0 0 24 24"><path d="M9 12V5a1.5 1.5 0 0 1 3 0v6"/><path d="M12 10h2.5a1.5 1.5 0 0 1 0 3H12m0 0h2.5a1.5 1.5 0 0 1 0 3H11a4 4 0 0 1-4-4v-1a2 2 0 0 1 2-2Z"/></svg>',
    greeting: '<svg viewBox="0 0 24 24"><circle cx="6.5" cy="7" r="2"/><path d="M4 20v-4a2.5 2.5 0 0 1 2.5-2.5H8l3.5-2.5"/><circle cx="17.5" cy="7" r="2"/><path d="M20 20v-4a2.5 2.5 0 0 0-2.5-2.5H16l-2.5-1.5"/></svg>',
    home: '<svg viewBox="0 0 24 24"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M10 21v-6h4v6"/></svg>',
    doorOut: '<svg viewBox="0 0 24 24"><path d="M14 21H5V4h9v4M10 12h11m-3-3 3 3-3 3"/></svg>',
    clothes: '<svg viewBox="0 0 24 24"><path d="m8 4 4 2 4-2 5 4-2.5 3.5L16 10v10H8V10L5.5 11.5 3 8l5-4Z"/></svg>',
    keyDoor: '<svg viewBox="0 0 24 24"><circle cx="8" cy="12" r="4"/><path d="M12 12h9m-3 0v3m-3-3v2"/></svg>',
    compass: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><polygon points="15.5 8.5 13.5 13.5 8.5 15.5 10.5 10.5 15.5 8.5"/></svg>',
    ride: '<svg viewBox="0 0 24 24"><path d="M5 14h14l-1.5-5h-11L5 14Zm0 0v4m14-4v4"/><circle cx="7.5" cy="17.5" r="1.5"/><circle cx="16.5" cy="17.5" r="1.5"/></svg>',
    market: '<svg viewBox="0 0 24 24"><path d="M5 9h14l-1.2 10H6.2L5 9Z"/><path d="M9 9V6a3 3 0 0 1 6 0v3"/></svg>',
    wind: '<svg viewBox="0 0 24 24"><path d="M3 8h11a2.5 2.5 0 1 0-2.5-2.5M3 12h15a2.5 2.5 0 1 1-2.5 2.5M3 16h8a2 2 0 1 1-2 2"/></svg>',
    thunder: '<svg viewBox="0 0 24 24"><path d="M6.5 14a4 4 0 0 1-.4-7.9A5.5 5.5 0 0 1 17 7.5a3.5 3.5 0 0 1 .5 6.5"/><path d="m13 11-3 5h4l-2 5"/></svg>',
    istisqa: '<svg viewBox="0 0 24 24"><path d="M6 12a5 5 0 0 1 10-1h1a3 3 0 0 1 0 6H6"/><path d="M9 20v-4m3 4v-5m3 5v-4"/><path d="M12 3v3"/></svg>',
    rain: '<svg viewBox="0 0 24 24"><path d="M6.5 13a4 4 0 0 1-.4-7.9A5.5 5.5 0 0 1 17 6.5a3.5 3.5 0 0 1 .5 6.5"/><path d="M8 16.5 7 19.5M12 16.5l-1 3M16 16.5l-1 3"/></svg>',
    sprout: '<svg viewBox="0 0 24 24"><path d="M12 21V11"/><path d="M12 14c0-4 3-7 7-7 0 4-3 7-7 7Z"/><path d="M12 12c0-3.5-2.5-6-6-6 0 3.5 2.5 6 6 6Z"/></svg>',
    sunCloud: '<svg viewBox="0 0 24 24"><circle cx="8.5" cy="8" r="3"/><path d="M8.5 3v1.2M4 8H2.8M5.3 4.8l.9.9"/><path d="M8 18h9a3.5 3.5 0 0 0 .5-6.95A4.8 4.8 0 0 0 8.5 12a3 3 0 0 0-.5 6Z"/></svg>',
    food: '<svg viewBox="0 0 24 24"><path d="M4 12h16a8 8 0 0 1-16 0Z"/><path d="M8 8c0-1.5 1.5-1.5 1.5-3M12 8c0-1.5 1.5-1.5 1.5-3M16 8c0-1.5 1.5-1.5 1.5-3"/></svg>',
    iftar: '<svg viewBox="0 0 24 24"><path d="M16.5 4.5a5 5 0 1 0 3 9.2 4.2 4.2 0 0 1-3-9.2Z"/><path d="M4 16h14v1.5a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V16Z"/></svg>',
    cup: '<svg viewBox="0 0 24 24"><path d="M5 8h11v7a5 5 0 0 1-10 0V8Z"/><path d="M16 10h2.5a2 2 0 0 1 0 4H16"/><path d="M7 20h7"/></svg>',
    fruit: '<svg viewBox="0 0 24 24"><path d="M12 7c3.5 0 6 2.6 6 6.2S15.3 20 12 20s-6-3.2-6-6.8S8.5 7 12 7Z"/><path d="M12 7c0-2 1.2-3.5 3-4"/></svg>',
    heart: '<svg viewBox="0 0 24 24"><path d="M12 20s-7-4.5-7-9.8A4.2 4.2 0 0 1 12 7.2a4.2 4.2 0 0 1 7 3c0 5.3-7 9.8-7 9.8Z"/></svg>',
    pulse: '<svg viewBox="0 0 24 24"><path d="M3 12h4l2.5-5 4 10L16 12h5"/></svg>',
    scale: '<svg viewBox="0 0 24 24"><path d="M12 4v16M7 20h10M5 8h14"/><path d="m5 8-2.5 5h5L5 8Zm14 0-2.5 5h5L19 8Z"/></svg>',
    candle: '<svg viewBox="0 0 24 24"><path d="M12 3c1.5 1.8 1.5 3.2 0 4.5-1.5-1.3-1.5-2.7 0-4.5Z"/><rect x="8.5" y="10" width="7" height="11" rx="1.5"/></svg>',
    baby: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.5"/><path d="M5.5 20a6.5 6.5 0 0 1 13 0"/><path d="M12 4.5V3"/></svg>',
    rings: '<svg viewBox="0 0 24 24"><circle cx="9" cy="13" r="4.5"/><circle cx="15" cy="13" r="4.5"/><path d="m12 5 1 2h-2l1-2Z"/></svg>',
    sneeze: '<svg viewBox="0 0 24 24"><path d="M4 14c3-1 5-4 8-8 2 1.5 4 2.5 7 3-2 3-5 5-9 6l-6-1Z"/><path d="M14 19c2-.5 3.5-1.5 5-3"/></svg>',
    soundAlert: '<svg viewBox="0 0 24 24"><path d="M12 4v8m-4-6v6m8-6v6M5 17a7 7 0 0 0 14 0"/></svg>',
    shield: '<svg viewBox="0 0 24 24"><path d="M12 3 5 6v6c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6l-7-3Z"/><path d="m9.5 12 1.8 1.8 3.4-3.6"/></svg>',
    kaaba: '<svg viewBox="0 0 24 24"><path d="M4 7.5 12 4l8 3.5v9L12 20l-8-3.5v-9Z"/><path d="M4 11l8 3.5 8-3.5"/></svg>',
    mountain: '<svg viewBox="0 0 24 24"><path d="M3 19 9.5 7l4.2 6.5 2.3-3L21 19H3Z"/></svg>',
    bookOpen: '<svg viewBox="0 0 24 24"><path d="M2 6.5A2.5 2.5 0 0 1 4.5 4H12v16H4.5A2.5 2.5 0 0 0 2 22V6.5ZM22 6.5A2.5 2.5 0 0 0 19.5 4H12v16h7.5a2.5 2.5 0 0 1 2.5 2V6.5Z"/></svg>',
    gift: '<svg viewBox="0 0 24 24"><rect x="4" y="10" width="16" height="10" rx="1.5"/><path d="M12 10v10M4 10V7h16v3M12 7c-2-2-4-2.5-4-1s2 1 4 1Zm0 0c2-2 4-2.5 4-1s-2 1-4 1Z"/></svg>',
    smile: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M8.5 14a4.2 4.2 0 0 0 7 0"/><path d="M9 10h.01M15 10h.01"/></svg>',
  };

  const DHIKR_ID_ICONS = {
    "prophetic-tasbeeh-treasures": ["beads", "olive"],
    "prophetic-hawqala": ["sparkles", "gold"],
    "prophetic-salawat": ["prophetic", "gold"],
    "prophetic-istighfar-wide": ["tawbah", "teal"],
    "prophetic-jawami": ["hands", "olive"],
    "prophetic-relief-protection": ["shield", "indigo"],
    "prophetic-praise-thanks": ["praise", "gold"],
    wake: ["sunrise", "gold"],
    morning: ["sun", "gold"],
    evening: ["moon", "indigo"],
    sleep: ["sleep", "indigo"],
    "sleep-turn": ["dream", "indigo"],
    "wudu-before": ["wudu", "sky"],
    "wudu-after": ["wudu", "teal"],
    adhan: ["adhan", "olive"],
    "mosque-go": ["walk", "olive"],
    "mosque-in": ["mosque", "olive"],
    "mosque-out": ["doorOut", "teal"],
    "after-prayer": ["beads", "olive"],
    istikhara: ["compass", "gold"],
    "home-out": ["doorOut", "teal"],
    "home-in": ["home", "olive"],
    clothes: ["clothes", "sky"],
    "khala-in": ["keyDoor", "indigo"],
    "khala-out": ["keyDoor", "teal"],
    riding: ["ride", "sky"],
    travel: ["compass", "sky"],
    "travel-return": ["home", "gold"],
    worry: ["heart", "rose"],
    karb: ["shield", "rose"],
    debt: ["scale", "gold"],
    pain: ["pulse", "rose"],
    sick: ["heart", "teal"],
    anger: ["tawbah", "rose"],
    "gathering-end": ["tawbah", "olive"],
    istighfar: ["tawbah", "teal"],
    salawat: ["prophetic", "gold"],
    "hisn-3": ["clothes", "sky"],
    "hisn-4": ["gift", "gold"],
    "hisn-5": ["clothes", "indigo"],
    "hisn-16": ["prayerMat", "olive"],
    "hisn-17": ["sujood", "olive"],
    "hisn-18": ["walk", "teal"],
    "hisn-19": ["sujood", "gold"],
    "hisn-20": ["prayerMat", "teal"],
    "hisn-21": ["bookOpen", "olive"],
    "hisn-22": ["tashahhud", "gold"],
    "hisn-23": ["prophetic", "gold"],
    "hisn-24": ["hands", "olive"],
    "hisn-31": ["sleep", "indigo"],
    "hisn-32": ["dream", "indigo"],
    "hisn-33": ["hands", "indigo"],
    "hisn-34": ["beads", "olive"],
    "hisn-37": ["shield", "rose"],
    "hisn-38": ["shield", "indigo"],
    "hisn-39": ["shield", "rose"],
    "hisn-40": ["shield", "teal"],
    "hisn-41": ["compass", "indigo"],
    "hisn-43": ["bookOpen", "indigo"],
    "hisn-44": ["sparkles", "teal"],
    "hisn-45": ["tawbah", "rose"],
    "hisn-46": ["shield", "indigo"],
    "hisn-47": ["praise", "gold"],
    "hisn-48": ["baby", "gold"],
    "hisn-49": ["baby", "teal"],
    "hisn-51": ["heart", "teal"],
    "hisn-52": ["pulse", "rose"],
    "hisn-53": ["candle", "indigo"],
    "hisn-54": ["heart", "rose"],
    "hisn-55": ["candle", "indigo"],
    "hisn-56": ["hands", "indigo"],
    "hisn-57": ["baby", "indigo"],
    "hisn-58": ["candle", "rose"],
    "hisn-59": ["candle", "indigo"],
    "hisn-60": ["hands", "rose"],
    "hisn-61": ["candle", "teal"],
    "hisn-62": ["wind", "sky"],
    "hisn-63": ["thunder", "indigo"],
    "hisn-64": ["istisqa", "sky"],
    "hisn-65": ["rain", "sky"],
    "hisn-66": ["sprout", "olive"],
    "hisn-67": ["sunCloud", "gold"],
    "hisn-68": ["hilal", "gold"],
    "hisn-69": ["iftar", "gold"],
    "hisn-70": ["food", "olive"],
    "hisn-71": ["praise", "olive"],
    "hisn-72": ["cup", "gold"],
    "hisn-73": ["cup", "sky"],
    "hisn-74": ["gift", "gold"],
    "hisn-75": ["iftar", "teal"],
    "hisn-76": ["smile", "olive"],
    "hisn-77": ["fruit", "gold"],
    "hisn-78": ["sneeze", "sky"],
    "hisn-79": ["sneeze", "teal"],
    "hisn-80": ["rings", "gold"],
    "hisn-81": ["rings", "rose"],
    "hisn-82": ["heart", "rose"],
    "hisn-84": ["praise", "teal"],
    "hisn-85": ["tawbah", "olive"],
    "hisn-87": ["greeting", "olive"],
    "hisn-88": ["gift", "gold"],
    "hisn-89": ["bookOpen", "rose"],
    "hisn-90": ["heart", "rose"],
    "hisn-91": ["scale", "teal"],
    "hisn-92": ["scale", "gold"],
    "hisn-93": ["shield", "olive"],
    "hisn-94": ["praise", "gold"],
    "hisn-95": ["sun", "teal"],
    "hisn-98": ["mountain", "olive"],
    "hisn-99": ["market", "gold"],
    "hisn-100": ["ride", "rose"],
    "hisn-101": ["greeting", "sky"],
    "hisn-102": ["compass", "teal"],
    "hisn-103": ["sparkles", "olive"],
    "hisn-104": ["sunrise", "indigo"],
    "hisn-105": ["home", "teal"],
    "hisn-107": ["smile", "gold"],
    "hisn-109": ["greeting", "gold"],
    "hisn-110": ["greeting", "teal"],
    "hisn-111": ["soundAlert", "gold"],
    "hisn-112": ["moon", "rose"],
    "hisn-113": ["hands", "teal"],
    "hisn-114": ["smile", "teal"],
    "hisn-115": ["praise", "olive"],
    "hisn-116": ["kaaba", "gold"],
    "hisn-117": ["kaaba", "olive"],
    "hisn-118": ["kaaba", "teal"],
    "hisn-119": ["mountain", "gold"],
    "hisn-120": ["mountain", "olive"],
    "hisn-121": ["hilal", "indigo"],
    "hisn-122": ["sparkles", "rose"],
    "hisn-123": ["smile", "gold"],
    "hisn-124": ["sujood", "gold"],
    "hisn-126": ["sparkles", "teal"],
    "hisn-127": ["shield", "rose"],
    "hisn-128": ["praise", "teal"],
    "hisn-129": ["shield", "indigo"],
    "hisn-131": ["beads", "olive"],
    "hisn-132": ["beads", "gold"],
    "hisn-133": ["sparkles", "olive"],
  };

  function dhikrCategoryVisual(category = {}) {
    const mapped = DHIKR_ID_ICONS[category.id];
    if (mapped) return { svg: DHIKR_SVGS[mapped[0]] || DHIKR_SVGS.sparkles, tint: mapped[1] || "olive" };
    const t = `${category.title || ""} ${category.group || ""}`;
    if (/إفشاء السلام|يرد السلام/.test(t)) return { svg: DHIKR_SVGS.greeting, tint: "gold" };
    if (/الريح/.test(t)) return { svg: DHIKR_SVGS.wind, tint: "sky" };
    if (/الرعد/.test(t)) return { svg: DHIKR_SVGS.thunder, tint: "indigo" };
    if (/الاستسقاء/.test(t)) return { svg: DHIKR_SVGS.istisqa, tint: "sky" };
    if (/بعد نزول المطر/.test(t)) return { svg: DHIKR_SVGS.sprout, tint: "olive" };
    if (/المطر/.test(t)) return { svg: DHIKR_SVGS.rain, tint: "sky" };
    if (/الاستصحاء/.test(t)) return { svg: DHIKR_SVGS.sunCloud, tint: "gold" };
    if (/الهلال/.test(t)) return { svg: DHIKR_SVGS.hilal, tint: "gold" };
    if (/صباح|استيقاظ/.test(t)) return { svg: DHIKR_SVGS.sun, tint: "gold" };
    if (/مساء|نوم|فزع/.test(t)) return { svg: DHIKR_SVGS.moon, tint: "indigo" };
    if (/طعام|أكل|إفطار/.test(t)) return { svg: DHIKR_SVGS.food, tint: "olive" };
    if (/سفر|ركوب/.test(t)) return { svg: DHIKR_SVGS.compass, tint: "sky" };
    return { svg: DHIKR_SVGS.sparkles, tint: "olive" };
  }

  let activeDhikrReaderCategory = null;
  let dhikrReaderFontStep = 0;

  function updateDhikrReaderProgress() {
    if (!activeDhikrReaderCategory) return;
    const items = activeDhikrReaderCategory.items || [];
    let completed = 0;
    items.forEach((item, idx) => {
      const key = `${activeDhikrReaderCategory.id || activeDhikrReaderCategory.title}:${idx}`;
      const target = Math.max(1, Number(item.count) || 1);
      if ((Number(dhikrSessionCounts[key]) || 0) >= target) completed++;
    });
    const progEl = document.querySelector("#dhikr-reader-progress-text");
    const barEl = document.querySelector("#dhikr-reader-bar-fill");
    const pct = items.length ? Math.round((completed / items.length) * 100) : 0;
    if (progEl) progEl.textContent = `${formatNumber(completed)} من ${formatNumber(items.length)} ذكرًا · ${formatNumber(pct)}٪`;
    if (barEl) barEl.style.width = `${pct}%`;
  }

  function renderDhikrReaderCards() {
    const listEl = document.querySelector("#dhikr-reader-list");
    if (!listEl || !activeDhikrReaderCategory) return;
    listEl.replaceChildren();
    const fontSizes = [20, 23, 26];
    listEl.style.setProperty("--dhikr-reader-size", `${fontSizes[dhikrReaderFontStep % fontSizes.length]}px`);
    const circumference = 2 * Math.PI * 24;

    (activeDhikrReaderCategory.items || []).forEach((item, idx) => {
      const key = `${activeDhikrReaderCategory.id || activeDhikrReaderCategory.title}:${idx}`;
      const target = Math.max(1, Number(item.count) || 1);
      const done = Math.min(target, Number(dhikrSessionCounts[key]) || 0);
      const completed = done >= target;

      const card = document.createElement("article");
      card.className = `dhikr-v2-card${completed ? " is-done" : ""}`;
      card.dataset.dhikrV2Key = key;
      card.dataset.dhikrV2Target = String(target);
      card.dataset.dhikrV2Index = String(idx);

      const textP = document.createElement("p");
      textP.className = "dhikr-v2-text";
      textP.textContent = item.text;

      const foot = document.createElement("div");
      foot.className = "dhikr-v2-foot";
      const meta = document.createElement("div");
      meta.className = "dhikr-v2-meta";
      const src = document.createElement("small");
      src.className = "dhikr-v2-source";
      src.textContent = item.source || `التكرار: ${formatNumber(target)}`;
      meta.append(src);

      const ratio = target > 0 ? Math.min(1, done / target) : 1;
      const offset = circumference * (1 - ratio);
      const ringWrap = document.createElement("div");
      ringWrap.className = "dhikr-v2-ring-wrap";
      ringWrap.innerHTML = `<svg class="dhikr-v2-ring-svg" viewBox="0 0 56 56" aria-hidden="true"><circle class="dhikr-v2-ring-bg" cx="28" cy="28" r="24"/><circle class="dhikr-v2-ring-fg" cx="28" cy="28" r="24" stroke-dasharray="${circumference.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"/></svg><span class="dhikr-v2-ring-num">${completed ? "✓" : `${formatNumber(done)}/${formatNumber(target)}`}</span>`;

      foot.append(meta, ringWrap);
      card.append(textP, foot);
      listEl.append(card);
    });
    updateDhikrReaderProgress();
  }

  function openDhikrReader(category) {
    if (!category) return;
    activeDhikrReaderCategory = category;
    const modal = document.querySelector("#dhikr-reader-modal");
    const titleEl = document.querySelector("#dhikr-reader-title");
    if (titleEl) titleEl.textContent = category.title;
    renderDhikrReaderCards();
    if (modal) modal.hidden = false;
    const listEl = document.querySelector("#dhikr-reader-list");
    if (listEl) listEl.scrollTop = 0;
  }

  function closeDhikrReader() {
    const modal = document.querySelector("#dhikr-reader-modal");
    if (modal) modal.hidden = true;
    activeDhikrReaderCategory = null;
  }

  // Only the index changes. Keep the original text, IDs, references and counters.
  let chapterPage = 0;
  let topic = "ورد اليوم";
  const chapterMap = new Map();
  const daily = ["after-prayer","sleep","wake","prophetic-istighfar-wide","prophetic-salawat"];
  const chapterSearch = document.querySelector("#dhikr-search");
  const chapterFilter = document.querySelector("#chapter-filter");
  const chapterPager = document.querySelector("#chapter-pager");

  function chapterTopic(c) {
    const n = Number(c.id.replace(/^hisn-/, ""));
    if (n <= 5) return "البيت واليوم";
    if (n <= 24 || n === 33 || n === 34 || n === 43) return "الصلاة";
    if (n <= 32) return "النوم والاستيقاظ";
    if (n <= 47 || [89,93,95,126,127,129].includes(n)) return "الكرب والتحصين";
    if ([48,49,80,81,82].includes(n)) return "الأسرة";
    if (n <= 52) return "المرض والشفاء";
    if (n <= 61) return "الجنائز والتعزية";
    if (n <= 68 || n === 111 || n === 112) return "المطر والظواهر الطبيعية";
    if (n <= 77 || n === 128) return "الطعام والصيام";
    if (n >= 98 && n <= 105) return "السفر";
    if (n >= 116 && n <= 122) return "الحج والعمرة";
    if (n <= 124 || n === 133) return "الآداب والمعاملات";
    if (["pain","sick"].includes(c.id)) return "المرض والشفاء";
    if (["wake","sleep","sleep-turn"].includes(c.id)) return "النوم والاستيقاظ";
    return ({"يومي":"الصباح والمساء","أدب وذكر جامع":"الآداب والمعاملات","الكرب والشفاء":"الكرب والتحصين"})[c.group] || c.group;
  }

  function indexChapters() {
    const catalog = DHIKR_CATEGORIES;
    chapterMap.clear();
    chapterMap.set("ورد اليوم",daily.map(id=>catalog.find(c=>c.id===id)).filter(Boolean));
    chapterMap.set("كل الأبواب",catalog);
    for (const c of catalog) {
      const key = chapterTopic(c);
      if (!chapterMap.has(key)) chapterMap.set(key, []);
      chapterMap.get(key).push(c);
      c.searchTitle = normalizeArabicForSearch(c.title);
      c.searchText = c.items.map(it=>normalizeArabicForSearch(it.text+" "+(it.source||"")));
    }
    document.querySelectorAll("#day-pair button").forEach(btn=>btn.disabled=false);
  }

  chapterFilter.addEventListener("click",()=>{
    openPickerSheet({
      title:"تصفّح الأذكار حسب الموضوع",
      searchPlaceholder:"ابحث عن موضوع",
      selectedValue:topic,
      groups:[{options:Array.from(chapterMap,([value])=>({value,title:value}))}],
      onSelect:value=>{
        topic=value;
        chapterPage=0;
        chapterSearch.value="";
        renderDhikrCatalog();
        chapterFilter.focus({preventScroll:true});
      }
    });
  });

  document.querySelector("#chapter-total").onclick=()=>{topic="كل الأبواب"; chapterPage=0; renderDhikrCatalog();};
  for (const step of [-1,1]) {
    document.querySelector(step<0?"#chapter-prev":"#chapter-next").onclick=()=>{
      chapterPage+=step;
      renderDhikrCatalog(chapterSearch.value);
      const head = chapterFilter.closest(".chapters-head");
      if (head.getBoundingClientRect().top<0) head.scrollIntoView({block:"start",behavior:"instant"});
    };
  }
  function renderDhikrCatalog(query="") {
    const key=normalizeArabicForSearch(query);
    const list=document.querySelector("#dhikr-categories");
    const items=key ? DHIKR_CATEGORIES.filter(c=>c.searchTitle.includes(key) || c.searchText.some(t=>t.includes(key)))
      .sort((a,b)=>Number(b.searchTitle.includes(key))-Number(a.searchTitle.includes(key))) : chapterMap.get(topic) || [];
    document.querySelector("#day-pair").hidden=Boolean(key) || topic!=="ورد اليوم";
    chapterFilter.querySelector("span").textContent=key?"نتائج البحث":topic;
    const total=document.querySelector("#chapter-total");
    total.disabled=Boolean(key) || topic!=="ورد اليوم";
    total.textContent=topic==="ورد اليوم" && !key ? "كل الأبواب ("+formatNumber(DHIKR_CATEGORIES.length)+")" : "الأبواب  "+formatNumber(items.length);
    const size=5;
    const pages=Math.ceil(items.length/size);
    chapterPage=Math.max(0,Math.min(chapterPage,pages-1));
    list.replaceChildren();
    if(!items.length) {
      list.textContent="لم نجد هذا الذكر. جرّب كلمة أخرى.";
    }
    for(const c of items.slice(chapterPage*size,(chapterPage+1)*size)) {
      const button=document.createElement("button");
      button.type="button";
      const icon=document.createElement("span");
      icon.className="chapter-icon";
      icon.setAttribute("aria-hidden","true");
      icon.innerHTML=dhikrCategoryVisual(c).svg;
      const label=document.createElement("span");
      const shortTitles={"after-prayer":"أذكار بعد الصلاة","wake":"أذكار الاستيقاظ","prophetic-istighfar-wide":"الاستغفار والتوبة","prophetic-salawat":"الصلاة على النبي ﷺ"};
      label.textContent=topic==="ورد اليوم" && !key ? shortTitles[c.id] || c.title : c.title;
      const count=document.createElement("small");
      count.textContent=formatNumber(c.items.length);
      count.setAttribute("aria-label","عدد الأذكار "+count.textContent);
      const arrow=document.querySelector("#chapter-next svg").cloneNode(true);
      arrow.setAttribute("aria-hidden","true");
      button.append(icon,label,count,arrow);
      button.onclick=()=>{
        chapterSearch.blur();
        openDhikrReader(c);
        if(key && !c.searchTitle.includes(key)){
          const idx=c.searchText.findIndex(t=>t.includes(key));
          const reader=document.querySelector("#dhikr-reader-list");
          const target=reader.children[idx];
          if(target) reader.scrollTop=target.getBoundingClientRect().top-reader.getBoundingClientRect().top;
        }
      };
      list.append(button);
    }
    chapterPager.hidden=pages<=1;
    chapterPager.querySelector("span").textContent=formatNumber(chapterPage+1)+" من "+formatNumber(pages);
    document.querySelector("#chapter-prev").disabled=chapterPage===0;
    document.querySelector("#chapter-next").disabled=chapterPage>=pages-1;
  }

  async function loadSeerahCatalog() {
    try {
      const response = await fetch("./assets/seerah/catalog.json");
      if (!response.ok) throw new Error("Seerah catalog unavailable");
      const catalog = await response.json();
      if (Array.isArray(catalog) && catalog.length) {
        SEERAH_SERIES = catalog;
        renderVideos();
      }
    } catch {
      renderVideos();
    }
  }

  function formatWatchedTime(seconds = 0) {
    const total = Math.max(0, Math.floor(seconds));
    const mins = Math.floor(total / 60);
    const secs = total % 60;
    return `${formatNumber(mins)}:${String(formatNumber(secs)).padStart(2, "٠")}`;
  }

  function renderSeerahReminder() {
    const card = document.querySelector("#seerah-last-reminder");
    if (!card) return;
    const last = data.preferences.lastSeerahWatch;
    if (!last || !last.episodeTitle) {
      card.hidden = true;
      return;
    }
    document.querySelector("#seerah-reminder-title").textContent = `${last.teacher} · الحلقة ${formatNumber((last.episodeIndex ?? 0) + 1)}: ${last.episodeTitle}`;
    document.querySelector("#seerah-reminder-meta").textContent = last.seconds > 5
      ? `توقفت عند الدقيقة ${formatWatchedTime(last.seconds)} — اضغط للاستكمال من نفس الموضع`
      : "آخر درس فتحته في السيرة النبوية";
    card.hidden = false;
  }

  function syncCarouselState(carousel, counterEl, prevBtn, nextBtn, rangeWrap, total) {
    if (!carousel || !total) return;
    const slides = carousel.children;
    if (!slides.length) return;
    const mid = carousel.getBoundingClientRect().left + (carousel.clientWidth / 2);
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < slides.length; i += 1) {
      const rect = slides[i].getBoundingClientRect();
      const dist = Math.abs((rect.left + rect.width / 2) - mid);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    if (counterEl) counterEl.textContent = `الحلقة ${formatNumber(bestIdx + 1)} من ${formatNumber(total)}`;
    if (prevBtn) prevBtn.disabled = bestIdx <= 0;
    if (nextBtn) nextBtn.disabled = bestIdx >= total - 1;
    if (rangeWrap) {
      const chunkIdx = Math.floor(bestIdx / 10);
      rangeWrap.querySelectorAll("[data-ep-chunk]").forEach((btn) => {
        btn.classList.toggle("is-active", Number(btn.dataset.epChunk) === chunkIdx);
      });
    }
  }

  function scrollCarouselToSlide(carousel, slideIndex, behavior = "smooth") {
    const slide = carousel?.children?.[slideIndex];
    if (slide) slide.scrollIntoView({ behavior, block: "nearest", inline: "center" });
  }

  function renderVideos() {
    renderSeerahReminder();
    const list = document.querySelector("#seerah-video-list");
    if (!list) return;
    const openKeys = new Set(
      Array.from(list.querySelectorAll("details.video-series[open]")).map((el) => el.id)
    );
    list.replaceChildren();
    SEERAH_SERIES.forEach((series, seriesIndex) => {
      const group = document.createElement("details");
      const heading = document.createElement("summary");
      const title = document.createElement("strong");
      const subtitle = document.createElement("span");
      const description = document.createElement("p");
      const actions = document.createElement("div");
      const channelLink = document.createElement("a");
      const wrap = document.createElement("div");
      const carousel = document.createElement("ol");
      const seriesKey = series.id || series.playlistId || series.teacher;
      const progress = data.preferences.seerahProgress?.[seriesKey] || (series.playlistId ? data.preferences.seerahProgress?.[series.playlistId] : null);
      group.className = "video-series";
      group.id = `seerah-series-${seriesIndex + 1}`;
      group.open = openKeys.has(group.id);
      group.dataset.seriesIndex = String(seriesIndex);
      heading.className = "video-series-heading";
      title.textContent = series.teacher;
      const epList = series.episodes || [];
      const epCount = epList.length;
      subtitle.textContent = (series.subtitle ? String(series.subtitle).replace(/\d+/g, (m) => formatNumber(Number(m))) : "") || (epCount ? `${formatNumber(epCount)} حلقة مرتبة` : "قائمة الحلقات بترتيب القناة");
      description.className = "series-description";
      description.textContent = series.description || "سلسلة السيرة النبوية كاملة بالترتيب من البداية.";
      actions.className = "series-actions";
      channelLink.href = series.playlistUrl;
      channelLink.target = "_blank";
      channelLink.rel = "noopener noreferrer";
      channelLink.className = "youtube-link";
      channelLink.textContent = "افتح القائمة على YouTube ↗";
      if (progress && typeof progress.index === "number") {
        const resume = document.createElement("button");
        resume.type = "button";
        resume.className = "button button-olive";
        resume.dataset.resumeSeries = String(seriesIndex);
        const stoppedAt = progress.seconds > 5 ? ` (${formatWatchedTime(progress.seconds)})` : "";
        resume.textContent = `استكمل الحلقة ${formatNumber(progress.index + 1)}${stoppedAt}`;
        actions.append(resume);
      }
      actions.append(channelLink);

      wrap.className = "episode-carousel-wrap";
      carousel.className = "episode-carousel";
      carousel.id = `seerah-episodes-${seriesIndex + 1}`;
      heading.append(title, subtitle);

      let initialFocusIdx = 0;
      epList.forEach((episode, episodeIndex) => {
        const item = document.createElement("li");
        item.className = "episode-slide";
        const card = document.createElement("article");
        const number = document.createElement("span");
        const content = document.createElement("div");
        const episodeTitle = document.createElement("strong");
        const epActions = document.createElement("div");
        const play = document.createElement("button");
        const link = document.createElement("a");
        const isStoppedHere = progress?.videoId === episode.id || progress?.index === episodeIndex;
        if (isStoppedHere) initialFocusIdx = episodeIndex;
        card.className = `episode-card${isStoppedHere ? " episode-card-current" : ""}`;
        number.className = "episode-number";
        number.textContent = formatNumber(episode.order || episodeIndex + 1).padStart(2, "٠");
        content.className = "episode-copy";
        episodeTitle.textContent = episode.title;
        if (isStoppedHere && progress) {
          const resume = document.createElement("small");
          resume.className = "episode-resume-note";
          resume.textContent = progress.seconds > 5
            ? `آخر موضع: الدقيقة ${formatWatchedTime(progress.seconds)}`
            : "آخر حلقة توقفت عندها";
          content.append(episodeTitle, resume);
        } else {
          content.append(episodeTitle);
        }
        epActions.className = "episode-actions";
        play.type = "button";
        play.className = "button button-outline";
        play.dataset.video = episode.id;
        play.dataset.seriesIndex = String(seriesIndex);
        play.dataset.episodeIndex = String(episodeIndex);
        play.textContent = isStoppedHere && progress?.seconds > 5 ? "استكمل من الموضع ←" : "شغّل داخل التطبيق ←";
        link.href = `https://www.youtube.com/watch?v=${encodeURIComponent(episode.id)}${series.playlistId && !series.reversedOnYoutube ? `&list=${encodeURIComponent(series.playlistId)}` : ""}`;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.className = "youtube-link";
        link.textContent = "فتح على YouTube ↗";
        epActions.append(play, link);
        card.append(number, content, epActions);
        item.append(card);
        carousel.append(item);
      });

      if (epCount) {
        const nav = document.createElement("div");
        nav.className = "episode-carousel-nav";
        const prevBtn = document.createElement("button");
        prevBtn.type = "button";
        prevBtn.className = "episode-carousel-btn";
        prevBtn.textContent = "→ السابقة";
        const counterEl = document.createElement("span");
        counterEl.className = "episode-carousel-counter";
        counterEl.textContent = `الحلقة ${formatNumber(initialFocusIdx + 1)} من ${formatNumber(epCount)}`;
        const nextBtn = document.createElement("button");
        nextBtn.type = "button";
        nextBtn.className = "episode-carousel-btn";
        nextBtn.textContent = "التالية ←";
        nav.append(prevBtn, counterEl, nextBtn);

        let rangeWrap = null;
        if (epCount > 10) {
          rangeWrap = document.createElement("div");
          rangeWrap.className = "episode-range-pills";
          rangeWrap.setAttribute("aria-label", "الانتقال السريع للحلقات");
          const chunkCount = Math.ceil(epCount / 10);
          for (let c = 0; c < chunkCount; c += 1) {
            const startNum = c * 10 + 1;
            const endNum = Math.min(epCount, (c + 1) * 10);
            const chip = document.createElement("button");
            chip.type = "button";
            chip.className = `episode-range-chip${c === Math.floor(initialFocusIdx / 10) ? " is-active" : ""}`;
            chip.dataset.epChunk = String(c);
            chip.textContent = `${formatNumber(startNum)}–${formatNumber(endNum)}`;
            chip.addEventListener("click", () => {
              scrollCarouselToSlide(carousel, c * 10);
            });
            rangeWrap.append(chip);
          }
        }

        const note = document.createElement("p");
        note.className = "episode-carousel-note";
        note.textContent = series.reversedOnYoutube
          ? `اسحب يمينًا ويسارًا للتقليب بين ${formatNumber(epCount)} حلقة (مرتبة تصاعديًا).`
          : `اسحب يمينًا ويسارًا للتقليب بين ${formatNumber(epCount)} حلقة بدون نزول طويل.`;

        let scrollSyncTimer = 0;
        const refreshNav = () => syncCarouselState(carousel, counterEl, prevBtn, nextBtn, rangeWrap, epCount);
        carousel.addEventListener("scroll", () => {
          window.clearTimeout(scrollSyncTimer);
          scrollSyncTimer = window.setTimeout(refreshNav, 60);
        }, { passive: true });
        prevBtn.addEventListener("click", () => {
          const curMatch = [...carousel.children].findIndex((_, idx) => {
            const rect = carousel.children[idx].getBoundingClientRect();
            const mid = carousel.getBoundingClientRect().left + carousel.clientWidth / 2;
            return Math.abs((rect.left + rect.width / 2) - mid) < rect.width * 0.6;
          });
          scrollCarouselToSlide(carousel, Math.max(0, (curMatch >= 0 ? curMatch : 0) - 1));
        });
        nextBtn.addEventListener("click", () => {
          const curMatch = [...carousel.children].findIndex((_, idx) => {
            const rect = carousel.children[idx].getBoundingClientRect();
            const mid = carousel.getBoundingClientRect().left + carousel.clientWidth / 2;
            return Math.abs((rect.left + rect.width / 2) - mid) < rect.width * 0.6;
          });
          scrollCarouselToSlide(carousel, Math.min(epCount - 1, (curMatch >= 0 ? curMatch : 0) + 1));
        });

        carousel.dataset.initialSlide = String(initialFocusIdx);
        wrap.append(carousel, nav);
        if (rangeWrap) wrap.append(rangeWrap);
        wrap.append(note);
        if (group.open) {
          requestAnimationFrame(() => {
            scrollCarouselToSlide(carousel, initialFocusIdx, "auto");
            refreshNav();
          });
        }
      } else if (series.playlistId) {
        const loading = document.createElement("p");
        loading.className = "episode-list-note";
        loading.textContent = "جارٍ تجهيز قائمة الحلقات…";
        wrap.append(loading);
      }

      group.append(heading, description, actions, wrap);
      list.append(group);
    });
  }

  function loadYouTubeApi() {
    if (window.YT?.Player) return Promise.resolve(window.YT);
    if (youtubeApiPromise) return youtubeApiPromise;
    youtubeApiPromise = new Promise((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(new Error("YouTube player API timed out")), 15000);
      window.onYouTubeIframeAPIReady = () => {
        window.clearTimeout(timeout);
        resolve(window.YT);
      };
      let script = document.querySelector('script[data-youtube-player-api]');
      if (!script) {
        script = document.createElement("script");
        script.src = "https://www.youtube.com/iframe_api";
        script.async = true;
        script.dataset.youtubePlayerApi = "true";
        script.onerror = () => {
          window.clearTimeout(timeout);
          reject(new Error("YouTube player API could not load"));
        };
        document.head.append(script);
      }
    });
    return youtubeApiPromise;
  }

  function showSeerahPlayerHelp(message, url) {
    const player = document.querySelector("#video-player");
    const status = document.querySelector("#seerah-player-status");
    player.replaceChildren();
    player.className = "video-player video-player-help";
    const copy = document.createElement("p");
    const link = document.createElement("a");
    copy.className = "embed-help";
    copy.textContent = message;
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = "افتح على YouTube ↗";
    player.append(copy, link);
    player.hidden = false;
    if (status) status.hidden = true;
    player.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function setSeerahStatus(message, visible = true) {
    const status = document.querySelector("#seerah-player-status");
    if (!status) return;
    status.textContent = message;
    status.hidden = !visible;
  }

  function playerSlot() {
    const player = document.querySelector("#video-player");
    player.replaceChildren();
    player.className = "video-player";
    player.hidden = false;
    const slot = document.createElement("div");
    slot.id = `youtube-player-${Date.now()}`;
    player.append(slot);
    const observer = new MutationObserver(() => {
      player.querySelectorAll("iframe").forEach((frame) => {
        frame.referrerPolicy = "origin";
        frame.allowFullscreen = true;
        frame.setAttribute("allowfullscreen", "true");
        frame.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen";
      });
    });
    observer.observe(player, { childList: true, subtree: true });
    window.setTimeout(() => observer.disconnect(), 5000);
    player.scrollIntoView({ behavior: "smooth", block: "center" });
    return slot.id;
  }

  function saveSeerahProgress() {
    if (!seerahPlayer || (!activePlaylistId && !activeSingleVideoId)) return;
    let seconds = 0;
    let index = activeEpisodeMeta?.episodeIndex ?? 0;
    let videoId = activeSingleVideoId;
    let episodeTitle = activeEpisodeMeta?.episodeTitle || "";
    const series = SEERAH_SERIES[activeSeriesIndex];
    try {
      seconds = Math.max(0, Math.floor(seerahPlayer.getCurrentTime?.() || 0));
      if (activePlaylistId && !activeEpisodeMeta?.directVideo) {
        index = Math.max(0, seerahPlayer.getPlaylistIndex?.() || index);
        videoId = seerahPlayer.getVideoData?.()?.video_id || seerahPlayer.getPlaylist?.()?.[index] || videoId;
        episodeTitle = series?.episodes?.[index]?.title || episodeTitle;
      }
    } catch { return; }
    const seriesKey = series?.id || activePlaylistId || `video:${activeSingleVideoId}`;
    data.preferences.seerahProgress ||= {};
    data.preferences.seerahProgress[seriesKey] = { index, seconds, videoId, updatedAt: Date.now() };
    if (series?.playlistId && seriesKey !== series.playlistId) {
      data.preferences.seerahProgress[series.playlistId] = data.preferences.seerahProgress[seriesKey];
    }
    if (videoId) {
      data.preferences.seerahProgress[`video:${videoId}`] = { index, seconds, videoId, updatedAt: Date.now() };
    }
    data.preferences.lastSeerahWatch = {
      seriesId: seriesKey,
      seriesIndex: activeSeriesIndex,
      teacher: series?.teacher || "السيرة النبوية",
      episodeIndex: index,
      episodeId: videoId,
      episodeTitle: episodeTitle || `الحلقة ${formatNumber(index + 1)}`,
      seconds,
      updatedAt: Date.now(),
    };
    save();
    renderSeerahReminder();
  }

  function renderPlaylistEpisodes(seriesIndex, videoIds) {
    const series = SEERAH_SERIES[seriesIndex];
    if (!series || series.episodes?.length) return;
    series.episodes = videoIds.map((id, idx) => ({ id, order: idx + 1, title: `الحلقة ${formatNumber(idx + 1)}` }));
    renderVideos();
  }

  async function cuePlaylist(seriesIndex, options = {}) {
    const series = SEERAH_SERIES[seriesIndex];
    if (!series) return;
    const { index = 0, seconds = 0, autoplay = false } = options;
    if (series.episodes?.length) {
      const ep = series.episodes[index] || series.episodes[0];
      if (autoplay && ep) {
        await playSingleSeerahEpisode(ep, seriesIndex, index, seconds);
      }
      return;
    }
    if (!series.playlistId) return;
    if (location.protocol === "file:") {
      showSeerahPlayerHelp("تعذّر تشغيل الفيديو داخل التطبيق حاليًا. يمكنك متابعة القائمة مباشرة على YouTube.", series.playlistUrl);
      return;
    }
    setSeerahStatus("جارٍ تحميل ترتيب حلقات القائمة الرسمية…");
    try {
      const YT = await loadYouTubeApi();
      if (seerahPlayer) {
        try { seerahPlayer.destroy(); } catch { /* The player may already be unloaded. */ }
      }
      activePlaylistId = series.playlistId;
      activeSeriesIndex = seriesIndex;
      activeSingleVideoId = null;
      activeEpisodeMeta = { episodeIndex: index, episodeTitle: `الحلقة ${formatNumber(index + 1)}`, directVideo: false };
      const slot = playerSlot();
      pendingSeerahAction = { index, seconds, autoplay };
      seerahPlayer = new YT.Player(slot, {
        width: "100%",
        height: "100%",
        playerVars: { playsinline: 1, fs: 1, rel: 0, origin: location.origin, enablejsapi: 1, listType: "playlist", list: series.playlistId, index },
        events: {
          onReady: (event) => {
            const frame = event.target.getIframe?.();
            if (frame) {
              frame.referrerPolicy = "origin";
              frame.allowFullscreen = true;
              frame.setAttribute("allowfullscreen", "true");
              frame.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen";
            }
            event.target.cuePlaylist({ listType: "playlist", list: series.playlistId, index, startSeconds: seconds });
          },
          onStateChange: (event) => {
            if (event.data === YT.PlayerState.CUED) {
              const ids = event.target.getPlaylist?.() || [];
              if (ids.length) {
                playlistCache.set(series.playlistId, ids);
                renderPlaylistEpisodes(seriesIndex, ids);
              }
              if (pendingSeerahAction?.autoplay) {
                event.target.playVideo();
                pendingSeerahAction = null;
              }
            }
            if (event.data === YT.PlayerState.PLAYING) {
              window.clearInterval(seerahSaveTimer);
              seerahSaveTimer = window.setInterval(saveSeerahProgress, 2000);
              saveSeerahProgress();
              setSeerahStatus("يُحفظ موضع المشاهدة تلقائيًا لتتذكر أين توقفت.", true);
            } else if (event.data === YT.PlayerState.PAUSED || event.data === YT.PlayerState.ENDED) {
              saveSeerahProgress();
            }
          },
          onError: () => showSeerahPlayerHelp("أوقف YouTube تشغيل هذه القائمة داخل المشغّل المضمّن. يمكنك فتح القائمة مباشرة على YouTube.", series.playlistUrl),
        },
      });
    } catch {
      showSeerahPlayerHelp("تعذّر تحميل مشغّل YouTube. تحقق من اتصال الإنترنت أو افتح القائمة مباشرة.", series.playlistUrl);
    }
  }

  async function playPlaylistEpisode(seriesIndex, episodeIndex) {
    const series = SEERAH_SERIES[seriesIndex];
    if (!series) return;
    if (series.episodes?.[episodeIndex]) {
      const seriesKey = series.id || series.playlistId;
      const saved = data.preferences.seerahProgress?.[seriesKey];
      const resumeSec = saved?.index === episodeIndex ? saved.seconds || 0 : 0;
      await playSingleSeerahEpisode(series.episodes[episodeIndex], seriesIndex, episodeIndex, resumeSec);
      return;
    }
    await cuePlaylist(seriesIndex, { index: episodeIndex, autoplay: true });
  }

  async function playSingleSeerahEpisode(episode, seriesIndex = -1, episodeIndex = 0, explicitSeconds = null) {
    const youtubeUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(episode.id)}`;
    if (location.protocol === "file:") {
      showSeerahPlayerHelp("تعذّر تشغيل الفيديو داخل التطبيق حاليًا. يمكنك متابعة الحلقة مباشرة على YouTube.", youtubeUrl);
      return;
    }
    const series = seriesIndex >= 0 ? SEERAH_SERIES[seriesIndex] : null;
    const saved = explicitSeconds !== null
      ? explicitSeconds
      : (data.preferences.seerahProgress?.[`video:${episode.id}`]?.seconds || 0);
    try {
      const YT = await loadYouTubeApi();
      if (seerahPlayer) {
        try { seerahPlayer.destroy(); } catch { /* The player may already be unloaded. */ }
      }
      activePlaylistId = series?.playlistId || null;
      activeSeriesIndex = seriesIndex;
      activeSingleVideoId = episode.id;
      activeEpisodeMeta = { episodeIndex, episodeTitle: episode.title, directVideo: true };
      saveSeerahProgress();
      const slot = playerSlot();
      seerahPlayer = new YT.Player(slot, {
        width: "100%", height: "100%", videoId: episode.id,
        playerVars: { playsinline: 1, fs: 1, rel: 0, origin: location.origin, enablejsapi: 1, start: Math.floor(saved) },
        events: {
          onReady: (event) => {
            const frame = event.target.getIframe?.();
            if (frame) {
              frame.referrerPolicy = "origin";
              frame.allowFullscreen = true;
              frame.setAttribute("allowfullscreen", "true");
              frame.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen";
            }
            if (saved > 3) event.target.seekTo(saved, true);
            event.target.playVideo();
            setSeerahStatus(`يُعرض الآن: ${series ? `${series.teacher} · ` : ""}${episode.title}`, true);
          },
          onStateChange: (event) => {
            if (event.data === YT.PlayerState.PLAYING) {
              window.clearInterval(seerahSaveTimer);
              seerahSaveTimer = window.setInterval(saveSeerahProgress, 2000);
              saveSeerahProgress();
            }
            if (event.data === YT.PlayerState.PAUSED || event.data === YT.PlayerState.ENDED) saveSeerahProgress();
          },
          onError: () => showSeerahPlayerHelp("تعذّر تشغيل الفيديو في المشغّل المضمّن. افتح الحلقة على YouTube.", youtubeUrl),
        },
      });
    } catch {
      showSeerahPlayerHelp("تعذّر تحميل مشغّل YouTube. تحقق من اتصال الإنترنت أو افتح الحلقة مباشرة.", youtubeUrl);
    }
  }

  function prayerCalculationProfile(coordinates) {
    return PRAYER_CALCULATION_PROFILES.find((profile) => profile.matches(coordinates)) || { method: "MuslimWorldLeague", madhab: "Shafi" };
  }

  function loadAdhanLibrary() {
    if (window.adhan || window.Adhan) return Promise.resolve(window.adhan || window.Adhan);
    if (prayerLibraryPromise) return prayerLibraryPromise;
    prayerLibraryPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "./assets/vendor/adhan/adhan.umd.min.js";
      script.async = true;
      script.onload = () => {
        const library = window.adhan || window.Adhan;
        if (library) resolve(library);
        else reject(new Error("Prayer time library not found"));
      };
      script.onerror = () => reject(new Error("Prayer time library failed to load"));
      document.head.append(script);
    }).catch((error) => {
      prayerLibraryPromise = null;
      throw error;
    });
    return prayerLibraryPromise;
  }

  function renderHomePrayerUnavailable(message = "") {
    document.querySelector(".home-prayer-card").classList.add("needs-city");
    window.clearTimeout(prayerAdvanceTimer);
    nextPrayerSnapshot = null;
    yesterdayIshaSnapshot = null;
    upcomingPrayersSnapshot = [];
    const titleEl = document.querySelector("#home-title");
    if (titleEl) titleEl.textContent = "الصلاة القادمة";
    document.querySelector("#home-next-prayer").textContent = "مواقيت مدينتك";
    document.querySelector("#home-prayer-time").textContent = message || "اختر مدينتك أو استخدم موقع الهاتف لحساب المواقيت.";
    document.querySelector("#home-prayer-countdown").textContent = "—";
    document.querySelector("#home-countdown-unit").textContent = "دقيقة متبقية";
    document.querySelector("#home-location-label").textContent = "حدّد موقعك لحساب أوقات الصلاة بدقة";
    document.querySelector("#home-prayer-link").textContent = "إعداد الموقع ←";
    syncLockscreenCountdown();
  }

  function formatRemainingLabel(ms) {
    const minutes = Math.max(0, Math.ceil(ms / 60000));
    if (minutes === 0) return "حان وقت الصلاة الآن";
    const hours = Math.floor(minutes / 60);
    const extraMinutes = minutes % 60;
    if (hours > 0) return `${formatNumber(hours)} س ${formatNumber(extraMinutes)} د`;
    return `${formatNumber(minutes)} دقيقة`;
  }

  function fitHomeCountdownText() {
    const countdownEl = document.querySelector("#home-prayer-countdown");
    const ringEl = countdownEl?.closest(".home-countdown-ring");
    if (!countdownEl || !ringEl || !ringEl.clientWidth) return;
    countdownEl.style.fontSize = "";
    const maxTextWidth = Math.max(62, ringEl.clientWidth - 22);
    let size = parseFloat(window.getComputedStyle(countdownEl).fontSize) || 18;
    while (countdownEl.scrollWidth > maxTextWidth && size > 12) {
      size -= 0.5;
      countdownEl.style.fontSize = `${size}px`;
    }
  }

  function getActiveIqamaWindow(nowMs = Date.now()) {
    const check = (key, label, adhan) => {
      const mins = IQAMA_MINUTES[key] || 0;
      if (!adhan || !mins) return null;
      const startMs = adhan.getTime();
      const endMs = startMs + mins * 60000;
      if (nowMs >= startMs && nowMs < endMs) {
        return { key, label, adhanTime: adhan, iqamaTime: new Date(endMs), offsetMin: mins };
      }
      return null;
    };
    if (prayerTimesToday) {
      for (const [key, label] of SCHEDULED_PRAYERS) {
        const hit = check(key, label, prayerTimesToday[key]);
        if (hit) return hit;
      }
    }
    return check("isha", "العشاء", yesterdayIshaSnapshot);
  }

  function updateHomePrayerCountdown() {
    if (!nextPrayerSnapshot) {
      fitHomeCountdownText();
      return;
    }
    const nowMs = Date.now();
    const timeFormatter = new Intl.DateTimeFormat("ar-EG", { hour: "numeric", minute: "2-digit" });
    const titleEl = document.querySelector("#home-title");
    const activeIqama = getActiveIqamaWindow(nowMs);
    if (activeIqama) {
      if (titleEl) titleEl.textContent = "إقامة الصلاة";
      document.querySelector(".home-prayer-card").classList.remove("needs-city");
    document.querySelector("#home-next-prayer").textContent = `إقامة ${activeIqama.label}`;
      document.querySelector("#home-prayer-time").textContent = `الإقامة ${timeFormatter.format(activeIqama.iqamaTime)}`;
      const remaining = Math.max(0, activeIqama.iqamaTime.getTime() - nowMs);
      const minutes = Math.ceil(remaining / 60000);
      if (remaining === 0) {
        document.querySelector("#home-prayer-countdown").textContent = "الآن";
        document.querySelector("#home-countdown-unit").textContent = "حان وقت الإقامة";
      } else {
        document.querySelector("#home-prayer-countdown").textContent = `${formatNumber(minutes)} دقيقة`;
        document.querySelector("#home-countdown-unit").textContent = "متبقية على الإقامة";
      }
      fitHomeCountdownText();
      return;
    }
    if (titleEl) titleEl.textContent = "الصلاة القادمة";
    document.querySelector(".home-prayer-card").classList.remove("needs-city");
    document.querySelector("#home-next-prayer").textContent = nextPrayerSnapshot.label;
    const dayFormatter = new Intl.DateTimeFormat("ar-EG", { weekday: "long" });
    const tomorrow = getDateKey(nextPrayerSnapshot.time) !== getDateKey();
    document.querySelector("#home-prayer-time").textContent = `${timeFormatter.format(nextPrayerSnapshot.time)}${tomorrow ? ` · ${dayFormatter.format(nextPrayerSnapshot.time)}` : ""}`;
    const remaining = Math.max(0, nextPrayerSnapshot.time.getTime() - nowMs);
    const minutes = Math.ceil(remaining / 60000);
    if (remaining === 0) {
      document.querySelector("#home-prayer-countdown").textContent = "الآن";
      document.querySelector("#home-countdown-unit").textContent = "حان وقت الصلاة";
      fitHomeCountdownText();
      return;
    }
    if (minutes >= 60) {
      const hours = Math.floor(minutes / 60);
      const extraMinutes = minutes % 60;
      document.querySelector("#home-prayer-countdown").textContent = `${formatNumber(hours)} س ${formatNumber(extraMinutes)} د`;
      document.querySelector("#home-countdown-unit").textContent = "متبقٍ على الصلاة";
    } else {
      document.querySelector("#home-prayer-countdown").textContent = `${formatNumber(minutes)} دقيقة`;
      document.querySelector("#home-countdown-unit").textContent = "متبقية على الصلاة";
    }
    fitHomeCountdownText();
  }

  function computeNightBounds(maghribDate, nextFajrDate) {
    if (!maghribDate || !nextFajrDate) return null;
    const mMs = maghribDate.getTime();
    const fMs = nextFajrDate.getTime();
    if (fMs <= mMs) return null;
    const nightDur = fMs - mMs;
    const midnight = new Date(mMs + Math.round(nightDur / 2));
    const lastThirdStart = new Date(mMs + Math.round((nightDur * 2) / 3));
    return { midnight, lastThirdStart, fajrEnd: nextFajrDate };
  }

  function formatHijriParts(date = new Date()) {
    try {
      const day = new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", { day: "numeric" }).format(date);
      const month = new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", { month: "long" }).format(date);
      const full = new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", { day: "numeric", month: "long", year: "numeric" }).format(date);
      return { day, month, full };
    } catch {
      return { day: "—", month: "هجري", full: "" };
    }
  }


  document.querySelector("#qa-open-notifications").addEventListener("click", () => {
    if (nativeBridge.isAvailable()) nativeBridge.openNotificationSettings();
    else handleNotificationGrantFlow();
  });
  function syncPrePrayerAlertsUi() {
    const granted = getNotifPermissionState() === "granted";
    document.querySelector("#qa-alert-off").hidden = granted;
    document.querySelector("#qa-alert-options").hidden = !granted;
    document.querySelector("#qa-exact-row").hidden = !nativeBridge.isAvailable() || nativeBridge.hasExactAlarmPermission();
    document.querySelector("#qa-alert-summary").textContent = granted
      ? [data.preferences.prePrayerEnabled!==false && "قبل الأذان",data.preferences.sunriseAlertEnabled && "الشروق",data.preferences.lastThirdAlertEnabled && "الثلث الأخير"].filter(Boolean).join("، ") || "التنبيهات متوقفة" : "الإشعارات متوقفة";
    updateAdhanExactAlarmUi();
    const preOn = data.preferences.prePrayerEnabled !== false;
    const preMin = Math.max(5, Math.min(30, Number(data.preferences.prePrayerMinutes) || 15));
    const sunriseOn = Boolean(data.preferences.sunriseAlertEnabled);
    const lastThirdOn = Boolean(data.preferences.lastThirdAlertEnabled);

    const preToggle = document.querySelector("#pre-prayer-toggle");
    if (preToggle) {
      preToggle.setAttribute("aria-pressed", String(preOn));
      preToggle.textContent = preOn ? "مفعّل" : "تفعيل";
    }
    const preStatus = document.querySelector("#pre-prayer-status");
    if (preStatus) {
      preStatus.textContent = preOn
        ? `قبل الموعد بـ ${formatNumber(preMin)} ${preMin <= 10 ? "دقائق" : "دقيقة"}`
        : "متوقف حاليًا";
    }
    const minsRow = document.querySelector("#pre-prayer-minutes-row");
    if (minsRow) {
      minsRow.hidden = !preOn;
      minsRow.querySelectorAll("[data-pre-min]").forEach((btn) => {
        btn.classList.toggle("active", Number(btn.dataset.preMin) === preMin);
        btn.setAttribute("aria-pressed", String(Number(btn.dataset.preMin) === preMin));
      });
    }
    const sunToggle = document.querySelector("#sunrise-alert-toggle");
    if (sunToggle) {
      sunToggle.setAttribute("aria-pressed", String(sunriseOn));
      sunToggle.textContent = sunriseOn ? "مفعّل" : "تفعيل";
    }
    const nightToggle = document.querySelector("#last-third-alert-toggle");
    if (nightToggle) {
      nightToggle.setAttribute("aria-pressed", String(lastThirdOn));
      nightToggle.textContent = lastThirdOn ? "مفعّل" : "تفعيل";
    }
    const batRow = document.querySelector("#battery-opt-row");
    if (batRow) {
      const showBat = nativeBridge.isAvailable() && !nativeBridge.isBatteryOptimizationIgnored();
      batRow.hidden = !showBat;
    }
    const hint = document.querySelector("#adhan-volume-hint");
    if (hint) hint.hidden = !nativeBridge.isAvailable();
  }

  const WIDGET_SPECS = [
    { type: "calendar", title: "التقويم", sub: "التاريخ الهجري والميلادي واليوم (٣×٢)", hasContent: true, contentOpts: [["hijri", "هجري"], ["gregorian", "ميلادي"], ["both", "هجري وميلادي"]] },
    { type: "progress", title: "شريط التقدم بين الصلاتين", sub: "الصلاة السابقة والقادمة وشريط التقدم والعدّاد (٤×٢)", hasContent: false },
    { type: "table", title: "مواقيت الصلاة الخمس", sub: "جدول مواقيت اليوم مع تمييز الصلاة القادمة (٤×٢)", hasContent: true, contentOpts: [["five", "٥ صلوات"], ["six", "مع الشروق"]] },
    { type: "occasions", title: "المناسبات الإسلامية", sub: "الأيام المتبقية على رمضان وعيد الفطر والأضحى (٢×٢)", hasContent: false },
    { type: "clock", title: "الساعة والصلاة القادمة", sub: "ساعة تناظرية ورقمية أنيقة مع موعد الصلاة (٤×٢)", hasContent: false },
    { type: "countdown", title: "شريط العدّاد السريع", sub: "شريط زجاجي يعرض الوقت المتبقي للأذان (٤×١)", hasContent: false },
    { type: "dhikr", title: "الأذكار المتجددة", sub: "بطاقة زجاجية للأذكار تتبدل بضغطة واحدة (٤×٢)", hasContent: false },
  ];
  const WS_PRESET_COLORS = ["#FFFFFF", "#000000", "#9EA4AE", "#FFD426", "#23C55E", "#F5DFC2", "#4FC3F7", "#F48FB1"];
  let wsActiveType = null;
  let wsColorTarget = "textHex";
  let wsCurrentHsb = { h: 0, s: 0, b: 100 };
  let wsWallpaperIdx = 0;
  let wsCustomWallpaperUrl = "";

  function defaultWidgetConfigFor(type) {
    return {
      bgEnabled: true,
      bgTone: "dark",
      glass: true,
      thickness: "thin",
      glassShine: true,
      textHex: "#FFFFFF",
      accentHex: type === "clock" ? "#67D5E8" : "#FFD426",
      contentMode: type === "table" ? "five" : "hijri",
      fontStyle: "app",
      tapAction: type === "dhikr" ? "wird" : "prayer",
    };
  }

  function getWidgetConfig(type) {
    data.preferences.widgetConfigs ||= {};
    return { ...defaultWidgetConfigFor(type), ...(data.preferences.widgetConfigs[type] || {}) };
  }

  function setWidgetConfig(type, patch, syncNative = true) {
    data.preferences.widgetConfigs ||= {};
    const merged = { ...getWidgetConfig(type), ...patch };
    data.preferences.widgetConfigs[type] = merged;
    save();
    if (syncNative && nativeBridge.isAvailable()) {
      nativeBridge.saveWidgetConfig(type, JSON.stringify(merged));
    }
    return merged;
  }

  function computeIslamicOccasionsWeb() {
    try {
      const fmt = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura", { year: "numeric", month: "numeric", day: "numeric" });
      const partsOf = (d) => {
        const ps = fmt.formatToParts(d);
        return {
          y: Number(ps.find((p) => p.type === "year")?.value || 1448),
          m: Number(ps.find((p) => p.type === "month")?.value || 1),
          d: Number(ps.find((p) => p.type === "day")?.value || 1),
        };
      };
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const findDaysUntil = (targetMonth, targetDay) => {
        for (let offset = 0; offset <= 360; offset += 1) {
          const probe = new Date(today.getTime() + offset * 86400000);
          const p = partsOf(probe);
          if (p.m === targetMonth && p.d === targetDay) return offset;
        }
        return 0;
      };
      return {
        ramadan: findDaysUntil(9, 1),
        eidFitr: findDaysUntil(10, 1),
        eidAdha: findDaysUntil(12, 10),
      };
    } catch {
      return { ramadan: 78, eidFitr: 107, eidAdha: 175 };
    }
  }

  function formatShortRemAr(ms) {
    const totalMin = Math.max(1, Math.round(ms / 60000));
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    if (h > 0 && m > 0) return `${h} س ${m} د`;
    if (h > 0) return `${h} س`;
    return `${m} د`;
  }

  function formatNaturalRemAr(ms) {
    const totalMin = Math.max(1, Math.round(ms / 60000));
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    const parts = [];
    if (h > 0) parts.push(h === 1 ? "ساعة" : h === 2 ? "ساعتين" : h <= 10 ? `${h} ساعات` : `${h} ساعة`);
    if (m > 0) parts.push(m === 1 ? "دقيقة" : m === 2 ? "دقيقتين" : m <= 10 ? `${m} دقائق` : `${m} دقيقة`);
    return parts.join(" و") || "أقل من دقيقة";
  }

  function glassSurfaceStyle(cfg) {
    if (!cfg.bgEnabled) return "background:transparent;border:1px solid transparent;backdrop-filter:none;-webkit-backdrop-filter:none;";
    const alphaMap = { thin: 0.22, light: 0.36, medium: 0.54, thick: 0.78 };
    const a = cfg.glass ? (alphaMap[cfg.thickness] || 0.22) : 0.94;
    let bg;
    if (cfg.bgTone === "royal") bg = `linear-gradient(135deg, rgba(138,36,93,${a}), rgba(49,32,102,${a}))`;
    else if (cfg.bgTone === "emerald") bg = `linear-gradient(135deg, rgba(30,59,43,${a}), rgba(18,36,26,${a}))`;
    else if (cfg.bgTone === "navy") bg = `linear-gradient(135deg, rgba(27,46,70,${a}), rgba(15,27,43,${a}))`;
    else if (cfg.bgTone === "ivory") bg = `rgba(248,242,228,${a})`;
    else if (cfg.bgTone === "light") bg = `rgba(246,248,250,${a})`;
    else bg = `linear-gradient(180deg, rgba(38,43,50,${a}), rgba(18,22,28,${a}))`;
    const isLight = cfg.bgTone === "light" || cfg.bgTone === "ivory";
    const border = cfg.glassShine
      ? `1.2px solid ${isLight ? "rgba(255,255,255,0.68)" : "rgba(255,255,255,0.34)"}`
      : "1px solid transparent";
    const shadow = cfg.glassShine
      ? "inset 0 1px 0 rgba(255,255,255,0.35), 0 8px 24px rgba(0,0,0,0.16)"
      : "none";
    const blur = cfg.glass ? "blur(12px)" : "none";
    return `background:${bg};border:${border};box-shadow:${shadow};backdrop-filter:${blur};-webkit-backdrop-filter:${blur};`;
  }

  function buildGlassWidgetPreviewHtml(type, cfg) {
    const now = new Date();
    const dayName = new Intl.DateTimeFormat("ar-EG", { weekday: "long" }).format(now);
    const gregDayNum = String(now.getDate());
    const gregMonth = new Intl.DateTimeFormat("ar-EG", { month: "long" }).format(now);
    const gregFull = `${gregDayNum} ${gregMonth} ${now.getFullYear()}`;
    const hijri = formatHijriParts(now);
    const hijriDayLatin = String(hijri.day || "12").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
    const hijriYearLatin = String(hijri.year || "1448").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
    const cityShort = (prayerLocation?.label || "القاهرة").split("—")[0].trim();
    const tf = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", hour12: true });
    const fmtClock = (d) => (d ? tf.format(d).replace(/\s*(AM|PM)$/i, "").trim() : "—");
    const nextLbl = nextPrayerSnapshot?.label || "الظهر";
    const nextTime = nextPrayerSnapshot?.time ? fmtClock(nextPrayerSnapshot.time) : "11:42";
    const remMs = nextPrayerSnapshot?.time ? Math.max(60000, nextPrayerSnapshot.time.getTime() - Date.now()) : 9060000;
    const fontClass = cfg.fontStyle === "bold" ? " font-bold" : cfg.fontStyle === "classic" ? " font-classic" : "";
    const cardStyle = `${glassSurfaceStyle(cfg)}color:${cfg.textHex};`;

    if (type === "calendar") {
      const bigDay = cfg.contentMode === "gregorian" ? gregDayNum : hijriDayLatin;
      const bigMonth = cfg.contentMode === "gregorian" ? gregMonth : (hijri.month || "جمادى الثاني");
      const subDate = cfg.contentMode === "gregorian" ? "" : `${gregDayNum} ${gregMonth}`;
      return `<div class="wglass-card${fontClass}" style="${cardStyle}">
        <div class="wgl-cal-top">
          <div class="wgl-cal-meta">
            <span class="wgl-cal-month">${bigMonth}</span>
            <span class="wgl-cal-day" style="color:${cfg.accentHex}">${dayName}</span>
          </div>
          <span class="wgl-cal-num">${bigDay}</span>
        </div>
        ${subDate ? `<div class="wgl-cal-sub">${subDate}</div>` : ""}
      </div>`;
    }

    if (type === "progress") {
      let prevLbl = "الشروق";
      let prevTime = "6:26";
      let pct = 52;
      if (prayerTimesToday && nextPrayerSnapshot?.time) {
        const nowMs = Date.now();
        let bestPrev = null;
        PRAYER_TIMES.forEach(([k, l]) => {
          const t = prayerTimesToday[k];
          if (t && t.getTime() <= nowMs && (!bestPrev || t.getTime() > bestPrev.time.getTime())) {
            bestPrev = { label: l, time: t };
          }
        });
        if (bestPrev) {
          prevLbl = bestPrev.label;
          prevTime = fmtClock(bestPrev.time);
          const span = Math.max(1, nextPrayerSnapshot.time.getTime() - bestPrev.time.getTime());
          pct = Math.max(6, Math.min(96, Math.round(((nowMs - bestPrev.time.getTime()) / span) * 100)));
        }
      }
      return `<div class="wglass-card${fontClass}" style="${cardStyle}">
        <div class="wgl-prog-top"><span>${dayName}</span><span>${cityShort}</span></div>
        <div class="wgl-prog-names"><span>${prevLbl}</span><span>${nextLbl}</span></div>
        <div class="wgl-prog-track"><div class="wgl-prog-fill" style="width:${pct}%"></div></div>
        <div class="wgl-prog-times">
          <span>${prevTime}</span>
          <span class="wgl-prog-rem" style="color:${cfg.accentHex}">باقي على ${nextLbl} ${formatShortRemAr(remMs)}</span>
          <span>${nextTime}</span>
        </div>
        <div class="wgl-prog-foot"><span>${gregFull}</span><span>${hijriDayLatin} ${hijri.month || ""} ${hijriYearLatin}</span></div>
      </div>`;
    }

    if (type === "table") {
      const six = cfg.contentMode === "six";
      const rows = PRAYER_TIMES.filter(([k]) => six || k !== "sunrise");
      const colsHtml = rows.map(([k, l]) => {
        const t = prayerTimesToday?.[k] ? fmtClock(prayerTimesToday[k]) : ({ fajr: "4:55", sunrise: "6:26", dhuhr: "11:42", asr: "2:36", maghrib: "4:56", isha: "6:17" }[k]);
        const hi = l === nextLbl ? ` style="color:${cfg.accentHex}"` : "";
        return `<div class="wgl-tbl-col"${hi}><small>${l}</small><b>${t}</b></div>`;
      }).join("");
      return `<div class="wglass-card${fontClass}" style="${cardStyle}">
        <div class="wgl-tbl-head">
          <span class="is-muted">${cityShort}</span>
          <span class="is-day">${dayName}</span>
          <span class="is-muted">${hijriDayLatin} ${hijri.month || ""}</span>
        </div>
        <div class="wgl-tbl-cols${six ? " has-six" : ""}">${colsHtml}</div>
        <div class="wgl-tbl-div"></div>
        <div class="wgl-tbl-rem" style="color:${cfg.accentHex}">باقي على ${nextLbl} &nbsp; ${formatShortRemAr(remMs)}</div>
      </div>`;
    }

    if (type === "occasions") {
      const occ = computeIslamicOccasionsWeb();
      return `<div class="wglass-card is-compact${fontClass}" style="${cardStyle}">
        <div class="wgl-occ-head">الأيام</div>
        <div class="wgl-occ-row"><span>رمضان</span><b style="color:${cfg.accentHex}">${occ.ramadan}</b></div>
        <div class="wgl-occ-row"><span>عيد الفطر</span><b style="color:${cfg.accentHex}">${occ.eidFitr}</b></div>
        <div class="wgl-occ-row"><span>عيد الأضحى</span><b style="color:${cfg.accentHex}">${occ.eidAdha}</b></div>
      </div>`;
    }

    if (type === "clock") {
      const h = now.getHours() % 12;
      const m = now.getMinutes();
      const digStr = `${h === 0 ? 12 : h}:${String(m).padStart(2, "0")}`;
      const hrDeg = h * 30 + m * 0.5;
      const mnDeg = m * 6;
      const dots = Array.from({ length: 12 }, (_, idx) => {
        const ang = (idx * 30 - 90) * (Math.PI / 180);
        const cx = (50 + 40 * Math.cos(ang)).toFixed(1);
        const cy = (50 + 40 * Math.sin(ang)).toFixed(1);
        const big = idx % 3 === 0;
        return `<circle cx="${cx}" cy="${cy}" r="${big ? 2.8 : 1.7}" fill="${cfg.textHex}" opacity="${big ? "1" : "0.55"}"/>`;
      }).join("");
      return `<div class="wglass-card${fontClass}" style="${cardStyle}">
        <div class="wgl-clk-wrap">
          <div class="wgl-clk-right">
            <span class="wgl-clk-dig" dir="ltr">${digStr}</span>
            <span class="wgl-clk-date">${dayName}، ${gregDayNum} ${gregMonth}</span>
            <span class="wgl-clk-next" style="color:${cfg.accentHex}">${nextLbl} ${nextTime}</span>
          </div>
          <svg class="wgl-clk-svg" viewBox="0 0 100 100" aria-hidden="true">
            ${dots}
            <line x1="50" y1="50" x2="50" y2="26" stroke="${cfg.textHex}" stroke-width="3.6" stroke-linecap="round" transform="rotate(${hrDeg} 50 50)"/>
            <line x1="50" y1="50" x2="50" y2="17" stroke="${cfg.textHex}" stroke-width="2.4" stroke-linecap="round" transform="rotate(${mnDeg} 50 50)"/>
            <circle cx="50" cy="50" r="3.4" fill="${cfg.accentHex}"/>
          </svg>
        </div>
      </div>`;
    }

    if (type === "countdown") {
      return `<div class="wglass-card is-pill${fontClass}" style="${cardStyle}">
        <p class="wgl-sent-text">أذان ${nextLbl} بعد ${formatNaturalRemAr(remMs)}</p>
      </div>`;
    }

    return `<div class="wglass-card${fontClass}" style="${cardStyle}">
      <div class="wgl-dhk-top" style="color:${cfg.accentHex}"><span>ذكر اليوم</span><span>تبديل ↻</span></div>
      <p class="wgl-dhk-txt">اللَّهُمَّ صَلِّ وَسَلِّمْ عَلَى نَبِيِّنَا مُحَمَّدٍ ﷺ</p>
    </div>`;
  }

  function renderWidgetGalleryCards() {
    const host = document.querySelector("#ws-gallery-cards");
    if (!host) return;
    host.replaceChildren();
    WIDGET_SPECS.forEach((spec) => {
      const cfg = getWidgetConfig(spec.type);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ws-gal-item";
      btn.dataset.wsSelectType = spec.type;
      btn.innerHTML = `<div class="ws-gal-backdrop">${buildGlassWidgetPreviewHtml(spec.type, cfg)}</div>
        <div class="ws-gal-foot">
          <div><strong>${spec.title}</strong><small>${spec.sub}</small></div>
          <span class="ws-gal-edit-pill">تخصيص وإضافة ‹</span>
        </div>`;
      host.append(btn);
    });
  }

  function renderWidgetEditor() {
    if (!wsActiveType) return;
    const spec = WIDGET_SPECS.find((s) => s.type === wsActiveType) || WIDGET_SPECS[0];
    const cfg = getWidgetConfig(spec.type);
    const titleEl = document.querySelector("#ws-modal-title");
    if (titleEl) titleEl.textContent = spec.title;
    const host = document.querySelector("#ws-preview-host");
    if (host) host.innerHTML = buildGlassWidgetPreviewHtml(spec.type, cfg);

    const setSwitch = (sel, val) => {
      const el = document.querySelector(sel);
      if (el) el.setAttribute("aria-checked", String(Boolean(val)));
    };
    setSwitch("#ws-bg-enabled", cfg.bgEnabled);
    setSwitch("#ws-glass-toggle", cfg.glass);
    setSwitch("#ws-shine-toggle", cfg.glassShine);

    ["#ws-tone-row", "#ws-glass-row", "#ws-thickness-row", "#ws-shine-row"].forEach((sel) => {
      const el = document.querySelector(sel);
      if (el) el.hidden = !cfg.bgEnabled;
    });
    const thickRow = document.querySelector("#ws-thickness-row");
    if (thickRow && cfg.bgEnabled) thickRow.hidden = !cfg.glass;

    document.querySelectorAll("#ws-tone-pills [data-ws-tone]").forEach((b) => b.classList.toggle("active", b.dataset.wsTone === cfg.bgTone));
    document.querySelectorAll("#ws-thickness-pills [data-ws-thick]").forEach((b) => b.classList.toggle("active", b.dataset.wsThick === cfg.thickness));
    document.querySelectorAll("#ws-font-pills [data-ws-font]").forEach((b) => b.classList.toggle("active", b.dataset.wsFont === cfg.fontStyle));
    document.querySelectorAll("#ws-action-pills [data-ws-action]").forEach((b) => b.classList.toggle("active", b.dataset.wsAction === cfg.tapAction));

    const ts = document.querySelector("#ws-text-swatch");
    if (ts) ts.style.background = cfg.textHex;
    const as = document.querySelector("#ws-accent-swatch");
    if (as) as.style.background = cfg.accentHex;

    const contentSec = document.querySelector("#ws-content-section");
    const contentPills = document.querySelector("#ws-content-pills");
    if (contentSec && contentPills) {
      contentSec.hidden = !spec.hasContent;
      if (spec.hasContent && spec.contentOpts) {
        contentPills.replaceChildren();
        spec.contentOpts.forEach(([val, label]) => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = `ws-pill${cfg.contentMode === val ? " active" : ""}`;
          b.dataset.wsContent = val;
          b.textContent = label;
          contentPills.append(b);
        });
      }
    }
  }

  function openWidgetStudio(initialType = null) {
    const modal = document.querySelector("#widget-studio-modal");
    const gal = document.querySelector("#ws-gallery-view");
    const ed = document.querySelector("#ws-editor-view");
    const titleEl = document.querySelector("#ws-modal-title");
    if (!modal || !gal || !ed) return;
    modal.hidden = false;
    if (initialType) {
      wsActiveType = initialType;
      gal.hidden = true;
      ed.hidden = false;
      renderWidgetEditor();
    } else {
      wsActiveType = null;
      if (titleEl) titleEl.textContent = "الودجيت";
      gal.hidden = false;
      ed.hidden = true;
      renderWidgetGalleryCards();
    }
  }

  function closeWidgetStudioBack() {
    const colorModal = document.querySelector("#widget-color-modal");
    if (colorModal && !colorModal.hidden) {
      colorModal.hidden = true;
      return true;
    }
    const modal = document.querySelector("#widget-studio-modal");
    if (!modal || modal.hidden) return false;
    const gal = document.querySelector("#ws-gallery-view");
    const ed = document.querySelector("#ws-editor-view");
    if (ed && !ed.hidden) {
      wsActiveType = null;
      ed.hidden = true;
      if (gal) gal.hidden = false;
      const titleEl = document.querySelector("#ws-modal-title");
      if (titleEl) titleEl.textContent = "الودجيت";
      renderWidgetGalleryCards();
      return true;
    }
    modal.hidden = true;
    return true;
  }

  function hexToHsb(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec((hex || "#FFFFFF").trim());
    if (!m) return { h: 0, s: 0, b: 100 };
    const n = parseInt(m[1], 16);
    const r = ((n >> 16) & 255) / 255;
    const g = ((n >> 8) & 255) / 255;
    const bl = (n & 255) / 255;
    const max = Math.max(r, g, bl);
    const min = Math.min(r, g, bl);
    const d = max - min;
    let h = 0;
    if (d !== 0) {
      if (max === r) h = ((g - bl) / d + (g < bl ? 6 : 0)) * 60;
      else if (max === g) h = ((bl - r) / d + 2) * 60;
      else h = ((r - g) / d + 4) * 60;
    }
    const s = max === 0 ? 0 : (d / max) * 100;
    const b = max * 100;
    return { h: Math.round(h), s: Math.round(s), b: Math.round(b) };
  }

  function hsbToHex(h, s, b) {
    const sn = Math.max(0, Math.min(100, s)) / 100;
    const bn = Math.max(0, Math.min(100, b)) / 100;
    const c = bn * sn;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = bn - c;
    let r = 0; let g = 0; let bl = 0;
    if (h < 60) { r = c; g = x; }
    else if (h < 120) { r = x; g = c; }
    else if (h < 180) { g = c; bl = x; }
    else if (h < 240) { g = x; bl = c; }
    else if (h < 300) { r = x; bl = c; }
    else { r = c; bl = x; }
    const to2 = (v) => Math.round((v + m) * 255).toString(16).padStart(2, "0").toUpperCase();
    return `#${to2(r)}${to2(g)}${to2(bl)}`;
  }

  function syncColorPickerUi() {
    const hex = hsbToHex(wsCurrentHsb.h, wsCurrentHsb.s, wsCurrentHsb.b);
    const pureHue = hsbToHex(wsCurrentHsb.h, 100, 100);
    const fullSat = hsbToHex(wsCurrentHsb.h, wsCurrentHsb.s, 100);
    const circle = document.querySelector("#ws-hex-circle");
    const code = document.querySelector("#ws-hex-code");
    const hueEl = document.querySelector("#ws-hue-slider");
    const satEl = document.querySelector("#ws-sat-slider");
    const briEl = document.querySelector("#ws-bri-slider");
    if (circle) circle.style.background = hex;
    if (code) code.textContent = hex;
    if (hueEl) hueEl.value = String(wsCurrentHsb.h);
    if (satEl) {
      satEl.value = String(wsCurrentHsb.s);
      satEl.style.background = `linear-gradient(90deg, #ffffff, ${pureHue})`;
    }
    if (briEl) {
      briEl.value = String(wsCurrentHsb.b);
      briEl.style.background = `linear-gradient(90deg, #000000, ${fullSat})`;
    }
    document.querySelectorAll("#ws-preset-swatches .ws-preset-dot").forEach((dot) => {
      dot.classList.toggle("active", dot.dataset.wsPreset === hex);
    });
    if (wsActiveType) {
      setWidgetConfig(wsActiveType, { [wsColorTarget]: hex }, true);
      renderWidgetEditor();
    }
  }

  function openWidgetColorPicker(targetField) {
    if (!wsActiveType) return;
    wsColorTarget = targetField;
    const cfg = getWidgetConfig(wsActiveType);
    wsCurrentHsb = hexToHsb(cfg[targetField]);
    const titleEl = document.querySelector("#ws-color-title");
    if (titleEl) titleEl.textContent = targetField === "accentHex" ? "لون التمييز" : "لون النص";
    const row = document.querySelector("#ws-preset-swatches");
    if (row && !row.children.length) {
      WS_PRESET_COLORS.forEach((hex) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "ws-preset-dot";
        b.dataset.wsPreset = hex;
        b.style.background = hex;
        b.setAttribute("aria-label", hex);
        row.append(b);
      });
    }
    const modal = document.querySelector("#widget-color-modal");
    if (modal) modal.hidden = false;
    syncColorPickerUi();
  }

  function syncWidgetStudioUi() {
    const modal = document.querySelector("#widget-studio-modal");
    if (!modal || modal.hidden) return;
    if (wsActiveType) renderWidgetEditor();
    else renderWidgetGalleryCards();
  }

  let lastSentNativePrayerJson = "";

  async function syncLockscreenCountdown() {
    const enabled = Boolean(data.preferences.lockscreenCountdown) && getNotifPermissionState()==="granted";
    const toggle = document.querySelector("#lockscreen-countdown-toggle");
    if (toggle) {
      toggle.setAttribute("aria-pressed", String(enabled));
      toggle.textContent = enabled ? "مفعّل" : "تفعيل";
    }
    const statusEl = document.querySelector("#lockscreen-countdown-status");
    if (statusEl) {
      statusEl.textContent = enabled ? (nextPrayerSnapshot ? "يظهر أيضًا في الإشعارات" : "اختر مدينتك لعرض العدّاد") : "متوقف";
    }
    const pinWidgetBtn = document.querySelector("#pin-prayer-widget-btn");
    if (pinWidgetBtn) {
      pinWidgetBtn.hidden = !nativeBridge.isWidgetPinSupported();
    }
    const homeLockBtn = document.querySelector("#home-lockscreen-btn");
    if (homeLockBtn) {
      homeLockBtn.setAttribute("aria-pressed", String(enabled));
      homeLockBtn.setAttribute("aria-label",enabled && !nextPrayerSnapshot ? "عدّاد شاشة القفل، اختر مدينة لعرض الوقت" : "عدّاد شاشة القفل");
    }
    syncPrePrayerAlertsUi();
    syncWidgetStudioUi();
    if (nativeBridge.isAvailable()) {
      try {
        const timeFormatter = new Intl.DateTimeFormat("ar-EG", { hour: "numeric", minute: "2-digit" });
        const now = new Date();
        const hijri = formatHijriParts(now);
        const upcoming = (upcomingPrayersSnapshot || [])
          .filter((item) => item?.time && item.time.getTime() > Date.now())
          .slice(0, 220)
          .map((item) => ({
            label: item.label,
            timeText: timeFormatter.format(item.time),
            timeMs: item.time.getTime(),
          }));
        const todaySchedule = prayerTimesToday ? PRAYER_TIMES.map(([key, label]) => ({
          key,
          label,
          timeText: timeFormatter.format(prayerTimesToday[key]),
          timeMs: prayerTimesToday[key].getTime(),
        })) : [];
        const payload = nextPrayerSnapshot ? {
          label: nextPrayerSnapshot.label,
          timeText: timeFormatter.format(nextPrayerSnapshot.time),
          timeMs: nextPrayerSnapshot.time.getTime(),
          location: prayerLocation?.label || "",
          dayName: new Intl.DateTimeFormat("ar-EG", { weekday: "long" }).format(now),
          gregDay: String(now.getDate()),
          gregMonth: new Intl.DateTimeFormat("ar-EG", { month: "long" }).format(now),
          gregorianDate: new Intl.DateTimeFormat("ar-EG", { weekday: "long", day: "numeric", month: "long" }).format(now),
          gregorianFull: `${now.getDate()} ${new Intl.DateTimeFormat("ar-EG", { month: "long" }).format(now)} ${now.getFullYear()}`,
          hijriDay: String(hijri.day || "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))),
          hijriMonth: hijri.month,
          hijriDate: `${String(hijri.day || "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))} ${hijri.month}`,
          hijriFull: `${String(hijri.day || "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))} ${hijri.month} ${String(hijri.year || "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))}`.trim(),
          lastThirdText: document.querySelector("#night-last-third-time")?.textContent?.trim() || "",
          todaySchedule,
          upcoming,
        } : {};
        const serialized = JSON.stringify(payload);
        if (serialized !== lastSentNativePrayerJson) {
          lastSentNativePrayerJson = serialized;
          nativeBridge.updateNextPrayer(serialized);
        }
      } catch { /* Bridge sync best-effort */ }
      return;
    }
    if (!enabled || !nextPrayerSnapshot || !("Notification" in window) || getNotifPermissionState() !== "granted") return;
    try {
      const registration = await navigator.serviceWorker?.ready;
      if (!registration?.showNotification) return;
      const remaining = Math.max(0, nextPrayerSnapshot.time.getTime() - Date.now());
      const timeText = new Intl.DateTimeFormat("ar-EG", { hour: "numeric", minute: "2-digit" }).format(nextPrayerSnapshot.time);
      await registration.showNotification(`${nextPrayerSnapshot.label} · ${timeText}`, {
        body: `الصلاة القادمة · متبقٍّ ${formatRemainingLabel(remaining)}`,
        tag: "next-prayer-countdown",
        renotify: false,
        silent: true,
        requireInteraction: false,
        icon: "./icon.svg",
        data: { screen: "prayer" },
      });
    } catch { /* Notifications may not be supported in this context */ }
  }

  function renderHomeNextPrayer(prayer) {
    nextPrayerSnapshot = prayer;
    const timeFormatter = new Intl.DateTimeFormat("ar-EG", { hour: "numeric", minute: "2-digit" });
    const dayFormatter = new Intl.DateTimeFormat("ar-EG", { weekday: "long" });
    document.querySelector(".home-prayer-card").classList.remove("needs-city");
    document.querySelector("#home-next-prayer").textContent = prayer.label;
    const tomorrow = getDateKey(prayer.time) !== getDateKey();
    document.querySelector("#home-prayer-time").textContent = `${timeFormatter.format(prayer.time)}${tomorrow ? ` · ${dayFormatter.format(prayer.time)}` : ""}`;
    document.querySelector("#home-location-label").textContent = prayerLocation?.label
      ? prayerLocation.label
      : "تم حفظ موقعك على هذا الجهاز";
    document.querySelector("#home-prayer-link").textContent = "المواقيت ←";
    updateHomePrayerCountdown();
    syncLockscreenCountdown();
    window.clearTimeout(prayerAdvanceTimer);
    const activeIqama = getActiveIqamaWindow();
    const nextTransitionMs = activeIqama
      ? Math.min(activeIqama.iqamaTime.getTime(), prayer.time.getTime())
      : prayer.time.getTime();
    prayerAdvanceTimer = window.setTimeout(() => calculatePrayerTimes(), Math.max(1000, nextTransitionMs - Date.now() + 1500));
  }

  function renderPrayerTimes(times, tomorrowFajr, tomorrowTimes = null, multiDayQueue = null, yesterdayMaghrib = null, yesterdayIsha = null) {
    const list = document.querySelector("#prayer-times-list");
    list.replaceChildren();
    const formatter = new Intl.DateTimeFormat("ar-EG", { hour: "numeric", minute: "2-digit" });
    const current = Date.now();
    yesterdayIshaSnapshot = yesterdayIsha || null;
    prayerTimesToday = times;
    const activeIqama = getActiveIqamaWindow(current);
    const upcoming = SCHEDULED_PRAYERS.find(([key]) => times[key].getTime() >= current);
    const nextPrayer = upcoming
      ? { key: upcoming[0], label: upcoming[1], time: times[upcoming[0]] }
      : { key: "fajr", label: "الفجر", time: tomorrowFajr };

    if (Array.isArray(multiDayQueue) && multiDayQueue.length) {
      upcomingPrayersSnapshot = multiDayQueue;
    } else {
      const nextQueue = [];
      PRAYER_TIMES.forEach(([key, label]) => {
        const t = times[key];
        if (t && t.getTime() > current) nextQueue.push({ key, label, time: t });
      });
      if (tomorrowTimes) {
        PRAYER_TIMES.forEach(([key, label]) => {
          const t = tomorrowTimes[key];
          if (t && t.getTime() > current) nextQueue.push({ key, label, time: t });
        });
      } else if (tomorrowFajr && tomorrowFajr.getTime() > current) {
        nextQueue.push({ key: "fajr", label: "الفجر", time: tomorrowFajr });
      }
      upcomingPrayersSnapshot = nextQueue;
    }

    PRAYER_TIMES.forEach(([key, label]) => {
      const row = document.createElement("div");
      const name = document.createElement("span");
      const time = document.createElement("strong");
      const isSunrise = key === "sunrise";
      const highlightedKey = activeIqama ? activeIqama.key : nextPrayer.key;
      row.className = `prayer-time-row${key === highlightedKey ? " next-prayer" : ""}${isSunrise ? " is-sunrise" : ""}`;
      if (isSunrise) {
        const icon = document.createElement("span");
        icon.className = "qa-sunrise-icon";
        icon.setAttribute("aria-hidden", "true");
        icon.innerHTML = "<svg aria-hidden=\"true\" width=\"20\" height=\"20\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><circle cx=\"12\" cy=\"12\" r=\"4\"/><path d=\"M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41\"/></svg>";
        name.append(icon, document.createTextNode(label));
      } else {
        name.textContent = label;
      }
      time.textContent = formatter.format(times[key]);
      const iqamaMin = IQAMA_MINUTES[key] || 0;
      if (iqamaMin > 0) {
        const timesWrap = document.createElement("div");
        timesWrap.className = "prayer-time-times";
        const iqamaEl = document.createElement("small");
        iqamaEl.className = "prayer-iqama-time";
        iqamaEl.textContent = `الإقامة ${formatter.format(new Date(times[key].getTime() + iqamaMin * 60000))}`;
        timesWrap.append(time, iqamaEl);
        row.append(name, timesWrap);
      } else {
        row.append(name, time);
      }
      list.append(row);
    });

    // Compute and display Last Third of the Night (الثلث الأخير من الليل)
    const nightCard = document.querySelector("#night-last-third-card");
    const nightTimeEl = document.querySelector("#night-last-third-time");
    const nightNoteEl = document.querySelector("#night-midnight-note");
    const nightBounds = (current < times.fajr.getTime() && yesterdayMaghrib)
      ? computeNightBounds(yesterdayMaghrib, times.fajr)
      : computeNightBounds(times.maghrib, tomorrowFajr);
    if (nightCard && nightBounds) {
      nightCard.hidden = false;
      if (nightTimeEl) {
        nightTimeEl.textContent = `${formatter.format(nightBounds.lastThirdStart)} – ${formatter.format(nightBounds.fajrEnd)}`;
      }
      if (nightNoteEl) {
        nightNoteEl.innerHTML = `منتصف الليل الشرعي <span class="nowrap-time">${formatter.format(nightBounds.midnight)}</span> · وقت السَّحَر والدعاء المستجاب`;
      }
    } else if (nightCard) {
      nightCard.hidden = true;
    }

    const hijri = formatHijriParts(new Date());
    const dateLabel = new Intl.DateTimeFormat("ar-EG", { weekday: "long", day: "numeric", month: "long" }).format(new Date());
    document.querySelector("#prayer-date").textContent = hijri.full ? `${dateLabel} · ${hijri.day} ${hijri.month}` : dateLabel;
    prayerTimesToday = times;
    prayerTimesDateKey = getDateKey();
    renderHomeNextPrayer(nextPrayer);
    checkPrayerAdhan();
  }

  async function calculatePrayerTimes() {
    const list = document.querySelector("#prayer-times-list");
    prayerTimesToday = null;
    prayerTimesDateKey = null;
    if (!prayerLocation) {
      list.innerHTML = '<p class="empty-state">حدّد موقعك أو اختر مدينة لعرض المواقيت.</p>';
      renderHomePrayerUnavailable();
      return;
    }
    list.innerHTML = '<p class="empty-state">جارٍ حساب المواقيت…</p>';
    try {
      const Adhan = await loadAdhanLibrary();
      const profile = prayerCalculationProfile(prayerLocation);
      const methodName = profile.method;
      const methodFactory = Adhan.CalculationMethod[methodName];
      if (typeof methodFactory !== "function") throw new Error("Unknown calculation method");
      const params = methodFactory();
      // Official Egyptian General Authority of Survey matches solar transit without adhan-js's +1m Dhuhr padding.
      if (methodName === "Egyptian" && params.methodAdjustments) {
        params.methodAdjustments.dhuhr = 0;
      }
      params.madhab = profile.madhab === "Hanafi" ? Adhan.Madhab.Hanafi : Adhan.Madhab.Shafi;
      const coordinates = new Adhan.Coordinates(prayerLocation.latitude, prayerLocation.longitude);

      const nowMs = Date.now();
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      const yesterdayTimes = new Adhan.PrayerTimes(coordinates, yesterday, params);

      // Compute 30 full days of prayers + sunrise + last third of night for bulletproof background Adhan & alerts.
      const dayTables = [];
      for (let offset = 0; offset < 31; offset++) {
        const d = new Date();
        d.setDate(d.getDate() + offset);
        dayTables.push(new Adhan.PrayerTimes(coordinates, d, params));
      }

      const multiDayQueue = [];
      // Check if tonight's pre-Fajr last third is still ahead
      const earlyNight = computeNightBounds(yesterdayTimes.maghrib, dayTables[0].fajr);
      if (earlyNight && earlyNight.lastThirdStart.getTime() > nowMs) {
        multiDayQueue.push({ key: "lastThird", label: "الثلث الأخير", time: earlyNight.lastThirdStart });
      }
      for (let dIdx = 0; dIdx < 30; dIdx++) {
        const dt = dayTables[dIdx];
        PRAYER_TIMES.forEach(([key, label]) => {
          const t = dt[key];
          if (t && t.getTime() > nowMs) {
            multiDayQueue.push({ key, label, time: t });
          }
        });
        const nextFajr = dayTables[dIdx + 1]?.fajr;
        const nb = computeNightBounds(dt.maghrib, nextFajr);
        if (nb && nb.lastThirdStart.getTime() > nowMs) {
          multiDayQueue.push({ key: "lastThird", label: "الثلث الأخير", time: nb.lastThirdStart });
        }
      }
      multiDayQueue.sort((a, b) => a.time.getTime() - b.time.getTime());

      renderPrayerTimes(dayTables[0], dayTables[1].fajr, dayTables[1], multiDayQueue, yesterdayTimes.maghrib, yesterdayTimes.isha);
    } catch {
      list.innerHTML = '<p class="empty-state">تعذّر تحميل أداة الحساب. تحقق من اتصال الإنترنت ثم اضغط تحديث.</p>';
      renderHomePrayerUnavailable("تعذّر حساب المواقيت. تحقق من الاتصال ثم حدّثها.");
    }
  }

  function syncCityPickerLabel(cityId = "") {
    const labelEl = document.querySelector("#city-picker-label");
    if (!labelEl) return;
    const city = MANUAL_CITIES.find((item) => item.id === cityId);
    labelEl.textContent = city ? city.name : (prayerLocation?.label || "اختر مدينة");
  }

  function populateCityPicker() {
    const select = document.querySelector("#city-select");
    if (!select) return;
    select.replaceChildren();
    const blank = document.createElement("option");
    blank.value = "";
    blank.textContent = "اختر مدينة";
    select.append(blank);
    MANUAL_CITIES.forEach((city) => {
      const opt = document.createElement("option");
      opt.value = city.id;
      opt.textContent = city.name;
      select.append(opt);
    });
    if (prayerLocation?.cityId) select.value = prayerLocation.cityId;
    syncCityPickerLabel(prayerLocation?.cityId || "");
  }

  document.querySelector("#gps-settings").onclick=()=>{
    window.AndroidNativeBridge.postMessage(JSON.stringify({action:"showQaLocationSettings"}));
  };
  function applyPrayerLocation(loc, sourceLabel = "تم تحديد موقعك") {
    document.querySelector("#gps-settings").hidden=true;
    prayerLocation = loc;
    data.preferences.prayerLocation = prayerLocation;
    save();
    document.querySelector("#location-status").textContent = sourceLabel;
    document.querySelector("#location-detail").textContent = "";
    document.querySelector("#location-clear").hidden = false;
    document.querySelector("#location-start").textContent = "تحديث موقعي";
    const citySelect = document.querySelector("#city-select");
    if (citySelect) citySelect.value = loc.cityId || "";
    syncCityPickerLabel(loc.cityId || "");
    calculatePrayerTimes();
  }

  function restorePrayerSettings() {
    prayerLocation = data.preferences.prayerLocation || null;
    populateCityPicker();
    const status = document.querySelector("#location-status");
    const detail = document.querySelector("#location-detail");
    const lockToggle = document.querySelector("#lockscreen-countdown-toggle");
    if (lockToggle) {
      const enabled = Boolean(data.preferences.lockscreenCountdown) && getNotifPermissionState()==="granted";
      lockToggle.setAttribute("aria-pressed", String(enabled));
      lockToggle.textContent = enabled ? "مفعّل" : "تفعيل";
    }
    if (prayerLocation) {
      status.textContent = prayerLocation.label ? `الموقع: ${prayerLocation.label}` : "تم حفظ موقعك على هذا الجهاز";
      detail.textContent = "";
      document.querySelector("#location-start").textContent = "تحديث موقعي";
      document.querySelector("#location-clear").hidden = false;
      calculatePrayerTimes();
    } else renderHomePrayerUnavailable();
  }

  let pendingAndroidLocationResolve = null;

  window.__onAndroidLocationResult = (payload) => {
    let parsed = payload;
    if (typeof parsed === "string") {
      try { parsed = JSON.parse(parsed); } catch { parsed = null; }
    }
    const resolve = pendingAndroidLocationResolve;
    pendingAndroidLocationResolve = null;
    if (typeof resolve === "function") resolve(parsed || { error: "unavailable" });
  };

  function getNativeAndroidLocationAsync(allowPrompt = true) {
    return new Promise((resolve) => {
      if (!nativeBridge.isAvailable()) {
        resolve({ error: "unsupported" });
        return;
      }
      const timer = window.setTimeout(() => {
        if (pendingAndroidLocationResolve) {
          pendingAndroidLocationResolve = null;
          resolve({ error: "timeout" });
        }
      }, 16000);
      pendingAndroidLocationResolve = (result) => {
        window.clearTimeout(timer);
        resolve(result || { error: "unavailable" });
      };
      try {
        nativeBridge.requestNativeLocation(Boolean(allowPrompt));
      } catch {
        window.clearTimeout(timer);
        pendingAndroidLocationResolve = null;
        resolve({ error: "unavailable" });
      }
    });
  }

  function getPositionAsync(options) {
    return new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(resolve, reject, options);
    });
  }

  async function requestPrayerLocation(silent = false) {
    const button = document.querySelector("#location-start");

    if (nativeBridge.isAvailable()) {
      if (button) {
        button.disabled = true;
        button.textContent = "جارٍ تحديد الموقع…";
      }
      const allowPrompt = !silent || Boolean(nativeBridge.hasLocationPermission());
      const result = await getNativeAndroidLocationAsync(allowPrompt);
      if (button) button.disabled = false;

      if (result && typeof result.latitude === "number" && typeof result.longitude === "number" && !result.error) {
        const label = (result.label || "").trim();
        applyPrayerLocation(
          { latitude: result.latitude, longitude: result.longitude, label },
          label ? `موقعك الحالي · ${label}` : "تم تحديد موقعك عبر GPS"
        );
        if (!silent) confirmLocation("تحدّثت المواقيت حسب موقعك");
        return;
      }

      if (button) button.textContent = prayerLocation ? "تحديث موقعي" : "استخدم موقعي";
      locationIssue(result?.error);
      return;
    }

    if (!window.isSecureContext) {
      locationIssue();
      return;
    }
    if (!navigator.geolocation) return locationIssue();
    button.disabled = true;
    button.textContent = "جارٍ تحديد الموقع…";
    try {
      let position;
      try {
        position = await getPositionAsync({ enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
      } catch (firstError) {
        if (firstError?.code === 1) throw firstError;
        position = await getPositionAsync({ enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 });
      }
      button.disabled = false;
      applyPrayerLocation({ latitude: position.coords.latitude, longitude: position.coords.longitude }, "تم تحديد موقعك عبر GPS");
      if (!silent) confirmLocation("تحدّثت المواقيت حسب موقعك");
    } catch (error) {
      button.disabled = false;
      button.textContent = prayerLocation ? "تحديث موقعي" : "استخدم موقعي";
      locationIssue(error?.code === 1 ? "denied" : error?.code === 3 ? "timeout" : "unavailable");
    }
  }

  let confirmTimer;
  const confirmation=document.querySelector("#location-confirm");
  function confirmLocation(message) {
    clearTimeout(confirmTimer);
    confirmation.querySelector("span").textContent=message;
    confirmation.hidden=false;
    confirmTimer=setTimeout(()=>confirmation.hidden=true,2800);
  }
  function locationIssue(reason) {
    confirmation.hidden=true;
    const message = {
      disabled: ["خدمة الموقع متوقفة", "فعّل الموقع من إعدادات الهاتف أو اختر مدينتك."],
      denied: ["إذن الموقع غير مفعّل", "اسمح للتطبيق باستخدام الموقع أو اختر مدينتك."],
      timeout: ["استغرق تحديد الموقع وقتًا طويلًا", "أعد المحاولة أو اختر مدينتك."]
    }[reason] || ["تعذّر تحديد الموقع", "أعد المحاولة أو اختر مدينتك."];
    document.querySelector("#location-status").textContent = message[0];
    document.querySelector("#location-detail").textContent = message[1] + (prayerLocation ? " المواقيت حسب آخر موقع محفوظ." : "");
    document.querySelector("#location-start").textContent = "إعادة المحاولة";
    document.querySelector("#gps-settings").hidden = reason !== "disabled" || !nativeBridge.isAvailable();
  }
  function requestInitialPrayerLocation() {
    if (prayerLocation) return;
    if (nativeBridge.isAvailable()) {
      if (nativeBridge.hasLocationPermission()) {
        window.setTimeout(() => requestPrayerLocation(true), 400);
      }
      return;
    }
    if (!window.isSecureContext || !navigator.geolocation) return;
    const request = () => window.setTimeout(() => requestPrayerLocation(true), 350);
    if (!navigator.permissions?.query) {
      request();
      return;
    }
    try {
      navigator.permissions.query({ name: "geolocation" }).then((permission) => {
        if (permission.state !== "denied") request();
      }).catch(request);
    } catch {
      request();
    }
  }

  function getBookDatabase() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open("ma3a-rasool-library", 2);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains("books")) db.createObjectStore("books");
        if (!db.objectStoreNames.contains("adhans")) db.createObjectStore("adhans");
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function storeCustomAdhan(file) {
    const db = await getBookDatabase();
    const id = globalThis.crypto?.randomUUID ? crypto.randomUUID() : `adhan-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    await new Promise((resolve, reject) => {
      const transaction = db.transaction("adhans", "readwrite");
      transaction.objectStore("adhans").put({ blob: file, name: file.name }, id);
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error);
    });
    db.close();
    return { id, blob: file, name: file.name };
  }

  async function retrieveCustomAdhans() {
    const db = await getBookDatabase();
    const entry = await new Promise((resolve, reject) => {
      const request = db.transaction("adhans", "readonly").objectStore("adhans").openCursor();
      const entries = [];
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return resolve(entries);
        if (cursor.value?.blob) entries.push({ id: String(cursor.key), ...cursor.value });
        cursor.continue();
      };
      request.onerror = () => reject(request.error);
    });
    db.close();
    return entry;
  }

  async function removeCustomAdhan(id) {
    const db = await getBookDatabase();
    await new Promise((resolve, reject) => {
      const transaction = db.transaction("adhans", "readwrite");
      transaction.objectStore("adhans").delete(id);
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error);
    });
    db.close();
  }

  function renderAdhanOptions(selectedId = data.preferences.adhanId || "mishary-afasy") {
    const select = document.querySelector("#adhan-select");
    if (!select) return;
    select.replaceChildren();
    const builtinList = builtinAdhans.length
      ? builtinAdhans
      : [{ id: "builtin", name: "أذان هادئ مدمج", place: "الصوت الافتراضي", src: BUILTIN_ADHAN, source: "أذان هادئ مدمج" }];
    const builtinGroup = document.createElement("optgroup");
    builtinGroup.label = `أذانات مضمّنة (${formatNumber(builtinList.length)})`;
    builtinList.forEach((entry, idx) => {
      const option = document.createElement("option");
      option.value = entry.id;
      option.textContent = `${formatNumber(idx + 1)} · ${entry.name}`;
      builtinGroup.append(option);
    });
    select.append(builtinGroup);
    if (customAdhanEntries.length) {
      const customGroup = document.createElement("optgroup");
      customGroup.label = "أصواتك المحفوظة من الجهاز";
      customAdhanEntries.forEach((entry, index) => {
        const option = document.createElement("option");
        option.value = entry.id;
        option.textContent = `${formatNumber(index + 1)} · ${entry.name}`;
        customGroup.append(option);
      });
      select.append(customGroup);
    }
    const fallbackId = builtinList[0]?.id || "builtin";
    select.value = [...select.options].some((option) => option.value === selectedId) ? selectedId : fallbackId;
    const activeOption = [...select.options].find((option) => option.value === select.value);
    const adhanLabelEl = document.querySelector("#adhan-picker-label");
    if (adhanLabelEl && activeOption) adhanLabelEl.textContent = activeOption.textContent;
    const isCustom = customAdhanEntries.some((entry) => entry.id === select.value);
    document.querySelector("#adhan-reset").hidden = !isCustom;
  }

  function findAdhanEntry(id) {
    return customAdhanEntries.find((e) => e.id === id)
      || builtinAdhans.find((e) => e.id === id)
      || builtinAdhans[0]
      || { id: "builtin", name: "أذان هادئ مدمج", place: "الصوت الافتراضي", src: BUILTIN_ADHAN, source: "أذان هادئ مدمج" };
  }

  function formatAudioClock(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
    const whole = Math.floor(seconds);
    const mins = Math.floor(whole / 60);
    const secs = whole % 60;
    return `${mins}:${String(secs).padStart(2, "0")}`;
  }

  let adhanSeeking = false;

  function resolveNativeAdhanAssetPath(entry) {
    let rel = typeof entry?.src === "string" ? entry.src.trim() : "";
    if (rel.startsWith("./")) rel = rel.slice(2);
    return rel && !entry?.blob ? `www/${rel}` : "www/assets/beautiful-adhan.ogg";
  }

  function pauseAdhanPreview() {
    if (nativeAdhanState.active) {
      if (nativeAdhanState.playing) {
        nativeAdhanState.playing = false;
        nativeBridge.adhanPreviewPause();
        syncAdhanPlayerUi();
      }
      return;
    }
    const audio = document.querySelector("#adhan-audio");
    if (audio && !audio.paused) audio.pause();
  }

  function syncAdhanPlayerUi() {
    const audio = document.querySelector("#adhan-audio");
    const player = document.querySelector("#adhan-player");
    const playBtn = document.querySelector("#adhan-play-btn");
    const muteBtn = document.querySelector("#adhan-mute-btn");
    const seek = document.querySelector("#adhan-seek");
    const curEl = document.querySelector("#adhan-time-current");
    const durEl = document.querySelector("#adhan-time-duration");
    const stateEl = document.querySelector("#adhan-player-state");
    if (!player) return;

    const useNative = nativeAdhanState.active;
    const playing = useNative ? nativeAdhanState.playing : Boolean(audio && !audio.paused && !audio.ended);
    const muted = useNative ? nativeAdhanState.muted : Boolean(audio && (audio.muted || audio.volume === 0));

    player.dataset.playing = playing ? "true" : "false";
    if (playBtn) playBtn.setAttribute("aria-label", playing ? "إيقاف مؤقت" : "تشغيل الأذان");
    if (muteBtn) {
      muteBtn.setAttribute("aria-pressed", muted ? "true" : "false");
      muteBtn.setAttribute("aria-label", muted ? "إلغاء كتم الصوت" : "كتم الصوت");
    }
    if (stateEl) stateEl.textContent = playing ? "جاري التشغيل…" : "معاينة الصوت";

    const duration = useNative
      ? (Number.isFinite(nativeAdhanState.durationSec) && nativeAdhanState.durationSec > 0 ? nativeAdhanState.durationSec : 0)
      : (audio && Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0);
    const rawCur = useNative ? nativeAdhanState.currentSec : (audio && Number.isFinite(audio.currentTime) ? audio.currentTime : 0);
    const current = Math.max(0, duration > 0 ? Math.min(rawCur, duration) : rawCur);
    if (curEl) curEl.textContent = formatAudioClock(current);
    if (durEl) durEl.textContent = formatAudioClock(duration);
    if (seek && !adhanSeeking) {
      const ratio = duration > 0 ? Math.max(0, Math.min(1, current / duration)) : 0;
      seek.value = String(Math.round(ratio * 1000));
      seek.style.setProperty("--seek-pct", `${(ratio * 100).toFixed(2)}%`);
    }
  }

  function selectedNativeAdhanMeta() {
    const chosen = findAdhanEntry(data.preferences.adhanId);
    const adhanAssetPath = resolveNativeAdhanAssetPath(chosen);
    const adhanTitle = chosen?.name || "أذان الصلاة";
    return { adhanAssetPath, adhanTitle };
  }

  function updateAdhanExactAlarmUi() {
    const exactBtn = document.querySelector("#adhan-exact-alarm-btn");
    if (!exactBtn) return;
    const needsPrompt = nativeBridge.isAvailable() && !nativeBridge.hasExactAlarmPermission();
    exactBtn.hidden = !needsPrompt;
  }

  function warmAudioHardwareOnce() {
    try {
      bookAudioContext ||= new (window.AudioContext || window.webkitAudioContext)();
      if (bookAudioContext.state === "suspended") bookAudioContext.resume();
      const buffer = bookAudioContext.createBuffer(1, Math.max(1, Math.floor(bookAudioContext.sampleRate * 0.04)), bookAudioContext.sampleRate);
      const src = bookAudioContext.createBufferSource();
      src.buffer = buffer;
      src.connect(bookAudioContext.destination);
      src.start();
    } catch {
      return Promise.resolve();
    }
    return new Promise((resolve) => window.setTimeout(resolve, 110));
  }

  const previewButtons = document.querySelectorAll("[data-dawn]");
  previewButtons.forEach(button => button.onclick=()=>{
    const selected = findAdhanEntry(data.preferences.adhanId);
    const dawn = button.dataset.dawn === "yes";
    const special = Boolean(selected?.src?.endsWith("-fajr.mp3"));
    const voice = dawn === special ? selected : findAdhanEntry(dawn ? "makkah-fajr" : "makkah-haram");
    if (button.getAttribute("aria-pressed") !== "true") setAdhanAudio(voice,true);
  });
  function setAdhanAudio(entry = null, previewOnly = false) {
    const chosen = entry || findAdhanEntry(data.preferences.adhanId);
    const audio = document.querySelector("#adhan-audio");
    pendingAdhanSeekRatio = null;
    if (adhanObjectUrl) URL.revokeObjectURL(adhanObjectUrl);
    adhanObjectUrl = chosen?.blob ? URL.createObjectURL(chosen.blob) : null;

    const useNative = Boolean(nativeBridge.isAvailable() && !chosen?.blob);
    nativeAdhanState.active = useNative;
    nativeAdhanState.playing = false;
    nativeAdhanState.currentSec = 0;
    nativeAdhanState.durationSec = 0;

    if (useNative) {
      if (audio) {
        audio.pause();
        audio.removeAttribute("src");
        try { audio.load(); } catch {}
      }
      const assetPath = resolveNativeAdhanAssetPath(chosen);
      nativeAdhanState.assetPath = assetPath;
      nativeBridge.adhanPreviewLoad(assetPath, nativeAdhanState.muted);
    } else {
      nativeAdhanState.assetPath = "";
      if (nativeBridge.isAvailable()) nativeBridge.adhanPreviewStop();
      if (audio) {
        audio.pause();
        audio.volume = 0.9;
        audio.src = adhanObjectUrl || chosen?.src || BUILTIN_ADHAN;
        audio.load();
      }
    }

    syncAdhanPlayerUi();
    document.querySelector("#adhan-name").textContent = chosen?.name || "أذان";
    const placeEl = document.querySelector("#adhan-place-detail");
    if (placeEl && chosen?.place) placeEl.textContent = chosen.place;
    const special = Boolean(chosen?.src?.endsWith("-fajr.mp3"));
    previewButtons.forEach(button=>button.setAttribute("aria-pressed", String((button.dataset.dawn === "yes") === special)));
    if (previewOnly) return;

    data.preferences.adhanId = chosen?.id || "builtin";
    data.preferences.adhanEnabled ??= true;
    renderAdhanOptions(data.preferences.adhanId);
    save();
    if (typeof syncSwNotificationSnapshot === "function") syncSwNotificationSnapshot();
    updateAdhanExactAlarmUi();
  }

  function updateAdhanStatus(message = "") {
    const statusEl = document.querySelector("#adhan-status");
    if (statusEl) {
      statusEl.textContent = message || "";
      statusEl.hidden = !message;
    }
    updateAdhanExactAlarmUi();
  }

  async function restoreAdhanSettings() {
    data.preferences.adhanEnabled ??= true;
    try {
      const response = await fetch("./assets/adhans/catalog.json");
      if (response.ok) {
        const list = await response.json();
        if (Array.isArray(list) && list.length) builtinAdhans = list;
      }
    } catch { /* fallback to built-in sample if catalog is unreachable */ }
    try {
      customAdhanEntries = await retrieveCustomAdhans();
      const preferredId = data.preferences.adhanId || (builtinAdhans[1]?.id || builtinAdhans[0]?.id || "builtin");
      const selected = findAdhanEntry(preferredId);
      setAdhanAudio(selected);
      updateAdhanStatus("");
    } catch {
      renderAdhanOptions("builtin");
      setAdhanAudio();
      updateAdhanStatus("تعذّر استعادة الصوت المحفوظ. جرّب اختيار صوت آخر.");
    }
  }

  function checkPrayerAdhan() {
    if (!prayerTimesToday || data.preferences.adhanEnabled === false) return;
    const now = Date.now();
    const dateKey = getDateKey();
    for (const [key] of PRAYER_TIMES) {
      if (key === "sunrise") continue;
      const time = prayerTimesToday[key]?.getTime();
      const marker = `${dateKey}-${key}`;
      if (time && now >= time && now - time <= 45000 && data.preferences.lastAdhanPlayed !== marker) {
        data.preferences.lastAdhanPlayed = marker;
        save();
        const prayerName = PRAYER_TIMES.find(([prayerKey]) => prayerKey === key)?.[1] || "وقت الصلاة";
        if (nativeBridge.isAvailable()) {
          updateAdhanStatus(`حان الآن أذان ${prayerName}.`);
          break;
        }
        const audio = document.querySelector("#adhan-audio");
        audio.currentTime = 0;
        warmAudioHardwareOnce().then(() => audio.play()).then(() => {
          updateAdhanStatus(`بدأ الأذان عند دخول ${prayerName}.`);
        }).catch(() => {});
        break;
      }
    }
  }

  let customBooksEntries = [];

  async function storeBook(file) {
    const buffer = await file.arrayBuffer();
    const id = `custom_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const cleanName = (file.name || "كتابي المحفوظ.pdf").replace(/\.pdf$/i, "").trim() || "كتابي المحفوظ";
    const record = {
      id,
      name: cleanName,
      fileName: file.name || `${cleanName}.pdf`,
      size: buffer.byteLength,
      addedAt: Date.now(),
      buffer,
    };
    const db = await getBookDatabase();
    await new Promise((resolve, reject) => {
      const transaction = db.transaction("books", "readwrite");
      transaction.objectStore("books").put(record, id);
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error);
    });
    db.close();
    return record;
  }

  async function retrieveAllCustomBooks() {
    const db = await getBookDatabase();
    const entries = await new Promise((resolve, reject) => {
      const store = db.transaction("books", "readonly").objectStore("books");
      const out = [];
      const cursorReq = store.openCursor();
      cursorReq.onsuccess = (ev) => {
        const cursor = ev.target.result;
        if (!cursor) { resolve(out); return; }
        const val = cursor.value;
        const key = String(cursor.key);
        if (val && (val.buffer || val.blob)) {
          out.push({
            id: val.id || (key === "raheeq" ? "custom" : key),
            dbKey: key,
            name: (val.name || "كتاب محفوظ").replace(/\.pdf$/i, "").trim(),
            size: val.size || val.buffer?.byteLength || val.blob?.size || 0,
            addedAt: val.addedAt || 0,
            buffer: val.buffer || null,
            blob: val.blob || null,
          });
        }
        cursor.continue();
      };
      cursorReq.onerror = () => reject(cursorReq.error);
    });
    db.close();
    entries.sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
    return entries;
  }

  async function deleteCustomBookByKey(dbKey, bookId) {
    const db = await getBookDatabase();
    await new Promise((resolve, reject) => {
      const tx = db.transaction("books", "readwrite");
      tx.objectStore("books").delete(dbKey);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    customBooksEntries = customBooksEntries.filter((item) => item.dbKey !== dbKey && item.id !== bookId);
    if (data.preferences.bookReaderById && bookId) {
      delete data.preferences.bookReaderById[bookId];
      save();
    }
    savedBookEntry = customBooksEntries[0] || null;
    const removeBtn = document.querySelector("#remove-book");
    if (removeBtn) removeBtn.hidden = customBooksEntries.length === 0;
    renderBookShelf();
  }

  function makeBookBlobFromEntry(entry) {
    if (!entry) return null;
    if (entry.buffer) return new Blob([entry.buffer], { type: "application/pdf" });
    if (entry.blob) return entry.blob;
    return null;
  }

  async function retrieveBook() {
    const all = await retrieveAllCustomBooks();
    return all[0] || null;
  }

  function loadPdfJs() {
    if (pdfjsPromise) return pdfjsPromise;
    pdfjsPromise = import("./assets/vendor/pdfjs/pdf.min.mjs").then((pdfjs) => {
      pdfjs.GlobalWorkerOptions.workerSrc = new URL("./assets/vendor/pdfjs/pdf.worker.min.mjs", document.baseURI).href;
      return pdfjs;
    }).catch((error) => {
      pdfjsPromise = null;
      throw error;
    });
    return pdfjsPromise;
  }

  function bookReaderPrefs(bookId = activeBookId || "raheeq") {
    data.preferences.bookReaderById ||= {};
    if (data.preferences.bookReader && !data.preferences.bookReaderById.raheeq) {
      data.preferences.bookReaderById.raheeq = data.preferences.bookReader;
    }
    data.preferences.bookReaderById[bookId] ||= { page: 1, bookmarks: [], highlights: {} };
    const prefs = data.preferences.bookReaderById[bookId];
    prefs.bookmarks ||= [];
    prefs.highlights ||= {};
    if (bookId === "raheeq") {
      prefs.page = bookReadingPage(bookId, prefs.page);
      if (prefs.bookmarks.some(n => n !== bookReadingPage(bookId, n))) {
        prefs.bookmarks = [...new Set(prefs.bookmarks.map(n => bookReadingPage(bookId, n)))];
      }
    }
    return prefs;
  }

  function renderBookShelf() {
    const shelf = document.querySelector("#book-shelf");
    if (!shelf) return;
    shelf.replaceChildren();

    BOOKS_CATALOG.forEach((book) => {
      const prefs = bookReaderPrefs(book.id);
      const savedPage = Math.max(1, Number(prefs.page) || 1);
      const isActive = !document.querySelector("#book-viewer-wrap").hidden && activeBookId === book.id;
      const card = document.createElement("article");
      card.className = `book-shelf-card${isActive ? " is-active" : ""}`;
      card.dataset.bookId = book.id;

      const spine = document.createElement("button");
      spine.className = "edition-cover";
      spine.type = "button";
      spine.dataset.openCatalogBook = book.id;
      spine.setAttribute("aria-label","قراءة " + book.title);
      const cover = new Image();
      cover.alt = "";
      cover.src = book.url.replace("./assets/books/","qa/covers/").replace(".pdf",".jpg");
      spine.append(cover);
      const body = document.createElement("div");
      body.className = "book-shelf-body";
      const info = document.createElement("div");
      const title = document.createElement("h3");
      const author = document.createElement("span");
      const desc = document.createElement("p");
      title.textContent = book.title;
      author.className = "book-shelf-author";
      author.textContent = book.author;
      desc.textContent = book.description;
      info.append(title, author, desc);
      const footer = document.createElement("div");
      footer.className = "book-shelf-actions";
      const readBtn = document.createElement("button");
      readBtn.type = "button";
      readBtn.className = `button ${isActive ? "button-olive" : "button-outline"}`;
      readBtn.dataset.openCatalogBook = book.id;
      readBtn.textContent = savedPage > 1 ? `صفحة ${formatNumber(savedPage)}` : "قراءة";
      const downloadLink = document.createElement("a");
      downloadLink.className = "book-download";
      downloadLink.href = book.url;
      downloadLink.download = "";
      downloadLink.textContent = "تنزيل PDF";
      footer.append(readBtn, downloadLink);
      if (prefs.bookmarks?.length) {
        const badge = document.createElement("small");
        badge.className = "book-shelf-progress";
        badge.textContent = `${formatNumber(prefs.bookmarks.length)} علامة مرجعية`;
        info.append(badge);
      }
      body.append(info, footer);
      card.append(spine, body);
      shelf.append(card);
    });

    // User-added PDF books sit directly below «السيرة النبوية لابن هشام» in the exact same shelf!
    customBooksEntries.forEach((entry) => {
      const prefs = bookReaderPrefs(entry.id);
      const savedPage = Math.max(1, Number(prefs.page) || 1);
      const isActive = !document.querySelector("#book-viewer-wrap").hidden && activeBookId === entry.id;
      const card = document.createElement("article");
      card.className = `book-shelf-card${isActive ? " is-active" : ""}`;
      card.dataset.bookId = entry.id;
      const spine = document.createElement("div");
      spine.className = "book-cover-spine";
      spine.dataset.bookTint = "indigo";
      const spineInner = document.createElement("div");
      const spineTitle = document.createElement("strong");
      spineTitle.textContent = entry.name.slice(0, 28);
      const spineBadge = document.createElement("small");
      spineBadge.textContent = "كتابي · PDF";
      spineInner.append(spineTitle, spineBadge);
      spine.append(spineInner);
      const body = document.createElement("div");
      body.className = "book-shelf-body";
      const info = document.createElement("div");
      const title = document.createElement("h3");
      const author = document.createElement("span");
      const desc = document.createElement("p");
      title.textContent = entry.name;
      author.className = "book-shelf-author";
      const sizeLabel = entry.size
        ? (entry.size < 1024 * 1024 ? `${Math.max(1, Math.round(entry.size / 1024))} KB · ` : `${(entry.size / (1024 * 1024)).toFixed(1)} MB · `)
        : "";
      author.textContent = `${sizeLabel}كتابك المضاف · محفوظ على جهازك`;
      desc.textContent = savedPage > 1
        ? `توقفت عند صفحة ${formatNumber(savedPage)} — يُحفظ موضع القراءة والعلامات تلقائيًا.`
        : "محفوظ دائمًا ضمن مكتبتك مع حفظ موضع القراءة والتظليل والعلامات.";
      info.append(title, author, desc);
      if (prefs.bookmarks?.length) {
        const badge = document.createElement("small");
        badge.className = "book-shelf-progress";
        badge.textContent = `${formatNumber(prefs.bookmarks.length)} علامة مرجعية`;
        info.append(badge);
      }
      const footer = document.createElement("div");
      footer.className = "book-shelf-actions";
      const readBtn = document.createElement("button");
      readBtn.type = "button";
      readBtn.className = `button ${isActive ? "button-olive" : "button-outline"}`;
      readBtn.dataset.openCustomBook = entry.id;
      readBtn.textContent = savedPage > 1 ? `أكمل من صفحة ${formatNumber(savedPage)} ←` : "افتح الكتاب ←";
      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "book-delete-custom";
      delBtn.dataset.deleteCustomBook = entry.dbKey;
      delBtn.dataset.deleteCustomBookId = entry.id;
      delBtn.textContent = "حذف";
      footer.append(readBtn, delBtn);
      body.append(info, footer);
      card.append(spine, body);
      shelf.append(card);
    });
  }

  function applyBookReaderTheme(theme = data.preferences.bookReaderTheme || "paper") {
    const wrap = document.querySelector("#book-viewer-wrap");
    if (!wrap) return;
    wrap.dataset.readerTheme = theme;
    data.preferences.bookReaderTheme = theme;
    wrap.querySelectorAll("[data-reader-theme-btn]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.readerThemeBtn === theme);
    });
  }

  // Physical PDF page numbers are the permanent keys for progress, marks and notes.
  function bookReadingPage(id, page, direction = 1) {
    const number = Math.max(1, Math.trunc(Number(page)) || 1);
    if (id === "raheeq" && (number === 2 || number === 6)) return number + (direction < 0 ? -1 : 1);
    return number;
  }

  // Keep a page's frame stable when re-rendering at a different zoom or orientation.
  const bookScanBoxes = new Map();
  function bookScanFrame(canvas, id, page) {
    const key = id + "/" + page;
    const strokes = bookReaderPrefs(id).highlights[String(page)];
    if (strokes?.length) return strokes[0].frame || null; // Legacy marks used the previous crop.
    if (bookScanBoxes.has(key)) return bookScanBoxes.get(key);
    const full = { l: 0, t: 0, r: 1, b: 1 };
    if (page === 1) return full;
    const sample = document.createElement("canvas");
    try {
      const scale = Math.min(1, 800 / Math.max(canvas.width, canvas.height));
      const w = sample.width = Math.round(canvas.width * scale);
      const h = sample.height = Math.round(canvas.height * scale);
      const context = sample.getContext("2d", { alpha: false, willReadFrequently: true });
      context.drawImage(canvas, 0, 0, w, h);
      const pixels = context.getImageData(0, 0, w, h).data;
      const cols = new Uint16Array(w), rows = new Uint16Array(h);
      // Ignore the gold border of الرحيق and dark scanner edges of نور اليقين.
      // Keep the light publisher's imprint on الشمائل as part of the page.
      const marginX = Math.floor(w * (id === "raheeq" ? .096 : id === "noor-al-yaqeen" ? .042 : 0));
      const marginY = Math.floor(h * (id === "raheeq" ? .045 : id === "noor-al-yaqeen" ? .018 : 0));
      const threshold = id === "shamail" ? 245 : 180;
      for (let y = marginY; y < h - marginY; y++) {
        for (let x = marginX, i = 4 * (y * w + x); x < w - marginX; x++, i += 4) {
          if (pixels[i] + 2 * pixels[i+1] + pixels[i+2] < threshold * 4) {
            cols[x]++;
            rows[y]++;
          }
        }
      }
      function bounds(counts, maxTrim, padding) {
        const n = counts.length;
        let a = 0, b = n;
        // In the Raheeq scan, dust and narrow marks along the binding
        // can be as dark as ink. Require nearby print before enlarging the crop.
        function inkAt(index,step) {
          if (counts[index] < 3) return false;
          if (id !== "raheeq" || counts !== cols) return true;
          let columns=1;
          for (let k=1;k<8;k++) {
            if (counts[index+k*step]>=3 && ++columns>=3) return true;
          }
          return false;
        }
        while (a < n && !inkAt(a,1)) a++;
        while (b > a && !inkAt(b-1,-1)) b--;
        if (b - a < .33 * n) return [0, 1];
        return [Math.min(maxTrim, Math.max(0, a / n - padding)),
          Math.max(1 - maxTrim, Math.min(1, b / n + padding))];
      }
      const [l, r] = bounds(cols, .20, id === "raheeq" ? .027 : .022);
      const [t, b] = bounds(rows, .115, .014);
      const frame = { l, t, r, b };
      bookScanBoxes.set(key, frame);
      return frame;
    } catch {
      return full;
    } finally {
      sample.width = sample.height = 0;
    }
  }

  function cropPdfCanvasToContent(raw, out, id, page, viewport) {
    const frame = BOOKS_CATALOG.some(book => book.id === id) && bookScanFrame(raw, id, page);
    if (!frame) return cropLegacyPdfCanvas(raw, out, id, page, viewport);
    const left = Math.floor(frame.l * raw.width);
    const top = Math.floor(frame.t * raw.height);
    const width = Math.ceil(frame.r * raw.width) - left;
    const height = Math.ceil(frame.b * raw.height) - top;
    // Copy pixels once, without inflating a cropped scan or changing its proportions.
    out.width = viewport.width = width;
    out.height = viewport.height = height;
    out.getContext("2d", { alpha: false }).drawImage(raw, -left, -top);
    raw.width = raw.height = 0;
    bookScanBoxes.set(id + "/" + page, frame);
  }

  function computeBookBaseWidth(aspect = 496/700) {
    const area = document.querySelector("#book-stage-scroll");
    return Math.min(area.clientWidth || innerWidth, (area.clientHeight || innerHeight) * aspect);
  }
  window.addEventListener("resize", () => {
    if (!document.querySelector("#book-viewer-wrap").hidden) setBookZoom(bookZoom);
  });

  function setBookZoom(nextZoom = 1, aspect = null) {
    bookZoom = Math.max(0.9, Math.min(3.0, Math.round(nextZoom * 100) / 100));
    const stage = document.querySelector("#book-stage");
    const scrollEl = document.querySelector("#book-stage-scroll");
    const label = document.querySelector("#book-zoom-label");
    if (stage) {
      stage.style.transform = "";
      const effAspect = aspect || (() => {
        const cur = stage.style.aspectRatio;
        if (cur && cur.includes("/")) {
          const [w, h] = cur.split("/").map(Number);
          if (w > 0 && h > 0) return w / h;
        }
        return 496 / 700;
      })();
      const baseWidth = computeBookBaseWidth(effAspect);
      stage.style.width = `${Math.floor(Math.min(baseWidth * bookZoom, 4096))}px`;
      const zoomed = bookZoom > 1;
      stage.classList.toggle("is-zoomed", zoomed);
      scrollEl?.classList.toggle("is-zoomed", zoomed);
    }
    if (label) label.textContent = `${formatNumber(Math.round(bookZoom * 100))}٪`;
  }

  function clearBookPreRenderCache() {
    for (const c of bookPageCache.values()) {
      c.canvas.width = c.canvas.height = 0;
    }
    bookPageCache.clear();
  }

  function detectCanvasContentFraction(canvas) {
    const w = canvas.width;
    const h = canvas.height;
    if (w < 40 || h < 40) return null;
    try {
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      const img = ctx.getImageData(0, 0, w, h).data;
      const step = Math.max(2, Math.floor(Math.min(w, h) / 260));
      const cols = Math.ceil(w / step);
      const rows = Math.ceil(h / step);
      const colHits = new Uint16Array(cols);
      const rowHits = new Uint16Array(rows);
      for (let ry = 0, y = 0; y < h; y += step, ry++) {
        const rowOff = y * w * 4;
        for (let cx = 0, x = 0; x < w; x += step, cx++) {
          const i = rowOff + x * 4;
          if (img[i] < 240 || img[i + 1] < 240 || img[i + 2] < 240) {
            colHits[cx]++;
            rowHits[ry]++;
          }
        }
      }
      const minColThreshold = Math.max(3, Math.floor(rows * 0.015));
      const minRowThreshold = Math.max(3, Math.floor(cols * 0.015));
      let minC = cols;
      let maxC = -1;
      for (let c = 0; c < cols; c++) {
        if (colHits[c] >= minColThreshold) {
          if (c < minC) minC = c;
          if (c > maxC) maxC = c;
        }
      }
      let minR = rows;
      let maxR = -1;
      for (let r = 0; r < rows; r++) {
        if (rowHits[r] >= minRowThreshold) {
          if (r < minR) minR = r;
          if (r > maxR) maxR = r;
        }
      }
      if (maxC <= minC || maxR <= minR) return null;
      return {
        l: Math.max(0, Math.min(0.24, (minC * step) / w - 0.012)),
        t: Math.max(0, Math.min(0.24, (minR * step) / h - 0.012)),
        r: Math.max(0.76, Math.min(1, ((maxC + 1) * step) / w + 0.012)),
        b: Math.max(0.76, Math.min(1, ((maxR + 1) * step) / h + 0.012)),
      };
    } catch {
      return null;
    }
  }

  function cropLegacyPdfCanvas(rawCanvas, outCanvas, bookId, pageNumber, viewportMeta) {
    const w = rawCanvas.width;
    const h = rawCanvas.height;
    let frac = detectCanvasContentFraction(rawCanvas);
    const key = String(bookId || "default");

    if (pageNumber >= 2) {
      const existing = bookCropProfiles.get(key);
      if (frac) {
        const boxW = frac.r - frac.l;
        const boxH = frac.b - frac.t;
        if (boxW >= 0.45 && boxH >= 0.36) {
          if (existing) {
            frac = {
              l: Math.min(existing.l, frac.l),
              t: Math.min(existing.t, frac.t),
              r: Math.max(existing.r, frac.r),
              b: Math.max(existing.b, frac.b),
            };
          }
          bookCropProfiles.set(key, frac);
        } else if (existing) {
          frac = existing;
        }
      } else if (existing) {
        frac = existing;
      }
    }

    const sx = frac ? Math.floor(frac.l * w) : 0;
    const sy = frac ? Math.floor(frac.t * h) : 0;
    const sw = frac ? Math.max(32, Math.floor(frac.r * w) - sx) : w;
    const sh = frac ? Math.max(32, Math.floor(frac.b * h) - sy) : h;

    outCanvas.width = w;
    outCanvas.height = Math.max(1, Math.round(w * (sh / sw)));
    const outCtx = outCanvas.getContext("2d", { alpha: false });
    outCtx.fillStyle = "#ffffff";
    outCtx.fillRect(0, 0, outCanvas.width, outCanvas.height);
    outCtx.drawImage(rawCanvas, sx, sy, sw, sh, 0, 0, outCanvas.width, outCanvas.height);

    rawCanvas.width = 0;
    rawCanvas.height = 0;
    viewportMeta.width = sw;
    viewportMeta.height = sh;
  }

  async function renderPdfPageToCanvas(pageNumber, stageWidth) {
    const page = await bookPdfDocument.getPage(pageNumber);
    const baseViewport = page.getViewport({ scale: 1 });
    const renderBaseW = Math.max(stageWidth, 540);
    const displayScale = renderBaseW / baseViewport.width;
    const viewport = page.getViewport({ scale: displayScale });
    const maxDpr = bookZoom > 1.8 ? 1.35 : 1.75;
    const ratio = Math.min(window.devicePixelRatio || 1, maxDpr);
    const rawCanvas = document.createElement("canvas");
    rawCanvas.width = Math.max(1, Math.round(viewport.width * ratio));
    rawCanvas.height = Math.max(1, Math.round(viewport.height * ratio));
    const context = rawCanvas.getContext("2d", { alpha: false });
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, rawCanvas.width, rawCanvas.height);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    const rawTask = page.render({ canvasContext: context, viewport });
    const outCanvas = document.createElement("canvas");
    const viewportMeta = { width: viewport.width, height: viewport.height };
    const bookIdAtStart = activeBookId;
    const renderTask = {
      cancel: () => rawTask.cancel(),
      promise: rawTask.promise.then(() => {
        cropPdfCanvasToContent(rawCanvas, outCanvas, bookIdAtStart, pageNumber, viewportMeta);
      }),
    };
    return { renderTask, canvas: outCanvas, viewport: viewportMeta };
  }

  function warmBookNeighborCache(pageNumber, stageWidth) {
    if (!bookPdfDocument) return;
    const source = bookPdfDocument;
    [1, -1].forEach(step => {
      const neighbor = bookReadingPage(activeBookId, pageNumber + step, step);
      if (neighbor === pageNumber) return;
      if (neighbor < 1 || neighbor > bookPdfDocument.numPages || bookPageCache.has(neighbor)) return;
      renderPdfPageToCanvas(neighbor, stageWidth).then(async ({ renderTask, canvas, viewport }) => {
        try {
          await renderTask.promise;
          if (source !== bookPdfDocument) {
            canvas.width = canvas.height = 0;
            return;
          }
          if (bookPageCache.size >= 4) {
            const oldestKey = bookPageCache.keys().next().value;
            const old = bookPageCache.get(oldestKey);
            if (old?.canvas) { old.canvas.width = 0; old.canvas.height = 0; }
            bookPageCache.delete(oldestKey);
          }
          bookPageCache.set(neighbor, { canvas, viewport, stageWidth });
        } catch {
          canvas.width = 0;
          canvas.height = 0;
        }
      }).catch(() => {});
    });
  }

  // Keep the visible page independent of both toolbars and Android's system chrome.
  const readingDialog = document.getElementById("book-viewer-wrap");
  const readingSurface = document.getElementById("book-stage-scroll");
  const penDone = document.getElementById("book-pen-done");
  let readingTap = null;

  function showReadingTools(show) {
    readingDialog.classList.toggle("with-tools", show);
    readingSurface.setAttribute("aria-expanded", String(show));
    for (const bar of readingDialog.querySelectorAll(".book-viewer-heading, .book-bottom-dock")) {
      bar.inert = !show;
    }
  }
  function setReadingPen(enabled) {
    const button = document.getElementById("book-highlight-toggle");
    button.setAttribute("aria-pressed", String(enabled));
    button.textContent = enabled ? "التظليل مفعّل" : "فعّل التظليل";
    document.getElementById("book-stage").classList.toggle("highlighting", enabled);
    penDone.hidden = !enabled;
    if (enabled) showReadingTools(false);
    bookHighlightStroke = null;
    readingTap = null;
  }
  function finishPaperTurn() {
    clearTimeout(bookFlipTimer);
    const sheet = document.getElementById("book-flip-sheet");
    sheet.hidden = true;
    sheet.className = "";
    const face = document.getElementById("book-flip-canvas");
    if (face.width) face.width = face.height = 0;
  }
  function resetReadingMode(open) {
    finishPaperTurn();
    setReadingPen(false);
    showReadingTools(false);
    bookSwipeStartX = null;
    pinchState = null;
    nativeBridge.setBookImmersive(open);
    if (open) readingSurface.focus({preventScroll:true});
  }
  penDone.addEventListener("click", () => {
    setReadingPen(false);
    showReadingTools(true);
    readingSurface.focus({preventScroll:true});
  });
  readingSurface.addEventListener("pointerdown", e => {
    readingTap = e.isPrimary && e.button === 0 && penDone.hidden
      ? {x:e.clientX, y:e.clientY, id:e.pointerId, time:e.timeStamp} : null;
  });
  readingSurface.addEventListener("pointermove", e => {
    if (readingTap && Math.hypot(e.clientX-readingTap.x, e.clientY-readingTap.y) > 9) readingTap = null;
  });
  readingSurface.addEventListener("pointercancel", () => { readingTap = null; });
  readingSurface.addEventListener("pointerup", e => {
    const start = readingTap;
    readingTap = null;
    if (!start || e.pointerId !== start.id || !penDone.hidden ||
        e.timeStamp - start.time > 500 || Math.hypot(e.clientX-start.x,e.clientY-start.y)>9) return;
    showReadingTools(!readingDialog.classList.contains("with-tools"));
  });
  readingSurface.addEventListener("click", e => {
    if (e.detail === 0 && penDone.hidden) showReadingTools(!readingDialog.classList.contains("with-tools"));
  });
  readingSurface.addEventListener("keydown", e => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (penDone.hidden) readingSurface.click();
      else penDone.click();
    }
  });
  window.addEventListener("pagehide", () => {
    if (!readingDialog.hidden) nativeBridge.setBookImmersive(false);
  });
  window.addEventListener("pageshow", () => {
    if (!readingDialog.hidden) nativeBridge.setBookImmersive(true);
  });


  function closeBookReader() {
    const wrap = document.querySelector("#book-viewer-wrap");
    if (!wrap || wrap.hidden) return;
    ++bookOpenToken;
    ++bookRenderToken;
    resetReadingMode(false);
    wrap.hidden = true;
    document.body.style.overflow = "";
    renderBookShelf();
  }

  function updateBookToolbar() {
    if (!bookPdfDocument) return;
    const targetPage = bookRequestedPage || bookPage;
    const totalPages = bookPdfDocument.numPages;
    const pageInput = document.querySelector("#book-page-input");
    const slider = document.querySelector("#book-page-slider");
    const pctEl = document.querySelector("#book-progress-pct");
    document.querySelector("#book-page-count").textContent = `${formatNumber(targetPage)} من ${formatNumber(totalPages)}`;
    document.querySelector("#book-page-total").textContent = `/ ${formatNumber(totalPages)}`;
    pageInput.max = String(totalPages);
    pageInput.value = String(targetPage);
    if (slider) {
      slider.max = String(totalPages);
      slider.value = String(targetPage);
    }
    if (pctEl) {
      const pct = Math.round((targetPage / totalPages) * 100);
      pctEl.textContent = `${formatNumber(pct)}٪`;
    }
    document.querySelector("#book-prev").disabled = targetPage <= 1;
    document.querySelector("#book-next").disabled = targetPage >= totalPages;
    document.querySelector("#book-bookmark").textContent = bookReaderPrefs().bookmarks.includes(bookPage) ? "أزل علامة الصفحة" : "أضف علامة مرجعية";
  }

  function renderBookBookmarks() {
    const list = document.querySelector("#book-bookmarks");
    const bookmarks = bookReaderPrefs().bookmarks.slice().sort((a, b) => a - b);
    list.replaceChildren();
    list.hidden = bookmarks.length === 0;
    bookmarks.forEach((pageNumber) => {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.bookPage = String(pageNumber);
      button.textContent = `صفحة ${formatNumber(pageNumber)}`;
      list.append(button);
    });
  }

  function drawBookHighlights(pageNumber = bookPage) {
    const canvas = document.querySelector("#book-annotations");
    if (!canvas.width || !canvas.height) return;
    const context = canvas.getContext("2d");
    context.clearRect(0, 0, canvas.width, canvas.height);
    const strokes = bookReaderPrefs().highlights[String(pageNumber)] || [];
    context.lineCap = "round";
    context.lineJoin = "round";
    context.lineWidth = Math.max(14, canvas.width * .025);
    context.strokeStyle = "rgba(194, 163, 76, .34)";
    strokes.forEach((stroke) => {
      if (!stroke.points?.length) return;
      context.beginPath();
      stroke.points.forEach((point, index) => {
        const x = point.x * canvas.width;
        const y = point.y * canvas.height;
        if (!index) context.moveTo(x, y);
        else context.lineTo(x, y);
      });
      if (stroke.points.length === 1) context.lineTo(stroke.points[0].x * canvas.width + 1, stroke.points[0].y * canvas.height + 1);
      context.stroke();
    });
    if (bookHighlightStroke?.page === pageNumber) {
      context.beginPath();
      bookHighlightStroke.points.forEach((point, index) => {
        const x = point.x * canvas.width;
        const y = point.y * canvas.height;
        if (!index) context.moveTo(x, y);
        else context.lineTo(x, y);
      });
      context.stroke();
    }
  }

  function playPaperSound() {
    try {
      bookAudioContext ||= new (window.AudioContext || window.webkitAudioContext)();
      if (bookAudioContext.state === "suspended") bookAudioContext.resume();
      const duration = .18;
      const buffer = bookAudioContext.createBuffer(1, bookAudioContext.sampleRate * duration, bookAudioContext.sampleRate);
      const samples = buffer.getChannelData(0);
      for (let index = 0; index < samples.length; index += 1) samples[index] = (Math.random() * 2 - 1) * (1 - index / samples.length);
      const source = bookAudioContext.createBufferSource();
      const filter = bookAudioContext.createBiquadFilter();
      const volume = bookAudioContext.createGain();
      source.buffer = buffer;
      filter.type = "bandpass";
      filter.frequency.value = 1100;
      filter.Q.value = .6;
      volume.gain.setValueAtTime(.0001, bookAudioContext.currentTime);
      volume.gain.exponentialRampToValueAtTime(.055, bookAudioContext.currentTime + .035);
      volume.gain.exponentialRampToValueAtTime(.0001, bookAudioContext.currentTime + duration);
      source.connect(filter).connect(volume).connect(bookAudioContext.destination);
      source.start();
      source.stop(bookAudioContext.currentTime + duration);
    } catch { /* Page reading remains usable if Web Audio is unavailable. */ }
  }

  async function renderBookPage(targetPage, direction = 0, force = false) {
    if (!bookPdfDocument) return;
    const pageNumber = Math.min(bookPdfDocument.numPages, bookReadingPage(activeBookId, targetPage, direction));
    if (!force && pageNumber === bookRequestedPage && (bookRenderTask || bookRenderedPage === pageNumber)) {
      updateBookToolbar();
      return;
    }
    bookRequestedPage = pageNumber;
    const token = ++bookRenderToken;
    const stage = document.querySelector("#book-stage");
    const currentCanvas = document.querySelector("#book-canvas");
    const flipSheet = document.querySelector("#book-flip-sheet");
    const flipCanvas = document.querySelector("#book-flip-canvas");

    const annotations = document.querySelector("#book-annotations");
    const loading = document.querySelector("#book-loading");
    if (bookRenderTask) {
      try { bookRenderTask.cancel(); } catch { /* a finished task needs no cancellation */ }
      bookRenderTask = null;
    }
    stage.setAttribute("aria-busy", "true");
    updateBookToolbar();
    loading.hidden = bookRenderedPage > 0 && currentCanvas.width > 0;
    try {
      const stageWidth = Math.max(280, stage.clientWidth || computeBookBaseWidth());
      let nextCanvas;
      let viewport;
      const cached = !force ? bookPageCache.get(pageNumber) : null;
      if (cached && Math.abs(cached.stageWidth - stageWidth) < 24 && cached.canvas?.width > 0) {
        nextCanvas = cached.canvas;
        viewport = cached.viewport;
        bookPageCache.delete(pageNumber);
      } else {
        const res = await renderPdfPageToCanvas(pageNumber, stageWidth);
        if (token !== bookRenderToken) return;
        bookRenderTask = res.renderTask;
        await res.renderTask.promise;
        if (token !== bookRenderToken) return;
        nextCanvas = res.canvas;
        viewport = res.viewport;
      }

      const turn = bookRenderedPage > 0 && currentCanvas.width > 0 && direction && bookZoom <= 1 &&
        !matchMedia("(prefers-reduced-motion: reduce)").matches;
      finishPaperTurn();
      if (turn) {
        flipCanvas.width = currentCanvas.width;
        flipCanvas.height = currentCanvas.height;
        flipCanvas.style.width = stage.style.width;
        flipCanvas.style.height = "auto";
        const face = flipCanvas.getContext("2d", {alpha:false});
        face.drawImage(currentCanvas, 0, 0);
        if (annotations.width) face.drawImage(annotations, 0, 0);
      }
      currentCanvas.width = nextCanvas.width;
      currentCanvas.height = nextCanvas.height;
      currentCanvas.getContext("2d", { alpha: false }).drawImage(nextCanvas, 0, 0);
      nextCanvas.width = 0;
      nextCanvas.height = 0;
      const pageAspect = viewport.width / viewport.height;
      stage.style.aspectRatio = `${viewport.width} / ${viewport.height}`;
      setBookZoom(bookZoom, pageAspect);
      if (!force) {
        bookStageScroll.scrollTop = 0;
        bookStageScroll.scrollLeft = 0;
      }
      annotations.width = currentCanvas.width;
      annotations.height = currentCanvas.height;
      bookPage = pageNumber;
      bookRenderedPage = pageNumber;
      bookRequestedPage = pageNumber;
      const currentPrefs = bookReaderPrefs();
      currentPrefs.page = pageNumber;
      currentPrefs.lastReadAt = Date.now();
      save();
      updateBookToolbar();
      drawBookHighlights();
      if (turn) {
        flipSheet.hidden = false;
        flipSheet.className = direction > 0 ? "peel-right" : "peel-left";
        bookFlipTimer = setTimeout(finishPaperTurn, 440);
      }
      if (direction && bookRenderedPage > 0) playPaperSound();
      loading.hidden = true;
      stage.setAttribute("aria-busy", "false");
      warmBookNeighborCache(pageNumber, Math.max(280, stage.clientWidth || stageWidth));
    } catch (error) {
      if (token === bookRenderToken && error?.name !== "RenderingCancelledException") {
        bookRequestedPage = bookRenderedPage || bookPage;
        const message = "تعذّر تحميل الصفحة المطلوبة؛ أبقينا الصفحة السابقة ظاهرة. جرّب التقليب مرة أخرى.";
        if (bookRenderedPage > 0 && currentCanvas.width > 0) {
          loading.hidden = true;
          document.querySelector("#book-status").textContent = message;
        } else {
          loading.textContent = "تعذّر تجهيز الصفحة. أعد فتح الكتاب أو جرّب نسخة PDF أخرى.";
          loading.hidden = false;
        }
        updateBookToolbar();
      }
    } finally {
      if (token === bookRenderToken) {
        bookRenderTask = null;
        stage.setAttribute("aria-busy", "false");
      }
    }
  }

  async function openBookDocument({ id = "raheeq", url = "./assets/books/raheeq-almakhtoum.pdf", blob = null, name = "الرحيق المختوم", included = false } = {}) {
    const openToken = ++bookOpenToken;
    activeBookId = id;
    activeBookTitle = name;
    const wrap = document.querySelector("#book-viewer-wrap");
    const loading = document.querySelector("#book-loading");
    let failureStage = "تحميل مكتبة القراءة";
    wrap.hidden = false;
    document.body.style.overflow = "hidden";
    resetReadingMode(true);
    applyBookReaderTheme();
    bookZoom = 1;
    requestAnimationFrame(() => setBookZoom(1));
    renderBookShelf();
    loading.textContent = "جارٍ تجهيز صفحات الكتاب…";
    loading.hidden = false;
    document.querySelector("#book-stage").setAttribute("aria-busy", "true");
    document.querySelector("#book-file-name").textContent = name;
    const removeBtnEl = document.querySelector("#remove-book");
    if (removeBtnEl) removeBtnEl.hidden = customBooksEntries.length === 0;
    document.querySelector("#book-status").textContent = included
      ? `تقرأ الآن «${name}»؛ موضع القراءة والعلامات تُحفظ تلقائيًا لكل كتاب.`
      : "نسختك محفوظة على هذا الجهاز.";
    try {
      clearBookPreRenderCache();
      if (bookLoadingTask) {
        try { await bookLoadingTask.destroy(); } catch { /* a finished task needs no cancellation */ }
        bookLoadingTask = null;
      }
      const pdfjs = await loadPdfJs();
      if (openToken !== bookOpenToken) return;
      ++bookRenderToken;
      if (bookRenderTask) {
        try { bookRenderTask.cancel(); } catch { /* a finished task needs no cancellation */ }
        bookRenderTask = null;
      }
      if (bookPdfDocument) await bookPdfDocument.destroy();
      if (openToken !== bookOpenToken) return;
      bookPdfDocument = null;
      bookRenderedPage = 0;
      bookPage = 1;
      bookRequestedPage = 1;
      document.querySelector("#book-canvas").width = 0;
      document.querySelector("#book-canvas").height = 0;
      const flipSheetEl = document.querySelector("#book-flip-sheet");
      if (flipSheetEl) flipSheetEl.hidden = true;
      document.querySelector("#book-flip-canvas").width = 0;
      document.querySelector("#book-flip-canvas").height = 0;
      document.querySelector("#book-annotations").width = 0;
      document.querySelector("#book-annotations").height = 0;
      failureStage = "تحميل ملف الكتاب";
      const loadingTask = blob
        ? pdfjs.getDocument({ data: await blob.arrayBuffer(), isEvalSupported: false })
        : pdfjs.getDocument({
          url: new URL(url, document.baseURI).href,
          disableRange: true,
          disableStream: false,
          disableAutoFetch: false,
          isEvalSupported: false,
        });
      bookLoadingTask = loadingTask;
      const loadedDocument = await loadingTask.promise;
      if (openToken !== bookOpenToken) {
        await loadedDocument.destroy();
        return;
      }
      bookPdfDocument = loadedDocument;
      bookLoadingTask = null;
      document.querySelector("#book-file-name").textContent = name;
      const savedPage = bookReaderPrefs(activeBookId).page || 1;
      bookPage = Math.min(savedPage, bookPdfDocument.numPages);
      bookRequestedPage = bookPage;
      renderBookBookmarks();
      failureStage = "عرض الصفحة";
      await renderBookPage(bookPage);
      if (openToken !== bookOpenToken) return;
      if (bookRenderedPage === bookPage) {
        document.querySelector("#book-status").textContent = `${name} — ${formatNumber(bookPdfDocument.numPages)} صفحة. الموضع والعلامات محفوظة على جهازك.`;
      }
    } catch (error) {
      if (openToken !== bookOpenToken) return;
      showReadingTools(true);
      bookLoadingTask = null;
      console.error(`[مع الرسول] تعذّر ${failureStage}.`, error);
      document.querySelector("#book-stage").setAttribute("aria-busy", "false");
      loading.textContent = `تعذّر ${failureStage}. أعد المحاولة بعد قليل.`;
      loading.hidden = false;
      document.querySelector("#book-status").textContent = loading.textContent;
    }
  }

  function showBook(entry) {
    const blob = makeBookBlobFromEntry(entry);
    if (!blob) return;
    savedBookEntry = entry;
    openBookDocument({ id: entry.id || "custom", blob, name: entry.name || "كتابي المحفوظ" });
  }

  function showCustomBookById(bookId) {
    const entry = customBooksEntries.find((item) => item.id === bookId);
    if (entry) showBook(entry);
  }

  function showCatalogBook(bookId) {
    const book = BOOKS_CATALOG.find((item) => item.id === bookId) || BOOKS_CATALOG[0];
    openBookDocument({ id: book.id, url: book.url, name: book.title, included: true });
  }

  async function restoreBook() {
    applyBookReaderTheme();
    try {
      customBooksEntries = await retrieveAllCustomBooks();
      savedBookEntry = customBooksEntries[0] || null;
      renderBookShelf();
      const removeBtn = document.querySelector("#remove-book");
      if (removeBtn) removeBtn.hidden = customBooksEntries.length === 0;
      const statusEl = document.querySelector("#book-status");
      if (statusEl) {
        if (customBooksEntries.length) {
          statusEl.hidden = false;
          statusEl.textContent = `لديك ${formatNumber(customBooksEntries.length)} كتاب محفوظ على جهازك في الأعلى، ويظل محفوظًا تلقائيًا بعد إغلاق التطبيق.`;
        } else {
          statusEl.hidden = true;
        }
      }
    } catch {
      renderBookShelf();
    }
  }

  async function deliverDailyHadithNotification(force = false) {
    if (!("Notification" in window) || Notification.permission !== "granted") return false;
    const todayId = getDateKey();
    if (!force && data.preferences.lastHadithNotifiedDate === todayId) return false;
    const hadith = todayHadith();
    const title = "نفحة محبة من هديه ﷺ · حديث اليوم";
    const options = {
      body: `تذكرة ودّ ولطف لقلبك اليوم 🌿 قال رسول الله ﷺ: «${hadith.text}» — ${hadith.source}`,
      tag: `daily-hadith-${todayId}`,
      icon: "./icon.svg",
      data: { screen: "home" },
    };
    try {
      const registration = await navigator.serviceWorker?.ready;
      if (registration?.showNotification) {
        await registration.showNotification(title, options);
      } else {
        new Notification(title, options);
      }
      data.preferences.lastHadithNotifiedDate = todayId;
      save();
      return true;
    } catch {
      return false;
    }
  }

  let gentleNudgePool = [];
  let gentleNudgePromise = null;

  async function loadGentleNudges() {
    if (gentleNudgePool.length) return gentleNudgePool;
    if (gentleNudgePromise) return gentleNudgePromise;
    gentleNudgePromise = fetch("./assets/seerah/nudges.json")
      .then((res) => (res.ok ? res.json() : []))
      .then((items) => {
        gentleNudgePool = Array.isArray(items) && items.length ? items : [
          { title: "طريقٌ إلى الجنة ينتظرك 🌿", body: "قال ﷺ: «من سلك طريقًا يلتمس فيه علمًا سهّل الله له به طريقًا إلى الجنة». خطوة صغيرة اليوم تكمل بها رحلتك في السيرة." },
        ];
        return gentleNudgePool;
      })
      .catch(() => {
        gentleNudgePromise = null;
        return [
          { title: "طريقٌ إلى الجنة ينتظرك 🌿", body: "قال ﷺ: «من سلك طريقًا يلتمس فيه علمًا سهّل الله له به طريقًا إلى الجنة». خطوة صغيرة اليوم تكمل بها رحلتك في السيرة." },
        ];
      });
    return gentleNudgePromise;
  }

  function pickNextGentleNudgeIndex(total) {
    if (total <= 1) return 0;
    const lastIdx = Number.isInteger(data.preferences.lastNudgeIndex) ? data.preferences.lastNudgeIndex : -1;
    let queue = Array.isArray(data.preferences.nudgeQueue) ? data.preferences.nudgeQueue.filter((i) => i >= 0 && i < total) : [];
    if (!queue.length) {
      queue = Array.from({ length: total }, (_, i) => i);
      for (let i = queue.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [queue[i], queue[j]] = [queue[j], queue[i]];
      }
      if (queue[0] === lastIdx && queue.length > 1) {
        [queue[0], queue[queue.length - 1]] = [queue[queue.length - 1], queue[0]];
      }
    }
    const nextIdx = queue.shift();
    data.preferences.nudgeQueue = queue;
    data.preferences.lastNudgeIndex = nextIdx;
    return nextIdx;
  }

  function getLatestPausedBookEntry() {
    return Object.entries(data.preferences.bookReaderById || {})
      .map(([id, prefs]) => ({ id, prefs, meta: BOOKS_CATALOG.find((b) => b.id === id) }))
      .filter((entry) => entry.prefs?.page > 1 && entry.prefs.lastReadAt)
      .sort((a, b) => (b.prefs.lastReadAt || 0) - (a.prefs.lastReadAt || 0))[0] || null;
  }

  function openNotifStateDb() {
    if (!("indexedDB" in window)) return Promise.resolve(null);
    return new Promise((resolve) => {
      try {
        const req = indexedDB.open("ma3a-rasool-notif", 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains("state")) db.createObjectStore("state");
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  function getNotifPermissionState() {
    if (nativeBridge.isAvailable()) {
      return nativeBridge.hasNotificationPermission() ? "granted" : "default";
    }
    return "Notification" in window ? Notification.permission : "unsupported";
  }


  async function syncSwNotificationSnapshot(immediate = false, extraFlags = {}) {
    if (nativeBridge.isAvailable() && nativeBridge.hasNotificationPermission() == null) return;
    const prayerAccess = !nativeBridge.isAvailable() || nativeBridge.hasNotificationPermission();
    const latestBook = getLatestPausedBookEntry();
    const lastWatch = data.preferences.lastSeerahWatch || data.preferences.seerahLastWatched || null;
    const adhanMeta = typeof selectedNativeAdhanMeta === "function"
      ? selectedNativeAdhanMeta()
      : { adhanAssetPath: "www/assets/beautiful-adhan.ogg", adhanTitle: "أذان الصلاة" };
    const snapshot = {
      dailyHadithReminder: Boolean(data.preferences.dailyHadithReminder),
      dailyHadithTime: data.preferences.dailyHadithTime || "08:00",
      lastHadithNotifiedDate: data.preferences.lastHadithNotifiedDate || "",
      resetHadithToday: Boolean(extraFlags?.resetHadithToday),
      hadiths: HADITHS,
      seerahNudgeEnabled: data.preferences.seerahNudgeEnabled !== false,
      lastContinuityNudgeDate: data.preferences.lastContinuityNudgeDate || "",
      lastContinuityNudgeAt: data.preferences.lastContinuityNudgeAt || 0,
      lastNudgeIndex: Number.isInteger(data.preferences.lastNudgeIndex) ? data.preferences.lastNudgeIndex : -1,
      nudgeQueue: Array.isArray(data.preferences.nudgeQueue) ? data.preferences.nudgeQueue : [],
      lockscreenCountdown: Boolean(data.preferences.lockscreenCountdown),
      adhanEnabled: prayerAccess && data.preferences.adhanEnabled !== false,
      adhanAssetPath: adhanMeta.adhanAssetPath,
      adhanTitle: adhanMeta.adhanTitle,
      prePrayerEnabled: prayerAccess && data.preferences.prePrayerEnabled !== false,
      prePrayerMinutes: Math.max(5, Math.min(30, Number(data.preferences.prePrayerMinutes) || 15)),
      sunriseAlertEnabled: prayerAccess && Boolean(data.preferences.sunriseAlertEnabled),
      lastThirdAlertEnabled: prayerAccess && Boolean(data.preferences.lastThirdAlertEnabled),
      lastWatch: lastWatch ? {
        teacher: lastWatch.teacher || "السيرة النبوية",
        episodeTitle: lastWatch.episodeTitle || "",
        updatedAt: lastWatch.updatedAt || lastWatch.timestamp || 0,
      } : null,
      latestBook: latestBook ? {
        title: latestBook.meta?.title || "كتاب السيرة",
        page: latestBook.prefs.page,
        lastReadAt: latestBook.prefs.lastReadAt,
      } : null,
    };
    if (nativeBridge.isAvailable()) {
      window.clearTimeout(notifSyncTimer);
      const sendNative = () => {
        try {
          nativeBridge.syncNotificationState(JSON.stringify(snapshot));
        } catch { /* Native sync optional */ }
      };
      if (immediate) sendNative();
      else notifSyncTimer = window.setTimeout(sendNative, 150);
    }
    const db = await openNotifStateDb();
    if (!db) return;
    try {
      await new Promise((resolve) => {
        const tx = db.transaction("state", "readwrite");
        tx.objectStore("state").put(snapshot, "config");
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch { /* IndexedDB may be restricted in private browsing */ } finally {
      db.close();
    }
  }

  async function mergeSwNotificationProgress() {
    const db = await openNotifStateDb();
    if (!db) return;
    try {
      const stored = await new Promise((resolve) => {
        const tx = db.transaction("state", "readonly");
        const req = tx.objectStore("state").get("config");
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      });
      if (!stored) return;
      let changed = false;
      if (stored.lastHadithNotifiedDate && stored.lastHadithNotifiedDate > (data.preferences.lastHadithNotifiedDate || "")) {
        data.preferences.lastHadithNotifiedDate = stored.lastHadithNotifiedDate;
        changed = true;
      }
      if (stored.lastContinuityNudgeAt && stored.lastContinuityNudgeAt > (data.preferences.lastContinuityNudgeAt || 0)) {
        data.preferences.lastContinuityNudgeAt = stored.lastContinuityNudgeAt;
        data.preferences.lastContinuityNudgeDate = stored.lastContinuityNudgeDate || data.preferences.lastContinuityNudgeDate;
        data.preferences.lastNudgeIndex = stored.lastNudgeIndex;
        data.preferences.nudgeQueue = stored.nudgeQueue;
        changed = true;
      }
      if (changed) save();
    } catch { /* ignore */ } finally {
      db.close();
    }
  }

  async function registerBackgroundNotificationSync() {
    if (!("serviceWorker" in navigator) || location.protocol === "file:") return;
    try {
      const registration = await navigator.serviceWorker.ready;
      if (registration?.periodicSync?.register) {
        await registration.periodicSync.register("ma3a-rasool-daily-check", { minInterval: 12 * 60 * 60 * 1000 });
      }
    } catch { /* Periodic background sync is only enabled for installed PWAs in Chromium */ }
  }

  async function checkGentleContinuityReminders(force = false) {
    if (!("Notification" in window) || Notification.permission !== "granted") return false;
    if (!force && data.preferences.seerahNudgeEnabled === false) return false;
    const now = Date.now();
    const TWO_DAYS_MS = 48 * 60 * 60 * 1000;
    const todayId = getDateKey();
    const lastWatch = data.preferences.lastSeerahWatch || data.preferences.seerahLastWatched;
    const watchTs = lastWatch?.updatedAt || lastWatch?.timestamp || 0;
    const watchPaused = Boolean(lastWatch?.episodeTitle && watchTs && (now - watchTs >= TWO_DAYS_MS));
    const latestBook = getLatestPausedBookEntry();
    const bookPaused = Boolean(latestBook && (now - latestBook.prefs.lastReadAt >= TWO_DAYS_MS));

    if (!force && !watchPaused && !bookPaused) return false;
    if (!force && data.preferences.lastContinuityNudgeDate === todayId) return false;
    if (!force && data.preferences.lastContinuityNudgeAt && (now - data.preferences.lastContinuityNudgeAt < TWO_DAYS_MS)) return false;

    const pool = await loadGentleNudges();
    const chosenIdx = pickNextGentleNudgeIndex(pool.length);
    const picked = pool[chosenIdx] || pool[0];

    let stopContext = "";
    if (watchPaused || (force && lastWatch?.episodeTitle)) {
      stopContext = ` — موضعك مع ${lastWatch.teacher || "الشيخ"}: «${lastWatch.episodeTitle}»`;
    } else if (bookPaused || (force && latestBook)) {
      const bTitle = latestBook.meta?.title || "كتاب السيرة";
      stopContext = ` — توقفت في «${bTitle}» عند صفحة ${formatNumber(latestBook.prefs.page)}`;
    }

    const title = picked.title;
    const body = `${picked.body}${stopContext}`;

    try {
      const registration = await navigator.serviceWorker?.ready;
      const options = { body, tag: `seerah-gentle-nudge-${chosenIdx}`, icon: "./icon.svg", data: { screen: "library" } };
      if (registration?.showNotification) await registration.showNotification(title, options);
      else new Notification(title, options);
      data.preferences.lastContinuityNudgeDate = todayId;
      data.preferences.lastContinuityNudgeAt = now;
      save();
      return { sent: true, index: chosenIdx, title, body };
    } catch {
      return false;
    }
  }

  function scheduleDailyReminder() {
    window.clearTimeout(reminderTimer);
    const prefs = data.preferences;
    if (!prefs.dailyHadithReminder || !("Notification" in window) || Notification.permission !== "granted") return;
    const [hour, minute] = (prefs.dailyHadithTime || "08:00").split(":").map(Number);
    const scheduledToday = new Date();
    scheduledToday.setHours(hour, minute, 0, 0);
    if (Date.now() >= scheduledToday.getTime() && prefs.lastHadithNotifiedDate !== getDateKey()) {
      deliverDailyHadithNotification(false);
    }
    const next = new Date();
    next.setHours(hour, minute, 0, 0);
    if (next.getTime() <= Date.now()) next.setDate(next.getDate() + 1);
    reminderTimer = window.setTimeout(async () => {
      await deliverDailyHadithNotification(true);
      scheduleDailyReminder();
    }, Math.min(next.getTime() - Date.now(), 2147480000));
  }

  function updateSeerahNudgeUi() {
    const toggle = document.querySelector("#seerah-nudge-toggle");
    const status = document.querySelector("#seerah-nudge-status");
    const permission = getNotifPermissionState();
    const enabled = data.preferences.seerahNudgeEnabled !== false;
    if (toggle) {
      const active = enabled && permission === "granted";
      toggle.setAttribute("aria-pressed", String(active));
      toggle.textContent = active ? "مفعّل" : "تفعيل";
    }
    if (status) {
      if (permission === "denied") {
        status.textContent = "الإشعارات متوقفة من إعدادات الهاتف";
      } else if (enabled && permission === "granted") {
        status.textContent = "بعد يومين من التوقف";
      } else if (enabled) {
        status.textContent = "جاهز عند تفعيل الإشعارات";
      } else {
        status.textContent = "متوقف";
      }
    }
  }

  function enableAllNotificationsFromGrant() {
    const prefs = data.preferences;

    const needsPrayerDefaults = prefs.sunriseAlertEnabled == null || prefs.lastThirdAlertEnabled == null;
    if (needsPrayerDefaults) {
      prefs.sunriseAlertEnabled ??= true;
      prefs.lastThirdAlertEnabled ??= true;
      save();
    }
    if (!prefs.notificationsAutoConfigured) {
      prefs.dailyHadithReminder ??= true;
      prefs.dailyHadithTime ||= "08:00";
      prefs.seerahNudgeEnabled ??= true;
      prefs.lockscreenCountdown ??= true;
      prefs.notificationsAutoConfigured = true;
      save();
    }
    restoreReminderSettings();
    syncLockscreenCountdown();
    syncSwNotificationSnapshot(true);
    registerBackgroundNotificationSync();
    checkGentleContinuityReminders(false);
  }

  function restoreNotificationOnboarding() {
    const card = document.querySelector("#notification-onboarding");
    if (!card) return;
    if (nativeBridge.isAvailable()) {
      card.hidden = true;
      if (getNotifPermissionState() === "granted") {
        enableAllNotificationsFromGrant();
      } else {
        syncSwNotificationSnapshot(true);
      }
      return;
    }
    if (!("Notification" in window) || location.protocol === "file:") {
      card.hidden = true;
      return;
    }
    const perm = getNotifPermissionState();
    if (perm === "granted") {
      card.hidden = true;
      enableAllNotificationsFromGrant();
      return;
    }
    if (perm === "default" && !data.preferences.onboardingNotificationAsked) {
      card.hidden = false;
    } else {
      card.hidden = true;
    }
  }

  function updateReminderExactAlarmUi() {
    const btn = document.querySelector("#reminder-exact-alarm-btn");
    if (!btn) return;
    const show = Boolean(data.preferences.dailyHadithReminder)
      && nativeBridge.isAvailable()
      && !nativeBridge.hasExactAlarmPermission();
    btn.hidden = !show;
  }

  function restoreReminderSettings() {
    const prefs = data.preferences;
    const timeInput = document.querySelector("#reminder-time");
    if (prefs.dailyHadithTime) timeInput.value = prefs.dailyHadithTime;
    const disableButton = document.querySelector("#reminder-disable");
    disableButton.hidden = !prefs.dailyHadithReminder;
    document.querySelector("#reminder-save").textContent = prefs.dailyHadithReminder ? "حفظ" : "تفعيل";
    const status = document.querySelector("#reminder-status");
    const permission = getNotifPermissionState();
    if (prefs.dailyHadithReminder && permission === "granted") {
      if (status) {
        status.hidden = false;
        status.textContent = `الساعة ${timeInput.value} يوميًا`;
      }
      scheduleDailyReminder();
      registerBackgroundNotificationSync();
    } else if (permission === "denied") {
      if (status) {
        status.hidden = false;
        status.textContent = "الإشعارات متوقفة من إعدادات الهاتف";
      }
    } else if (status) {
      status.hidden = true;
      status.textContent = "";
    }
    updateReminderExactAlarmUi();
    updateSeerahNudgeUi();
  }

  let hizbQuartersData = null;
  let activeMushafDrawerTab = "surahs";
  let activeAyahSheetTarget = null;
  let mushafBarsHidden = true;

  function normalizeArabicForSearch(text = "") {
    return String(text || "")
      .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u06DE]/g, "")
      .replace(/ءا/g, "ا")
      .replace(/[أإآٱ]/g, "ا")
      .replace(/ى/g, "ي")
      .replace(/ة/g, "ه")
      .replace(/ؤ/g, "و")
      .replace(/ئ/g, "ي")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  // A legacy single bookmark is migrated once. An empty list is a deliberate deletion.
  function getMushafBookmarks() {
    const prefs=data.preferences;
    if (!Array.isArray(prefs.mushafBookmarks)) {
      const old=prefs.quranBookmark;
      prefs.mushafBookmarks=old?.page ? [{
        id:"bm_"+old.page+"_"+(old.surahId||1)+"_"+(old.ayah||1),
        surahId:old.surahId||1, surahName:old.surahName||"", ayah:old.ayah||1,
        page:Number(old.page), createdAt:Date.now()
      }] : [];
    }
    if(!prefs.mushafBookmarks.length) delete prefs.quranBookmark;
    return prefs.mushafBookmarks;
  }

  function pagePin(b) {
    if(b.kind) return b.kind==="page";
    const first=mushafPagesCache?.[b.page]?.items[0];
    return Boolean(first && Number(b.surahId)===first.surahId && Number(b.ayah)===first.ayahId);
  }
  function sameVerse(b,s,a) {
    return !pagePin(b) && Number(b.surahId)===Number(s) && Number(b.ayah)===Number(a);
  }
  function updateVersePin() {
    const button=document.querySelector("#mushaf-ayah-bookmark");
    const t=activeAyahSheetTarget;
    if(!t || !button) return;
    const saved=getMushafBookmarks().some(b=>sameVerse(b,t.surahId,t.ayahId));
    button.setAttribute("aria-pressed",String(saved));
    button.textContent=saved ? "إزالة الحفظ" : "حفظ الآية";
  }
  function storePins(list) {
    const prefs=data.preferences, prev=prefs.mushafBookmarks, resume=prefs.quranBookmark;
    prefs.mushafBookmarks=list;
    if(list.length) {
      const {surahId,surahName,ayah,page}=list[0];
      prefs.quranBookmark={surahId,surahName,ayah,page};
    } else delete prefs.quranBookmark;
    try { localStorage.setItem(STORAGE_KEY,JSON.stringify(data)); }
    catch {
      prefs.mushafBookmarks=prev;
      prefs.quranBookmark=resume;
      showToast("تعذّر حفظ التغيير على هذا الجهاز.");
      return false;
    }
    updateQuranResumeBanner();
    updateMushafBookmarkBtnState();
    updateVersePin();
    document.querySelectorAll("#mushaf-stage .quran-ayah").forEach(el=>{
      el.classList.toggle("is-bookmarked",list.some(b=>sameVerse(b,el.dataset.surahId,el.dataset.ayahNum)));
      el.classList.remove("is-focused");
    });
    mushafFocusTarget=null;
    return true;
  }
  function togglePagePin() {
    const list=getMushafBookmarks();
    const page=Number(activeMushafPage);
    const exists=list.find(b=>pagePin(b) && Number(b.page)===page);
    const first=mushafPagesCache?.[page]?.items[0];
    if(!first) return;
    const added={id:"page_"+page,kind:"page",page,surahId:first.surahId,
      surahName:first.surahName,ayah:first.ayahId,createdAt:Date.now()};
    if(storePins(exists ? list.filter(b=>b!==exists) : [added,...list])) {
      const btn=document.getElementById("mushaf-bookmark-btn");
      if(!matchMedia("(prefers-reduced-motion: reduce)").matches)
        btn.animate([{transform:"scale(.88)"},{transform:"none"}],{duration:140,easing:"ease-out"});
    }
  }
  function toggleVersePin() {
    const t=activeAyahSheetTarget;
    const list=getMushafBookmarks();
    const match=b=>sameVerse(b,t.surahId,t.ayahId);
    const added={id:"verse_"+t.surahId+"_"+t.ayahId,kind:"verse",page:t.page,surahId:t.surahId,
      surahName:t.surahName,ayah:t.ayahId,createdAt:Date.now()};
    storePins(list.some(match) ? list.filter(b=>!match(b)) : [added,...list]);
  }

  function getMushafNotes() {
    data.preferences.mushafNotes ||= {};
    return data.preferences.mushafNotes;
  }

  function hizbForPage(pageNum) {
    if (!Array.isArray(hizbQuartersData) || !hizbQuartersData.length) {
      return Math.min(60, Math.max(1, Math.ceil((pageNum / 604) * 60)));
    }
    let found = hizbQuartersData[0].hizb;
    for (let i = 0; i < hizbQuartersData.length; i++) {
      if (hizbQuartersData[i].p <= pageNum) found = hizbQuartersData[i].hizb;
      else break;
    }
    return found;
  }

  let qcfPagesData = null;
  const qcfLoadedFonts = new Map();
  const qcfReadyFonts = new Set();
  const mushafFitCache = new Map();
  let mushafSaveTimer = null;
  const QCF_BASMALA_GLYPHS = "\uFB51\uFB52\uFB53\uFB54";

  function scheduleMushafPageSave() {
    window.clearTimeout(mushafSaveTimer);
    mushafSaveTimer = window.setTimeout(() => {
      mushafSaveTimer = null;
      save();
    }, 650);
  }

  function flushMushafPageSave() {
    if (!mushafSaveTimer) return;
    window.clearTimeout(mushafSaveTimer);
    mushafSaveTimer = null;
    save();
  }

  function ensureQcfPageFont(page) {
    const p = Math.max(1, Math.min(604, Number(page) || 1));
    if (qcfLoadedFonts.has(p)) return qcfLoadedFonts.get(p);
    const family = `QCF_P${p}`;
    const prom = (async () => {
      try {
        if (typeof FontFace !== "function") return null;
        const face = new FontFace(family, `url("./assets/quran/qcf-v1/p${p}.woff2") format("woff2")`);
        const loaded = await face.load();
        document.fonts.add(loaded);
        qcfReadyFonts.add(p);
        return family;
      } catch {
        return null;
      }
    })();
    qcfLoadedFonts.set(p, prom);
    return prom;
  }

  function preloadAdjacentQcfFonts(page) {
    ensureQcfPageFont(1);
    const immediate = [page + 1, page - 1];
    immediate.forEach((p) => { if (p >= 1 && p <= 604) ensureQcfPageFont(p); });
    const later = [page + 2, page - 2, page + 3];
    window.setTimeout(() => {
      later.forEach((p) => { if (p >= 1 && p <= 604) ensureQcfPageFont(p); });
    }, 45);
  }

  async function loadQuranData() {
    if (quranData) return quranData;
    if (quranLoadingPromise) return quranLoadingPromise;
    quranLoadingPromise = Promise.all([
      fetch("./assets/quran/quran.json").then((res) => {
        if (!res.ok) throw new Error("Quran fetch failed");
        return res.json();
      }),
      fetch("./assets/quran/hizb-quarters.json").then((r) => (r.ok ? r.json() : [])).catch(() => []),
      fetch("./assets/quran/qcf-v1-pages.json").then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ])
      .then(([json, quarters, qcf]) => {
        quranData = json;
        if (Array.isArray(quarters) && quarters.length) hizbQuartersData = quarters;
        if (qcf && typeof qcf === "object") qcfPagesData = qcf;
        buildMushafPages(quranData);
        updateQuranResumeBanner();
        return quranData;
      })
      .catch((error) => {
        quranLoadingPromise = null;
        throw error;
      });
    return quranLoadingPromise;
  }

  function buildMushafPages(listData = quranData) {
    if (mushafPagesCache) return mushafPagesCache;
    const pages = Array.from({ length: 605 }, (_, p) => ({ page: p, juz: 1, hizb: 1, surahs: [], items: [] }));
    (listData || []).forEach((surah) => {
      (surah.verses || []).forEach((v) => {
        const p = Math.max(1, Math.min(604, Number(v.page) || surah.start_page || 1));
        const slot = pages[p];
        if (!slot.items.length && v.juz) slot.juz = Number(v.juz) || 1;
        else if (v.juz && Number(v.juz) > slot.juz) slot.juz = Number(v.juz);
        if (!slot.surahs.includes(surah.name)) slot.surahs.push(surah.name);
        slot.items.push({
          surahId: surah.id,
          surahName: surah.name,
          surahType: surah.type,
          ayahId: v.id,
          isFirstAyah: v.id === 1,
          text: v.text,
        });
      });
    });
    for (let p = 1; p <= 604; p++) {
      pages[p].hizb = hizbForPage(p);
    }
    mushafPagesCache = pages;
    return pages;
  }

  function updateQuranResumeBanner() {
    const card = document.querySelector("#quran-resume-card");
    if (!card) return;
    const bm = data.preferences.quranBookmark;
    if (!bm?.surahId) { card.hidden = true; return; }
    const surahName = quranData?.[bm.surahId - 1]?.name || bm.surahName || `سورة ${formatNumber(bm.surahId)}`;
    const pageInfo = bm.page ? ` · صفحة ${formatNumber(bm.page)}` : "";
    const titleEl = document.querySelector("#quran-resume-title");
    const detailEl = document.querySelector("#quran-resume-detail");
    if (titleEl) titleEl.textContent = `سورة ${surahName}`;
    if (detailEl) detailEl.textContent = `الآية ${formatNumber(bm.ayah || 1)}${pageInfo}`;
    card.hidden = false;
  }

  function renderQuranSurahList() {
    // Legacy index replaced by Tadabber slide-out drawer.
  }

  function setMushafTheme(theme = data.preferences.mushafTheme || "dark") {
    const clean = ["dark", "ivory", "light"].includes(theme) ? theme : "dark";
    data.preferences.mushafTheme = clean;
    const card = document.querySelector("#quran-reader-card");
    if (card) card.dataset.mushafTheme = clean;
    document.querySelectorAll("[data-mushaf-theme-opt]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.mushafThemeOpt === clean);
    });
    syncMushafChromeState();
  }

  function setMushafBarsVisible(visible) {
    mushafBarsHidden = !visible;
    const card = document.querySelector("#quran-reader-card");
    if (card) card.classList.toggle("bars-hidden", mushafBarsHidden);
  }

  function setQuranFontSize(size = data.preferences.quranFontSize || 22) {
    const prevSize = Number(quranFontSize || data.preferences.quranFontSize) || 22;
    quranFontSize = Math.max(16, Math.min(34, Number(size) || 22));
    data.preferences.quranFontSize = quranFontSize;
    const stage = document.querySelector("#mushaf-stage");
    if (stage) {
      stage.style.setProperty("--quran-font-size", `${quranFontSize}px`);
    }
    const valEl = document.querySelector("#mushaf-font-val");
    if (valEl) valEl.textContent = formatNumber(quranFontSize);
    const activePageEl = document.querySelector("#mushaf-stage .mushaf-page");
    if (!activePageEl) return;
    const wasReflow = prevSize > 22;
    const isReflow = quranFontSize > 22;
    if (wasReflow !== isReflow && quranData) {
      renderMushafStage(0);
    } else {
      fitMushafPageToViewport(activePageEl);
    }
  }

  function setMushafSpreadMode() {
    mushafSpreadMode = false;
    const stage = document.querySelector("#mushaf-stage");
    if (stage) {
      stage.classList.remove("is-spread");
      stage.classList.add("is-single");
    }
  }

  function syncMushafChromeState() {
    const quranActive = document.querySelector("#screen-quran")?.classList.contains("active");
    const readerVisible = Boolean(quranActive && !document.querySelector("#quran-reader-card")?.hidden);
    document.body.classList.toggle("is-mushaf-reading", readerVisible);
    const mTheme = data.preferences.mushafTheme || "dark";
    const dark = document.documentElement.dataset.theme === "dark";
    const meta = document.querySelector("#theme-color-meta");
    if (meta) {
      if (readerVisible) {
        meta.content = mTheme === "dark" ? "#1d2429" : (mTheme === "ivory" ? "#faf4e6" : "#ffffff");
      } else {
        meta.content = dark ? "#161513" : "#f7f4ee";
      }
    }
  }

  function updateMushafBookmarkBtnState() {
    const btn = document.querySelector("#mushaf-bookmark-btn");
    if (!btn) return;
    const bms = getMushafBookmarks();
    const hasBm = bms.some((b) => pagePin(b) && Number(b.page) === Number(activeMushafPage));
    btn.setAttribute("aria-label",hasBm ? "إزالة فاصل الصفحة" : "حفظ فاصل الصفحة");
    btn.setAttribute("aria-pressed", String(hasBm));
  }

  // Paired eight-point rosettes and a ruled cartouche, independent of verse glyphs.
  const illuminatedEnd = `<g transform="translate(25 24)" fill="none" stroke-width=".9">
    <path opacity=".64" d="M-20-16h7l9 9M20-16h-7l-9 9M-20 16h7l9-9M20 16h-7l-9-9M-20 0h7M13 0h8"/>
    <path d="M0-15l4.4 4.4h6.2v6.2L15 0l-4.4 4.4v6.2H4.4L0 15l-4.4-4.4h-6.2V4.4L-15 0l4.4-4.4v-6.2h6.2Z"/>
    <path fill="currentColor" fill-opacity=".18" d="M0-11Q1-6 3-6L8-8L6-3Q6-1 11 0Q6 1 6 3L8 8L3 6Q1 6 0 11Q-1 6-3 6L-8 8L-6 3Q-6 1-11 0Q-6-1-6-3L-8-8L-3-6Q-1-6 0-11Z"/>
    <path fill="currentColor" d="M0-4l4 4-4 4-4-4ZM24-3l3 3-3 3-3-3ZM72-3l3 3-3 3-3-3Z"/>
    <path d="M24-5v-3l8-8h31l7 7M24 5v3l8 8h31l7-7"/>
    <path fill="currentColor" stroke="none" d="M85 0Q94-1 101-10Q101-3 96 0Q101 3 101 10Q94 1 85 0ZM104-2l4 2-4 2-3-2Z"/>
  </g>`;
  const chapterFrame=`<svg class="nameplate" viewBox="0 0 400 48" preserveAspectRatio="none" aria-hidden="true" fill="none" stroke="currentColor" stroke-linejoin="round">
    <path class="inlay" d="M1 2H399V46H1Z"/>
    <path stroke-width=".8" d="M1 2H399V46H1ZM5 5H395V43H5Z"/>
    <path class="cartouche" stroke-width="1.2" d="M95 24Q104 19 106 11Q116 11 120 4H280Q284 11 294 11Q296 19 305 24Q296 29 294 37Q284 37 280 44H120Q116 37 106 37Q104 29 95 24Z"/>
    <path opacity=".72" stroke-width=".75" d="M101 24Q107 20 109 14Q117 14 122 7H278Q283 14 291 14Q293 20 299 24Q293 28 291 34Q283 34 278 41H122Q117 34 109 34Q107 28 101 24Z"/>
    ${illuminatedEnd}<g transform="translate(400 0) scale(-1 1)">${illuminatedEnd}</g>
  </svg>`;
  function buildMushafSurahBannerHtml(id,calligraphic) {
    const s=quranData[id-1];
    const title=calligraphic ? '<span class="qcf-surah-title" translate="no" aria-hidden="true">'+String(id).padStart(3,"0")+'surah</span>' : '<span class="mushaf-surah-title">سورة '+s.name+'</span>';
    return chapterFrame+
      '<span class="seal order"><span>ترتيبها</span><b>'+formatNumber(id)+'</b></span>'+
      '<span class="surah-name" role="img" aria-label="سورة '+s.name+'">'+title+'</span>'+
      '<span class="seal verses"><span>آياتها</span><b>'+formatNumber(s.verses.length)+'</b></span>';
  }
  function typesetBasmala(el) {
    el.setAttribute("aria-label","بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ");
    el.innerHTML='<span class="print-basmala" aria-hidden="true" translate="no">بِسْــــــــمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيــــــــمِ</span>';
  }

  function formatQcfSpacedHtml(glyphs, breakable = false) {
    const chars = Array.from(String(glyphs || "")).filter((ch) => ch.trim() !== "");
    if (chars.length <= 1) return chars.join("");
    const sep = breakable
      ? `<span class="qcf-zsp"> </span>`
      : `<i class="qcf-sp" aria-hidden="true"></i>`;
    return chars.join(sep);
  }

  function buildSingleMushafPageEl(slot, sideClass = "", sideLabel = "") {
    const pageEl = document.createElement("div");
    pageEl.className = `mushaf-page ${sideClass}`.trim();
    pageEl.dataset.mushafPage = String(slot.page);

    const header = document.createElement("div");
    header.className = "mushaf-page-header";
    header.tabIndex=0;
    header.setAttribute("role","button");
    header.setAttribute("aria-label","عرض أدوات المصحف");
    header.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();setMushafBarsVisible(true);}};
    const primarySurah = slot.surahs.length ? slot.surahs[slot.surahs.length - 1] : "الفاتحة";
    const surahTitle = `سورة ${primarySurah}`;
    const qMatch = Array.isArray(hizbQuartersData) ? hizbQuartersData.find((q) => Number(q.p) === Number(slot.page)) : null;
    const hizbNum = slot.hizb || hizbForPage(slot.page);
    const qPrefixMap = { 2: "ربع الحزب", 3: "نصف الحزب", 4: "ثلاثة أرباع الحزب" };
    const hizbLabel = (qMatch && qPrefixMap[qMatch.q])
      ? `${qPrefixMap[qMatch.q]} ${formatNumber(qMatch.hizb)}`
      : `الحزب ${formatNumber(hizbNum)}`;
    const juzHizb = `الجزء ${formatNumber(slot.juz)}، ${hizbLabel}`;
    header.innerHTML = `<span>${surahTitle}</span><span>${juzHizb}</span>`;

    const body = document.createElement("div");
    body.className = "mushaf-page-body";
    const bms = getMushafBookmarks();
    const notes = getMushafNotes();

    const qcfRows = qcfPagesData && Array.isArray(qcfPagesData[String(slot.page)])
      ? qcfPagesData[String(slot.page)]
      : null;

    if (qcfRows && qcfRows.length) {
      const isReflowZoom = (Number(data.preferences.quranFontSize) || 22) > 22;
      body.classList.add("is-qcf-mode");
      if (isReflowZoom) body.classList.add("is-reflow-zoom");
      if (qcfRows.length <= 10) body.classList.add("is-short-page");
      body.style.setProperty("--qcf-font", `"QCF_P${slot.page}"`);

      let reflowBlock = null;
      const flushReflowBlock = () => {
        if (reflowBlock && reflowBlock.childNodes.length) {
          body.append(reflowBlock);
        }
        reflowBlock = null;
      };
      const appendBreakSpace = (parent) => {
        const sp = document.createElement("span");
        sp.className = "qcf-zsp";
        sp.textContent = " ";
        parent.append(sp);
      };

      const buildSegSpan = (seg, breakable) => {
        const [sId, aId, glyphs, isEnd] = seg;
        const span = document.createElement("span");
        span.className = isEnd ? "quran-ayah qcf-ayah-end" : "quran-ayah qcf-seg";
        const noteKey = `${sId}:${aId}`;
        const isFocused = mushafFocusTarget && mushafFocusTarget.surahId === sId && mushafFocusTarget.ayahId === aId;
        const isSaved = bms.some((b) => sameVerse(b,sId,aId));
        if (isFocused) span.classList.add("is-focused");
        if (isSaved) span.classList.add("is-bookmarked");
        if (notes[noteKey]?.text) span.classList.add("has-note");
        span.dataset.ayahNum = String(aId);
        span.dataset.surahId = String(sId);
        span.dataset.mushafPage = String(slot.page);
        if (isEnd) {
          span.dataset.ayahBadge = "1";
          span.textContent = String(glyphs || "").trim();
        } else {
          span.innerHTML = formatQcfSpacedHtml(glyphs, breakable);
        }
        return span;
      };

      qcfRows.forEach((row) => {
        const [, kind, payload] = row;
        if (kind === "S") {
          flushReflowBlock();
          const sId = Number(payload) || 1;
          const banner = document.createElement("div");
          banner.className = "mushaf-qcf-line is-surah mushaf-surah-banner";
          banner.innerHTML = buildMushafSurahBannerHtml(sId,true);
          body.append(banner);
        } else if (kind === "B") {
          flushReflowBlock();
          const basmala = document.createElement("div");
          basmala.className = "mushaf-qcf-line is-basmala";
          if (Number(payload)===1 || Number(payload)===9) return;
          typesetBasmala(basmala);
          body.append(basmala);
        } else if (kind === "T" && Array.isArray(payload)) {
          if (isReflowZoom) {
            if (!reflowBlock) {
              reflowBlock = document.createElement("div");
              reflowBlock.className = "mushaf-qcf-flow";
            } else {
              appendBreakSpace(reflowBlock);
            }
            payload.forEach((seg, segIdx) => {
              const isEnd = Boolean(seg[3]);
              if (segIdx > 0 && !isEnd) {
                appendBreakSpace(reflowBlock);
              }
              reflowBlock.append(buildSegSpan(seg, true));
            });
          } else {
            const lineEl = document.createElement("div");
            lineEl.className = "mushaf-qcf-line is-text";
            const runEl = document.createElement("span");
            runEl.className = "qcf-line-run";
            payload.forEach((seg, segIdx) => {
              const isEnd = Boolean(seg[3]);
              if (segIdx > 0 && !isEnd && !payload[segIdx - 1][3]) {
                const sep = document.createElement("i");
                sep.className = "qcf-sp";
                sep.setAttribute("aria-hidden", "true");
                runEl.append(sep);
              }
              runEl.append(buildSegSpan(seg, false));
            });
            lineEl.append(runEl);
            body.append(lineEl);
          }
        }
      });
      flushReflowBlock();
    } else {
      // Graceful Unicode Uthmani fallback
      let textFlow = null;
      const flushFlow = () => {
        if (textFlow && textFlow.childNodes.length) body.append(textFlow);
        textFlow = document.createElement("div");
        textFlow.className = "mushaf-page-text";
      };
      flushFlow();

      slot.items.forEach((item) => {
        if (item.isFirstAyah) {
          if (textFlow && textFlow.childNodes.length) flushFlow();
          const banner = document.createElement("div");
          banner.className = "mushaf-surah-banner";
          banner.innerHTML = buildMushafSurahBannerHtml(item.surahId,false);
          body.append(banner);
          if (item.surahId !== 1 && item.surahId !== 9) {
            const basmala = document.createElement("div");
            basmala.className = "mushaf-bismillah";
            typesetBasmala(basmala);
            body.append(basmala);
          }
          textFlow = document.createElement("div");
          textFlow.className = "mushaf-page-text";
        }
        const span = document.createElement("span");
        span.className = "quran-ayah";
        const noteKey = `${item.surahId}:${item.ayahId}`;
        const isFocused = mushafFocusTarget && mushafFocusTarget.surahId === item.surahId && mushafFocusTarget.ayahId === item.ayahId;
        const isSaved = bms.some((b) => sameVerse(b,item.surahId,item.ayahId));
        if (isFocused) span.classList.add("is-focused");
        if (isSaved) span.classList.add("is-bookmarked");
        if (notes[noteKey]?.text) span.classList.add("has-note");
        span.dataset.ayahNum = String(item.ayahId);
        span.dataset.surahId = String(item.surahId);
        span.dataset.mushafPage = String(slot.page);
        span.innerHTML = `${item.text}\u00A0<span class="quran-ayah-badge" data-ayah-badge="1">${formatNumber(item.ayahId)}</span> `;
        textFlow.append(span);
      });
      if (textFlow && textFlow.childNodes.length) body.append(textFlow);
    }

    const footer = document.createElement("div");
    footer.className = "mushaf-page-footer";
    footer.dataset.side = slot.page % 2 ? "right" : "left";
    footer.innerHTML = `<span class="mushaf-page-cartouche" title="${sideLabel || `صفحة ${formatNumber(slot.page)}`}">${formatNumber(slot.page)}</span>`;

    pageEl.append(header, body, footer);
    return pageEl;
  }


  let mushafFontsRefitDone = false;
  let mushafResizeFitTimer = null;

  function fitMushafPageToViewport(pageEl) {
    if (!pageEl || !pageEl.isConnected) return;
    const bodyEl = pageEl.querySelector(".mushaf-page-body");
    if (!bodyEl) return;
    const userSize = Number(data.preferences.quranFontSize) || 22;

    if (pageEl.clientHeight < 120 || bodyEl.clientHeight < 120 || bodyEl.clientWidth < 120) {
      window.requestAnimationFrame(() => fitMushafPageToViewport(pageEl));
      return;
    }

    // Ultra-fast 15-line QCF V1 Madinah Mushaf auto-fit:
    // O(1) cached size (0 reflows!) on repeat visits, and 1-2 linear-ratio passes on first visit instead of 10-20!
    if (bodyEl.classList.contains("is-qcf-mode")) {
      const availW = Math.max(200, bodyEl.clientWidth - 4);
      const availH = Math.max(240, bodyEl.clientHeight - 4);
      const pageNum = Number(pageEl.dataset.mushafPage) || 0;
      const cacheKey = `${pageNum}|${availW}|${availH}`;
      const applyQcfSize = (sz) => {
        bodyEl.style.setProperty("--mushaf-qcf-size", `${sz.toFixed(2)}px`);
      };

      // Large-Print Justified Reflow Mode (userSize > 22): wraps cleanly edge-to-edge with ZERO horizontal clipping!
      if (bodyEl.classList.contains("is-reflow-zoom")) {
        const cachedBase = pageNum ? mushafFitCache.get(cacheKey) : undefined;
        const base = Math.min(31, cachedBase || Math.max(21, Math.min(26, availW / 15.6)));
        const zoomed = Math.min(44, base * (1 + (userSize - 22) * 0.055));
        applyQcfSize(zoomed);
        bodyEl.classList.remove("is-reflow-centered");
        if (bodyEl.scrollHeight <= bodyEl.clientHeight + 4) {
          bodyEl.classList.add("is-reflow-centered");
        }
        return;
      }

      bodyEl.classList.remove("is-zoom-scroll", "is-reflow-centered");
      let fitted = (pageNum && qcfReadyFonts.has(pageNum)) ? mushafFitCache.get(cacheKey) : undefined;

      if (fitted === undefined) {
        const textLines = [...bodyEl.querySelectorAll(".mushaf-qcf-line.is-text")];
        const runs = textLines.map((l) => l.querySelector(".qcf-line-run") || l);
        const allLines = [...bodyEl.querySelectorAll(".mushaf-qcf-line")];

        const measureAt = (sz) => {
          applyQcfSize(sz);
          let maxW = 0;
          for (let i = 0; i < runs.length; i += 1) {
            const w = runs[i].getBoundingClientRect().width;
            if (w > maxW) maxW = w;
          }
          let totH = 0;
          for (let i = 0; i < allLines.length; i += 1) {
            totH += allLines[i].offsetHeight;
          }
          return { maxW, totH };
        };

        // Pass 1: single linear reference measurement at 24px -> computes near-exact font size immediately!
        const refSz = 24;
        const m1 = measureAt(refSz);
        const wRatio = m1.maxW > 0 ? (availW / m1.maxW) : 1.5;
        const hRatio = m1.totH > 0 ? (availH / m1.totH) : 1.5;
        let est = Math.max(12, Math.min(35.62, refSz * Math.min(wRatio, hRatio) * 0.99));

        // Pass 2: verify exact fit (handles non-linear clamped surah banner heights cleanly)
        const m2 = measureAt(est);
        if (m2.maxW > availW || m2.totH > availH) {
          const fixRatio = Math.min(
            m2.maxW > availW ? (availW / m2.maxW) : 1,
            m2.totH > availH ? (availH / m2.totH) : 1
          );
          est = Math.max(12, est * fixRatio * 0.99);
        }
        fitted = est;
        if (pageNum && qcfReadyFonts.has(pageNum)) {
          mushafFitCache.set(cacheKey, fitted);
        }
      }

      if (userSize < 22) {
        const shrinkFactor = 0.78 + 0.22 * ((userSize - 16) / 6);
        applyQcfSize(Math.max(12, fitted * shrinkFactor));
      } else {
        applyQcfSize(fitted);
      }
      return;
    }

    // Fallback Unicode Uthmani auto-fit
    if (userSize > 22) {
      bodyEl.classList.add("is-zoom-scroll");
      bodyEl.style.fontSize = `${userSize}px`;
      bodyEl.style.lineHeight = "2.05";
      bodyEl.style.setProperty("--mushaf-fit-size", `${userSize}px`);
      bodyEl.style.setProperty("--mushaf-fit-lh", "2.05");
      bodyEl.style.justifyContent = "";
      bodyEl.scrollTop = 0;
      return;
    }

    bodyEl.classList.remove("is-zoom-scroll");
    const bodyCliH = bodyEl.clientHeight;
    const availBodyH = Math.max(240, bodyCliH - 4);
    bodyEl.style.justifyContent = "flex-start";

    const applySize = (sz, lh) => {
      const szPx = `${sz.toFixed(2)}px`;
      const lhStr = lh.toFixed(2);
      bodyEl.style.fontSize = szPx;
      bodyEl.style.lineHeight = lhStr;
      bodyEl.style.setProperty("--mushaf-fit-size", szPx);
      bodyEl.style.setProperty("--mushaf-fit-lh", lhStr);
    };

    const measureContentH = () => {
      let total = 0;
      for (const ch of bodyEl.children) {
        const cs = getComputedStyle(ch);
        total += ch.offsetHeight + parseFloat(cs.marginTop || 0) + parseFloat(cs.marginBottom || 0);
      }
      return total;
    };

    const fitsViewport = () => measureContentH() <= availBodyH && bodyEl.scrollHeight <= bodyCliH + 1;

    let lo = 14.5;
    let hi = 25.5;
    let best = lo;
    const baseLh = 1.84;
    for (let i = 0; i < 9; i += 1) {
      const mid = (lo + hi) / 2;
      applySize(mid, baseLh);
      if (fitsViewport()) {
        best = mid;
        lo = mid;
      } else {
        hi = mid;
      }
    }
    applySize(best, baseLh);
    bodyEl.style.justifyContent = "";
  }

  window.addEventListener("resize", () => {
    if (!document.body.classList.contains("is-mushaf-reading")) return;
    window.clearTimeout(mushafResizeFitTimer);
    mushafResizeFitTimer = window.setTimeout(() => {
      const curPage = document.querySelector("#mushaf-stage .mushaf-page");
      if (curPage) fitMushafPageToViewport(curPage);
    }, 80);
  });

  let mushafThemeSynced = false;

  function renderMushafStage(direction = 0) {
    const pages = buildMushafPages(quranData);
    const stage = document.querySelector("#mushaf-stage");
    if (!stage || !pages) return;

    if (!mushafThemeSynced) {
      setMushafSpreadMode();
      setMushafTheme();
      setQuranFontSize();
      mushafThemeSynced = true;
    }
    const renderedPage = activeMushafPage;
    const pageEl = mountMushafSheet(stage, pages[renderedPage], direction);
    if (!qcfReadyFonts.has(renderedPage)) {
      ensureQcfPageFont(renderedPage).then(() => {
        if (renderedPage === activeMushafPage && pageEl.isConnected) {
          fitMushafPageToViewport(pageEl);
        }
      });
    }
    preloadAdjacentQcfFonts(renderedPage);

    const slot = pages[renderedPage];
    data.preferences.lastMushafPage = renderedPage;
    scheduleMushafPageSave();

    const pageInput = document.querySelector("#mushaf-page-input");
    const pageSlider = document.querySelector("#mushaf-page-slider");
    if (pageInput) pageInput.value = String(renderedPage);
    pageSlider.value = String(renderedPage);
    previewQaPage(renderedPage);

    const prevBtn = document.querySelector("#mushaf-prev");
    const nextBtn = document.querySelector("#mushaf-next");
    if (prevBtn) prevBtn.disabled = renderedPage <= 1;
    if (nextBtn) nextBtn.disabled = renderedPage >= 604;

    updateMushafBookmarkBtnState();
  }

  let pageRequest=0;
  async function openMushafPage(pageNumber = 1, options = {}) {
    const request=++pageRequest;
    if (!document.querySelector("#screen-quran")?.classList.contains("active")) {
      setScreen("quran",false);
    }
    const page = Math.max(1, Math.min(604, Number(pageNumber) || 1));
    // Synchronous zero-await fast path when data + font are already warm (instant <3ms page flips!)
    if (!quranData) {
      await loadQuranData();
    }
    if (!qcfReadyFonts.has(page) || !qcfReadyFonts.has(1)) {
      await Promise.all([
        ensureQcfPageFont(page),
        ensureQcfPageFont(1),
      ]);
    }
    if(request!==pageRequest || !document.querySelector("#screen-quran.active")) return;
    const prevPage = activeMushafPage;
    activeMushafPage = page;
    mushafFocusTarget = options.focusSurah && options.focusAyah
      ? { surahId: Number(options.focusSurah), ayahId: Number(options.focusAyah) }
      : null;

    const readerCard = document.querySelector("#quran-reader-card");
    if (readerCard && readerCard.hidden) readerCard.hidden = false;
    setMushafBarsVisible(Boolean(options.showBars));
    syncMushafChromeState();
    const dir = options.direction !== undefined ? options.direction : (page > prevPage ? 1 : (page < prevPage ? -1 : 0));
    renderMushafStage(dir);

    if (mushafFocusTarget) {
      const targetEl = document.querySelector(`#mushaf-stage .quran-ayah[data-surah-id="${mushafFocusTarget.surahId}"][data-ayah-num="${mushafFocusTarget.ayahId}"]`);
      targetEl?.scrollIntoView({ behavior: "smooth", block: "center" });
    } else if (!options.keepScroll) {
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  }

  function stepMushafSpread(delta) {
    const step = Math.sign(delta);
    const next = Math.max(1, Math.min(604, activeMushafPage + step));
    if (next === activeMushafPage) return;
    openMushafPage(next, { direction: step, keepScroll: true, showBars: !mushafBarsHidden });
  }

  async function openQuranSurah(surahId, focusAyah = null) {
    const listData = await loadQuranData();
    const id = Math.max(1, Math.min(114, Number(surahId) || 1));
    const surah = listData[id - 1];
    if (!surah) return;
    const ayahObj = focusAyah ? surah.verses.find((v) => v.id === Number(focusAyah)) : surah.verses[0];
    const targetPage = ayahObj?.page || surah.start_page || 1;
    await openMushafPage(targetPage, { focusSurah: id, focusAyah: focusAyah ? Number(focusAyah) : null, direction: 0, showBars: false });
  }

  function showQuranIndex() {
    setScreen("home");
  }

  function openMushafDrawer(tab = activeMushafDrawerTab) {
    activeMushafDrawerTab = tab;
    const bd = document.querySelector("#mushaf-drawer-backdrop");
    if (!bd) return;
    bd.hidden = false;
    document.querySelectorAll(".mushaf-dtab").forEach((b) => {
      const active = b.dataset.mushafTab === activeMushafDrawerTab;
      b.classList.toggle("active", active);
      b.setAttribute("aria-selected", String(active));
    });
    const searchInput = document.querySelector("#mushaf-drawer-search");
    if (searchInput) searchInput.value = "";
    renderMushafDrawerList("");
  }

  function closeMushafDrawer() {
    const bd = document.querySelector("#mushaf-drawer-backdrop");
    if (bd) bd.hidden = true;
  }

  function renderMushafDrawerList(rawQuery = "") {
    const container = document.querySelector("#mushaf-drawer-list");
    if (!container) return;
    container.replaceChildren();
    const qNorm = normalizeArabicForSearch(rawQuery);
    const qRaw = rawQuery.trim();

    if (activeMushafDrawerTab === "surahs") {
      if (!quranData) {
        container.innerHTML = '<p class="empty-state">جارٍ تحميل السور…</p>';
        return;
      }
      const byJuz = new Map();
      quranData.forEach((s) => {
        const sNorm = normalizeArabicForSearch(s.name);
        if (qNorm && !sNorm.includes(qNorm) && String(s.id) !== qRaw && formatNumber(s.id) !== qRaw && String(s.start_page) !== qRaw) return;
        const j = s.verses?.[0]?.juz || 1;
        if (!byJuz.has(j)) byJuz.set(j, []);
        byJuz.get(j).push(s);
      });
      if (!byJuz.size) {
        container.innerHTML = '<p class="empty-state">لا توجد سورة تطابق بحثك.</p>';
        return;
      }
      [...byJuz.entries()].sort((a, b) => a[0] - b[0]).forEach(([juzNum, surahs]) => {
        const lbl = document.createElement("div");
        lbl.className = "mushaf-juz-group-label";
        lbl.textContent = `الجزء ${formatNumber(juzNum)}`;
        const card = document.createElement("div");
        card.className = "mushaf-juz-card";
        surahs.forEach((s) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "mushaf-drawer-row";
          btn.dataset.drawerJumpPage = String(s.start_page || 1);
          btn.dataset.drawerJumpSurah = String(s.id);
          const typeLabel = s.type === "meccan" ? "مكية" : "مدنية";
          btn.innerHTML = `<strong>سورة ${s.name}</strong><small>رقم السورة ${formatNumber(s.id)} | رقم الصفحة ${formatNumber(s.start_page || 1)} | ${typeLabel} | ${formatNumber(s.total_verses)} آية</small>`;
          card.append(btn);
        });
        container.append(lbl, card);
      });
      return;
    }

    if (activeMushafDrawerTab === "quarters") {
      const list = Array.isArray(hizbQuartersData) ? hizbQuartersData : [];
      if (!list.length) {
        container.innerHTML = '<p class="empty-state">جارٍ تحميل الأرباع…</p>';
        return;
      }
      const qNames = { 1: "بداية الحزب", 2: "ربع الحزب", 3: "نصف الحزب", 4: "ثلاثة أرباع الحزب" };
      const byJuz = new Map();
      list.forEach((item) => {
        const sName = quranData?.[item.s - 1]?.name || "";
        const hay = normalizeArabicForSearch(`${sName} ${item.t} حزب ${item.hizb} جزء ${item.juz}`);
        if (qNorm && !hay.includes(qNorm) && String(item.p) !== qRaw && String(item.hizb) !== qRaw) return;
        if (!byJuz.has(item.juz)) byJuz.set(item.juz, []);
        byJuz.get(item.juz).push({ ...item, sName });
      });
      if (!byJuz.size) {
        container.innerHTML = '<p class="empty-state">لا توجد أرباع تطابق بحثك.</p>';
        return;
      }
      [...byJuz.entries()].sort((a, b) => a[0] - b[0]).forEach(([juzNum, rows]) => {
        const lbl = document.createElement("div");
        lbl.className = "mushaf-juz-group-label";
        lbl.textContent = `الجزء ${formatNumber(juzNum)}`;
        const card = document.createElement("div");
        card.className = "mushaf-juz-card";
        rows.forEach((r) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "mushaf-drawer-row";
          btn.dataset.drawerJumpPage = String(r.p);
          btn.dataset.drawerJumpSurah = String(r.s);
          btn.dataset.drawerJumpAyah = String(r.a);
          btn.innerHTML = `<strong>${r.t}…</strong><small>${qNames[r.q] || "ربع"} ${formatNumber(r.hizb)} | سورة ${r.sName} (${formatNumber(r.a)}) | صفحة ${formatNumber(r.p)}</small>`;
          card.append(btn);
        });
        container.append(lbl, card);
      });
      return;
    }

    if (activeMushafDrawerTab === "bookmarks") {
      const bms = getMushafBookmarks().filter((b) => !qNorm || normalizeArabicForSearch(`${b.surahName} ${b.page}`).includes(qNorm));
      if (!bms.length) {
        container.innerHTML = '<p class="empty-state">لا توجد فواصل محفوظة بعد. اضغط على أيقونة الفاصل بالأعلى أو اضغط على أي آية لحفظ فاصل.</p>';
        return;
      }
      const card = document.createElement("div");
      card.className = "mushaf-juz-card";
      bms.forEach((b) => {
        const row = document.createElement("div");
        row.className = "mushaf-drawer-row";
        row.dataset.drawerJumpPage = String(b.page);
        row.dataset.drawerJumpSurah = String(b.surahId || "");
        row.dataset.drawerJumpAyah = String(b.ayah || "");
        const top = document.createElement("div");
        top.className = "mushaf-drawer-row-top";
        const st = document.createElement("strong");
        st.textContent = b.surahName ? `سورة ${b.surahName}` : `صفحة ${formatNumber(b.page)}`;
        const del = document.createElement("button");
        del.type = "button";
        del.className = "mushaf-row-del";
        del.dataset.delMushafBm = b.id;
        del.textContent = "حذف";
        top.append(st, del);
        const sm = document.createElement("small");
        sm.textContent = `صفحة ${formatNumber(b.page)}${pagePin(b) ? " · فاصل الصفحة" : " · الآية "+formatNumber(b.ayah)}`;
        row.append(top, sm);
        card.append(row);
      });
      container.append(card);
      return;
    }

    if (activeMushafDrawerTab === "notes") {
      const notesObj = getMushafNotes();
      const entries = Object.entries(notesObj)
        .map(([k, v]) => ({ key: k, ...v }))
        .filter((n) => n.text && (!qNorm || normalizeArabicForSearch(`${n.surahName} ${n.text}`).includes(qNorm)))
        .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      if (!entries.length) {
        container.innerHTML = '<p class="empty-state">لا توجد ملاحظات بعد. اضغط على أي آية في المصحف لإضافة ملاحظة وتدبر خاص بك.</p>';
        return;
      }
      const card = document.createElement("div");
      card.className = "mushaf-juz-card";
      entries.forEach((n) => {
        const row = document.createElement("div");
        row.className = "mushaf-drawer-row";
        row.dataset.drawerJumpPage = String(n.page || 1);
        row.dataset.drawerJumpSurah = String(n.surahId || "");
        row.dataset.drawerJumpAyah = String(n.ayahId || "");
        const top = document.createElement("div");
        top.className = "mushaf-drawer-row-top";
        const st = document.createElement("strong");
        st.textContent = `سورة ${n.surahName || ""} · آية ${formatNumber(n.ayahId || 1)}`;
        const del = document.createElement("button");
        del.type = "button";
        del.className = "mushaf-row-del";
        del.dataset.delMushafNote = n.key;
        del.textContent = "حذف";
        top.append(st, del);
        const sm = document.createElement("small");
        sm.textContent = `صفحة ${formatNumber(n.page || 1)}`;
        const p = document.createElement("p");
        p.textContent = n.text;
        row.append(top, sm, p);
        card.append(row);
      });
      container.append(card);
    }
  }

  function renderMushafFullSearch(rawQuery = "") {
    const out = document.querySelector("#mushaf-full-search-results");
    const countEl = document.querySelector("#mushaf-search-count");
    if (!out) return;
    out.replaceChildren();
    const trimmed = rawQuery.trim();
    if (!trimmed) {
      if (countEl) countEl.textContent = "اكتب كلمة من أي آية أو اسم سورة أو رقم صفحة (١–٦٠٤)";
      return;
    }
    const pageNum = Number.parseInt(trimmed.replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d)), 10);
    if (/^[\d٠-٩]+$/.test(trimmed) && pageNum >= 1 && pageNum <= 604) {
      if (countEl) countEl.textContent = `الانتقال المباشر إلى صفحة ${formatNumber(pageNum)}`;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "mushaf-search-item";
      btn.dataset.searchJumpPage = String(pageNum);
      btn.innerHTML = `<strong>صفحة ${formatNumber(pageNum)} من المصحف الشريف</strong><p>اضغط للانتقال مباشرة إلى الصفحة</p>`;
      out.append(btn);
      return;
    }
    const qNorm = normalizeArabicForSearch(trimmed);
    if (!qNorm || !quranData) return;
    const matches = [];
    for (let i = 0; i < quranData.length && matches.length < 80; i++) {
      const s = quranData[i];
      const sNorm = normalizeArabicForSearch(s.name);
      if (sNorm.includes(qNorm)) {
        matches.push({ isSurah: true, surahId: s.id, surahName: s.name, ayahId: 1, page: s.start_page || 1, text: `سورة ${s.name} · ${formatNumber(s.total_verses)} آية` });
      }
      for (let j = 0; j < s.verses.length && matches.length < 80; j++) {
        const v = s.verses[j];
        if (normalizeArabicForSearch(v.text).includes(qNorm)) {
          matches.push({ surahId: s.id, surahName: s.name, ayahId: v.id, page: v.page || s.start_page || 1, text: v.text });
        }
      }
    }
    if (countEl) {
      countEl.textContent = matches.length >= 80
        ? "أكثر من ٨٠ نتيجة مطابقة"
        : `${formatNumber(matches.length)} نتيجة مطابقة`;
    }
    if (!matches.length) {
      out.innerHTML = '<p class="empty-state">لم يتم العثور على آية تطابق البحث.</p>';
      return;
    }
    matches.forEach((m) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "mushaf-search-item";
      btn.dataset.searchJumpPage = String(m.page);
      btn.dataset.searchJumpSurah = String(m.surahId);
      btn.dataset.searchJumpAyah = String(m.ayahId);
      const st = document.createElement("strong");
      st.textContent = m.isSurah
        ? `سورة ${m.surahName} · صفحة ${formatNumber(m.page)}`
        : `سورة ${m.surahName} · الآية ${formatNumber(m.ayahId)} · صفحة ${formatNumber(m.page)}`;
      const p = document.createElement("p");
      p.textContent = m.text;
      btn.append(st, p);
      out.append(btn);
    });
  }

  // Use the already parsed page index. Dragging never opens a page or writes a bookmark.
  const qaSlider = document.querySelector("#mushaf-page-slider");
  function previewQaPage(n) {
    const slot = mushafPagesCache?.[n];
    if (!slot) return;
    const name = slot.surahs[0] || "";
    const page = "صفحة " + formatNumber(n);
    const juz = "الجزء " + formatNumber(slot.juz);
    document.querySelector("#mushaf-scrub-name").textContent = name;
    document.querySelector("#mushaf-progress-pct").textContent = page;
    document.querySelector("#mushaf-juz-label").textContent = juz;
    qaSlider.setAttribute("aria-valuetext", [name, page, juz].join("، "));
    qaSlider.style.setProperty("--read", ((n-1)/603 * 100)+"%");
  }
  qaSlider.addEventListener("input",()=>previewQaPage(Number(qaSlider.value)));
  qaSlider.addEventListener("pointercancel",()=>{
    qaSlider.value=String(activeMushafPage);
    previewQaPage(activeMushafPage);
  });

  const commentary=new Map();
  function loadMuyassar(id) {
    if (!commentary.has(id)) {
      const request=fetch("./qa/tafsir/"+id+".json").then(r=>{
        if(!r.ok) throw Error("Missing local tafsir");
        return r.json();
      }).catch(err=>{commentary.delete(id); throw err;});
      commentary.set(id,request);
    }
    return commentary.get(id);
  }
  const verseNote=document.querySelector("#mushaf-note-input");
  const taPrev=document.querySelector("#tafsir-prev");
  const taNext=document.querySelector("#tafsir-next");
  const taText=document.querySelector("#tafsir-content");
  let noteAtOpen="";
  function nearbyAyah(step) {
    const target=activeAyahSheetTarget;
    if (!target) return null;
    let s=quranData[target.surahId-1], a=target.ayahId+step;
    if(a<1){ s=quranData[target.surahId-2]; a=s?.verses.length; }
    else if(a>s.verses.length){ s=quranData[target.surahId]; a=1; }
    return s?.verses[a-1] ? [s.id,a,s.verses[a-1].page] : null;
  }
  function setTafsirControls() {
    const editing=verseNote.value!==noteAtOpen;
    taPrev.disabled=editing || !nearbyAyah(-1);
    taNext.disabled=editing || !nearbyAyah(1);
    document.querySelector("#save-before-leaving").hidden=!editing;
  }
  verseNote.addEventListener("input",setTafsirControls);
  async function renderMuyassar() {
    useReadingPaper();
    const target=activeAyahSheetTarget;
    noteAtOpen=verseNote.value;
    setTafsirControls();
    document.querySelector("#verse-scroll").scrollTop=0;
    taText.textContent="جارٍ فتح التفسير…";
    try {
      const corpus=await loadMuyassar(target.surahId);
      if (target!==activeAyahSheetTarget) return;
      const value=corpus[target.surahId+":"+target.ayahId];
      if(!value) throw Error("Missing verse");
      taText.textContent=value;
    } catch {
      if(target===activeAyahSheetTarget)taText.textContent="تعذّر فتح تفسير هذه الآية. أغلق النافذة وأعد المحاولة.";
    }
  }
  [taPrev,taNext].forEach((button,i)=>button.onclick=()=>{
    const next=nearbyAyah(i ? 1 : -1);
    if(next && verseNote.value===noteAtOpen) openMushafAyahSheet(...next);
  });

  const tafsirDialog=document.querySelector(".mushaf-ayah-sheet");
  const versePicker=document.getElementById("verse-choice");
  function selectFromPage() {
    const slot=mushafPagesCache?.[activeMushafPage];
    if(!slot?.items?.length)return;
    const bd=document.getElementById("mushaf-ayah-backdrop");
    useReadingPaper();
    tafsirDialog.classList.add("choosing");
    document.getElementById("mushaf-ayah-sheet-title").textContent="اختر آية لتفسيرها";
    document.getElementById("mushaf-ayah-sheet-page").textContent="صفحة "+formatNumber(activeMushafPage)+" · يمكنك أيضًا الضغط مطوّلًا على الآية";
    versePicker.replaceChildren();
    let group,lastId;
    for(const item of slot.items){
      if(lastId!==item.surahId) {
        lastId=item.surahId;
        const heading=document.createElement("h4");
        heading.textContent="سورة "+item.surahName;
        group=document.createElement("div");
        versePicker.append(heading,group);
      }
      const option=document.createElement("button");
      option.type="button";
      option.textContent=formatNumber(item.ayahId);
      option.setAttribute("aria-label","سورة "+item.surahName+"، الآية "+option.textContent);
      option.dataset.verse=item.surahId+":"+item.ayahId;
      option.onclick=()=>openMushafAyahSheet(item.surahId,item.ayahId,activeMushafPage);
      group.append(option);
    }
    bd.hidden=false;
    versePicker.scrollTop=0;
  }
  document.getElementById("tafsir-open").onclick=selectFromPage;

  function useReadingPaper() {
    const host=document.getElementById("mushaf-ayah-backdrop");
    host.dataset.paper=document.getElementById("quran-reader-card").dataset.mushafTheme;
  }

  function openMushafAyahSheet(surahId, ayahNum, pageNum) {
    const surah = quranData?.[surahId - 1];
    const verse = surah?.verses?.find((v) => v.id === ayahNum);
    if (!surah || !verse) return;
    activeAyahSheetTarget = { surahId, surahName: surah.name, ayahId: ayahNum, page: pageNum, text: verse.text };
    const titleEl = document.querySelector("#mushaf-ayah-sheet-title");
    const pageEl = document.querySelector("#mushaf-ayah-sheet-page");
    const previewEl = document.querySelector("#mushaf-ayah-preview");
    const noteInput = document.querySelector("#mushaf-note-input");
    const delBtn = document.querySelector("#mushaf-note-delete");
    if (titleEl) titleEl.textContent = `سورة ${surah.name} · الآية ${formatNumber(ayahNum)}`;
    if (pageEl) pageEl.textContent = `صفحة ${formatNumber(pageNum)}`;
    if (previewEl) previewEl.textContent = verse.text;
    const existingNote = getMushafNotes()[`${surahId}:${ayahNum}`];
    if (noteInput) noteInput.value = existingNote?.text || "";
    if (delBtn) delBtn.hidden = !existingNote?.text;
    tafsirDialog.classList.remove("choosing");
    updateVersePin();
    renderMuyassar();
    const bd = document.querySelector("#mushaf-ayah-backdrop");
    if (bd) bd.hidden = false;
  }

  function closeMushafOverlays() {
    ["#mushaf-drawer-backdrop", "#mushaf-search-backdrop", "#mushaf-settings-backdrop", "#mushaf-ayah-backdrop"].forEach((sel) => {
      const el = document.querySelector(sel);
      if (el) el.hidden = true;
    });
  }

  function renderAll() {
    setDateLabels();
    renderPrayers();
    renderChallenge();
    renderCounter();
    renderTasks();
    renderGratitudes();
    renderMood();
    renderSummary();
    renderJournalHistory();
    renderHadiths();
    renderDhikrCatalog(chapterSearch.value);
    renderQuranDuas();
    if(libraryStarted) renderVideos();
    document.querySelector("#reflection-input").value = today.reflection || "";
  }

  // Change the palette synchronously. A small animated halo uses
  // the same origin without capturing the entire WebView or clipping a bitmap.
  let themeSaveId;
  function flushTheme(){
    if(!themeSaveId)return;
    clearTimeout(themeSaveId);
    themeSaveId=0;
    try { localStorage.setItem(STORAGE_KEY,JSON.stringify(data)); }
    catch { showToast("تعذّر حفظ اختيار الإضاءة."); }
  }
  window.addEventListener("pagehide",flushTheme);
  document.addEventListener("visibilitychange",()=>{if(document.hidden)flushTheme();});
  function changeAppPalette(button) {
    const root=document.documentElement;
    const next=root.dataset.theme==="dark"?"light":"dark";
    const motion=!matchMedia("(prefers-reduced-motion: reduce)").matches;
    const box=motion?button.getBoundingClientRect():null;
    applyTheme(next,true);
    document.getElementById("light-wave")?.remove();
    if(!motion)return;
    const wave=document.createElement("div");
    wave.id="light-wave";
    wave.setAttribute("aria-hidden","true");
    wave.style.setProperty("--ray-x",box.left+box.width/2+"px");
    wave.style.setProperty("--ray-y",box.top+box.height/2+"px");
    document.body.append(wave);
    wave.addEventListener("animationend",e=>{if(e.animationName==="horizon")wave.remove();});
    setTimeout(()=>wave.remove(),480);
  }

  const supplication=document.getElementById("prayer-response");
  let responseTimer;
  function updatePrayerResponse(checked=false) {
    clearTimeout(responseTimer);
    const complete=countDonePrayers()===PRAYERS.length;
    supplication.hidden=!(complete||checked);
    if(supplication.hidden)return;
    supplication.classList.toggle("complete",complete);
    supplication.querySelector("span").textContent=complete ? "تقبّل الله طاعاتك" : "تقبّل الله صلاتك";
    if(!complete) responseTimer=setTimeout(()=>supplication.hidden=true,2200);
  }

  function applyTheme(theme, persist = false) {
    const dark = theme === "dark";
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    if (nativeBridge.isAvailable()) {
      nativeBridge.setSystemTheme(dark ? "dark" : "light");
    }
    syncMushafChromeState();
    const nextLabel = dark ? "فعّل الوضع الفاتح" : "فعّل الوضع الداكن";
    const icon = dark
      ? '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2m10-10h-2M4 12H2m17.1-7.1-1.4 1.4M6.3 17.7l-1.4 1.4m14.2 0-1.4-1.4M6.3 6.3 4.9 4.9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>'
      : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 15.2A8.7 8.7 0 0 1 8.8 3.5 8.8 8.8 0 1 0 20.5 15.2Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    document.querySelectorAll(".theme-toggle").forEach((button) => {
      button.innerHTML = icon;
      button.setAttribute("aria-label", nextLabel);
      button.setAttribute("aria-pressed", String(dark));
    });
    document.querySelector("#theme-toggle-profile").setAttribute("aria-pressed", String(dark));
    if (persist) {
      data.preferences.theme = dark ? "dark" : "light";
      // A palette change does not affect alarms or background reminders.
      clearTimeout(themeSaveId);
      themeSaveId=setTimeout(flushTheme,360);
    }
  }

  function currentTheme() {
    if (data.preferences.theme === "dark" || data.preferences.theme === "light") return data.preferences.theme;
    return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }

  function showToast(message) {
    const toast = document.querySelector("#toast");
    toast.textContent = message;
    toast.classList.add("show");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove("show"), Math.min(5200,2000+message.length*32));
  }

  function changeActiveDhikr(amount) {
    ensureActiveDay();
    const key = TASBEEH_DHIKR[currentTasbeehIndex()].key;
    today.counts[key] = Math.max(0, today.counts[key] + amount);
    save();
    renderCounter();
    renderSummary();
    if (amount > 0) showToast("تقبّل الله ذكرك، ﷺ");
  }

  function toggleChallenge() {
    ensureActiveDay();
    today.challengeDone = !today.challengeDone;
    save();
    renderChallenge();
    showToast(today.challengeDone ? "أحسنت، بارك الله في خطوتك" : "يمكنك إتمامها في أي وقت");
  }

  async function shareItem(kind) {
    const hadith = currentDisplayedHadith();
    const content = kind === "hadith"
      ? `قال رسول الله ﷺ: «${hadith.text}» — ${hadith.source}`
      : "﴿ لقد كان لكم في رسول الله أسوة حسنة ﴾ — سورة الأحزاب، الآية ٢١";
    try {
      if (nativeBridge.isAvailable() && nativeBridge.shareText(kind === "hadith" ? "مشاركة الحديث" : "مشاركة الآية", content)) return;
      if (navigator.share) {
        await navigator.share({ title: "مع الرسول ﷺ", text: content });
        return;
      }
      await navigator.clipboard.writeText(content);
      showToast("نُسخ النص للمشاركة");
    } catch {
      showToast("تعذّرت المشاركة حاليًا.");
    }
  }

  document.querySelector('[data-pane="library-book"]').addEventListener("click",()=>seerahPlayer?.pauseVideo?.());
  let libraryStarted=false;
  function setScreen(name,autoResume=true) {
    ensureActiveDay();
    const valid = ["home", "quran", "prayer", "wird", "library", "journal", "profile"];
    if (!valid.includes(name)) return;
    if (name !== "home" && !heavyBootStarted) runDeferredBootWork();
    if (name !== "prayer") pauseAdhanPreview();
    if (name !== "library") seerahPlayer?.pauseVideo?.();
    else if(!libraryStarted){
      libraryStarted=true;
      restoreBook();
      loadSeerahCatalog();
    }
    if (name !== "quran") flushMushafPageSave();
    document.querySelectorAll(".screen").forEach((screen) => {
      const active = screen.id === `screen-${name}`;
      screen.hidden = !active;
      screen.classList.toggle("active", active);
    });
    document.querySelectorAll("[data-nav]").forEach((button) => {
      const active = button.dataset.nav === (name === "journal" ? "profile" : name);
      button.classList.toggle("active", active);
      if (active) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    });
    if (name === "home") {
      requestAnimationFrame(fitHomeCountdownText);
    }
    if (name === "quran" && autoResume) {
      const savedPage = Math.max(1, Math.min(604, Number(data.preferences.lastMushafPage || data.preferences.quranBookmark?.page || activeMushafPage || 1)));
      openMushafPage(savedPage, { direction: 0, showBars: false });
      return;
    }
    if (name === "profile") syncPrePrayerAlertsUi();
    if (name === "prayer") {
      syncPrePrayerAlertsUi();
      syncWidgetStudioUi();
    }
    syncMushafChromeState();
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  document.addEventListener("toggle", (event) => {
    const group = event.target;
    if (!(group instanceof HTMLDetailsElement) || !group.matches(".video-series") || !group.open) return;
    document.querySelectorAll("details.video-series[open]").forEach((other) => {
      if (other !== group) other.open = false;
    });
    const carousel = group.querySelector(".episode-carousel");
    if (carousel) {
      const targetIdx = Number(carousel.dataset.initialSlide || 0);
      requestAnimationFrame(() => scrollCarouselToSlide(carousel, targetIdx, "auto"));
    }
    const seriesIndex = Number(group.dataset.seriesIndex);
    const series = SEERAH_SERIES[seriesIndex];
    if (!series?.playlistId || series.episodes?.length) return;
    cuePlaylist(seriesIndex);
  }, true);

  document.addEventListener("click", async (event) => {
    if (event.target.closest("#dua-feature-toggle")) {
      toggleQuranDuas();
      return;
    }

    const navigation = event.target.closest("[data-navigate], [data-nav]");
    if (navigation) {
      event.preventDefault();
      setScreen(navigation.dataset.navigate || navigation.dataset.nav);
      if (navigation.dataset.scrollTo) {
        window.setTimeout(() => document.getElementById(navigation.dataset.scrollTo)?.scrollIntoView({ behavior: "smooth", block: "start" }), 120);
      }
      return;
    }

    if (event.target.closest("#theme-toggle, #theme-toggle-profile, #quran-theme-toggle")) {
      changeAppPalette(event.target.closest("#theme-toggle, #theme-toggle-profile, #quran-theme-toggle"));

      return;
    }

    if (event.target.closest("#location-start")) {
      requestPrayerLocation();
      return;
    }

    if (event.target.closest("#location-clear")) {
      document.querySelector("#gps-settings").hidden=true;
      confirmation.hidden=true;
      prayerLocation = null;
      prayerTimesToday = null;
      prayerTimesDateKey = null;
      renderHomePrayerUnavailable();
      delete data.preferences.prayerLocation;
      save();
      document.querySelector("#location-status").textContent = "لم يُحدَّد موقعك بعد";
      document.querySelector("#location-detail").textContent = "اضغط لتحديد موقعك أو اختر مدينتك من القائمة.";
      document.querySelector("#location-start").textContent = "استخدم موقعي";
      document.querySelector("#location-clear").hidden = true;
      const citySelect = document.querySelector("#city-select");
      if (citySelect) citySelect.value = "";
      syncCityPickerLabel("");
      document.querySelector("#prayer-times-list").innerHTML = '<p class="empty-state">حدّد موقعك أو اختر مدينة لعرض المواقيت.</p>';
      showToast("تم مسح الموقع المحفوظ من هذا الجهاز");
      return;
    }

    if (event.target.closest("#pin-prayer-widget-btn")) {
      const ok = await nativeBridge.pinPrayerWidget();
      showToast(ok
        ? "اختر «إضافة» لتثبيت بطاقة الصلاة"
        : "أضف ويدجت «مع الرسول ﷺ» من شاشة الجهاز");
      return;
    }

    if (event.target.closest("[data-open-widget-studio]")) {
      openWidgetStudio();
      return;
    }

    if (event.target.closest("#ws-back-btn")) {
      closeWidgetStudioBack();
      return;
    }

    const wsPickCard = event.target.closest("[data-ws-select-type]");
    if (wsPickCard) {
      openWidgetStudio(wsPickCard.dataset.wsSelectType);
      return;
    }

    if (event.target.closest("#ws-cycle-wallpaper")) {
      const stage = document.querySelector("#ws-preview-stage");
      if (stage) {
        wsCustomWallpaperUrl = "";
        stage.style.backgroundImage = "";
        wsWallpaperIdx = (wsWallpaperIdx + 1) % 4;
        stage.dataset.wallpaper = String(wsWallpaperIdx);
      }
      return;
    }

    if (event.target.closest("#ws-bg-enabled") && wsActiveType) {
      const cur = getWidgetConfig(wsActiveType);
      setWidgetConfig(wsActiveType, { bgEnabled: !cur.bgEnabled });
      renderWidgetEditor();
      return;
    }

    if (event.target.closest("#ws-glass-toggle") && wsActiveType) {
      const cur = getWidgetConfig(wsActiveType);
      setWidgetConfig(wsActiveType, { glass: !cur.glass });
      renderWidgetEditor();
      return;
    }

    if (event.target.closest("#ws-shine-toggle") && wsActiveType) {
      const cur = getWidgetConfig(wsActiveType);
      setWidgetConfig(wsActiveType, { glassShine: !cur.glassShine });
      renderWidgetEditor();
      return;
    }

    const wsToneBtn = event.target.closest("[data-ws-tone]");
    if (wsToneBtn && wsActiveType) {
      const tone = wsToneBtn.dataset.wsTone;
      const patch = { bgTone: tone };
      const cur = getWidgetConfig(wsActiveType);
      if ((tone === "light" || tone === "ivory") && cur.textHex === "#FFFFFF") {
        patch.textHex = "#1A2220";
        if (cur.accentHex === "#FFD426") patch.accentHex = "#9A6B12";
      } else if (tone !== "light" && tone !== "ivory" && cur.textHex === "#1A2220") {
        patch.textHex = "#FFFFFF";
        if (cur.accentHex === "#9A6B12") patch.accentHex = "#FFD426";
      }
      setWidgetConfig(wsActiveType, patch);
      renderWidgetEditor();
      return;
    }

    const wsThickBtn = event.target.closest("[data-ws-thick]");
    if (wsThickBtn && wsActiveType) {
      setWidgetConfig(wsActiveType, { thickness: wsThickBtn.dataset.wsThick });
      renderWidgetEditor();
      return;
    }

    const wsContentBtn = event.target.closest("[data-ws-content]");
    if (wsContentBtn && wsActiveType) {
      setWidgetConfig(wsActiveType, { contentMode: wsContentBtn.dataset.wsContent });
      renderWidgetEditor();
      return;
    }

    const wsFontBtn = event.target.closest("[data-ws-font]");
    if (wsFontBtn && wsActiveType) {
      setWidgetConfig(wsActiveType, { fontStyle: wsFontBtn.dataset.wsFont });
      renderWidgetEditor();
      return;
    }

    const wsActionBtn = event.target.closest("[data-ws-action]");
    if (wsActionBtn && wsActiveType) {
      setWidgetConfig(wsActiveType, { tapAction: wsActionBtn.dataset.wsAction });
      renderWidgetEditor();
      return;
    }

    if (event.target.closest("#ws-open-text-color")) {
      openWidgetColorPicker("textHex");
      return;
    }

    if (event.target.closest("#ws-open-accent-color")) {
      openWidgetColorPicker("accentHex");
      return;
    }

    const wsPresetBtn = event.target.closest("[data-ws-preset]");
    if (wsPresetBtn) {
      wsCurrentHsb = hexToHsb(wsPresetBtn.dataset.wsPreset);
      syncColorPickerUi();
      return;
    }

    if (event.target.closest("#ws-color-close") || event.target.id === "widget-color-modal") {
      const modal = document.querySelector("#widget-color-modal");
      if (modal) modal.hidden = true;
      return;
    }

    if (event.target.closest("#ws-add-home-btn") && wsActiveType) {
      const cfg = getWidgetConfig(wsActiveType);
      const cfgJson = JSON.stringify(cfg);
      if (nativeBridge.isAvailable()) {
        const ok = await nativeBridge.pinWidgetByType(wsActiveType, cfgJson);
        showToast(ok
          ? "اختر «إضافة» لتثبيت الودجيت على الشاشة الرئيسية"
          : "اضغط مطولًا على الشاشة الرئيسية ← التطبيقات المصغرة ← مع الرسول ﷺ");
      } else {
        showToast("حُفظ تصميم الودجت");
      }
      return;
    }

    if (event.target.closest("#ws-add-lock-btn") && wsActiveType) {
      const cfg = getWidgetConfig(wsActiveType);
      if (nativeBridge.isAvailable()) {
        nativeBridge.saveWidgetConfig(wsActiveType, JSON.stringify(cfg));
      }
      data.preferences.lockscreenCountdown = true;
      save();
      syncSwNotificationSnapshot(true);
      syncLockscreenCountdown();
      showToast("فُعّل عدّاد شاشة القفل");
      return;
    }

    const pinTypedWidgetBtn = event.target.closest("[data-pin-widget]");
    if (pinTypedWidgetBtn) {
      const wType = pinTypedWidgetBtn.dataset.pinWidget || "countdown";
      const ok = await nativeBridge.pinWidgetByType(wType, JSON.stringify(getWidgetConfig(wType)));
      showToast(ok
        ? "اختر «إضافة» لتثبيت الويدجت على الشاشة الرئيسية"
        : "يمكنك إضافته بالضغط المطول على الشاشة الرئيسية ← التطبيقات المصغرة ← مع الرسول ﷺ");
      return;
    }

    const widgetThemeBtn = event.target.closest("[data-widget-theme]");
    if (widgetThemeBtn) {
      const nextTheme = widgetThemeBtn.dataset.widgetTheme || "emerald";
      data.preferences.widgetTheme = nextTheme;
      save();
      nativeBridge.setWidgetTheme(nextTheme);
      syncWidgetStudioUi();
      showToast("تم تحديث مظهر جميع الويدجتس");
      return;
    }

    if (event.target.closest("#pre-prayer-toggle")) {
      data.preferences.prePrayerEnabled = data.preferences.prePrayerEnabled === false;
      save();
      syncPrePrayerAlertsUi();
      syncSwNotificationSnapshot(true);
      showToast(data.preferences.prePrayerEnabled ? "تم تفعيل التنبيه قبل كل صلاة" : "تم إيقاف التنبيه قبل الصلاة");
      return;
    }

    const preMinChip = event.target.closest("[data-pre-min]");
    if (preMinChip) {
      const mins = Math.max(5, Math.min(30, Number(preMinChip.dataset.preMin) || 15));
      data.preferences.prePrayerMinutes = mins;
      data.preferences.prePrayerEnabled = true;
      save();
      syncPrePrayerAlertsUi();
      syncSwNotificationSnapshot(true);
      showToast(`قبل الأذان بـ ${formatNumber(mins)} ${mins <= 10 ? "دقائق" : "دقيقة"}`);
      return;
    }

    if (event.target.closest("#sunrise-alert-toggle")) {
      data.preferences.sunriseAlertEnabled = !Boolean(data.preferences.sunriseAlertEnabled);
      save();
      syncPrePrayerAlertsUi();
      syncSwNotificationSnapshot(true);
      showToast(data.preferences.sunriseAlertEnabled ? "تم تفعيل تنبيه وقت الشروق" : "تم إيقاف تنبيه الشروق");
      return;
    }

    if (event.target.closest("#last-third-alert-toggle")) {
      data.preferences.lastThirdAlertEnabled = !Boolean(data.preferences.lastThirdAlertEnabled);
      save();
      syncPrePrayerAlertsUi();
      syncSwNotificationSnapshot(true);
      showToast(data.preferences.lastThirdAlertEnabled ? "تم تفعيل تنبيه الثلث الأخير من الليل" : "تم إيقاف تنبيه الثلث الأخير");
      return;
    }

    if (event.target.closest("#battery-opt-btn")) {
      nativeBridge.openBatteryOptimizationSettings();

      return;
    }

    if (event.target.closest("#lockscreen-countdown-toggle, #home-lockscreen-btn")) {
      if (!data.preferences.lockscreenCountdown || getNotifPermissionState() !== "granted") {
        if (!nativeBridge.isAvailable() && !("Notification" in window)) {
          showToast("الإشعارات غير متاحة حاليًا.");
          return;
        }
        if (getNotifPermissionState() !== "granted") {
          if (nativeBridge.isAvailable()) {
            pendingNotifAction = "lockscreen";
            nativeBridge.requestNotifications();
            showToast("اسمح بالإشعارات لعرض العدّاد");
            return;
          }
          const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
          if (permission !== "granted") {
            showToast("اسمح بالإشعارات أولًا لإظهار العدّاد على شاشة القفل.");
            return;
          }
        }
        data.preferences.lockscreenCountdown = true;
        save();
        await syncLockscreenCountdown();
        syncSwNotificationSnapshot();

      } else {
        data.preferences.lockscreenCountdown = false;
        save();
        await syncLockscreenCountdown();
        syncSwNotificationSnapshot();
        if (!nativeBridge.isAvailable()) {
          try {
            const reg = await navigator.serviceWorker?.ready;
            const active = await reg?.getNotifications?.({ tag: "next-prayer-countdown" });
            active?.forEach((n) => n.close());
          } catch { /* ignore */ }
        }

      }
      return;
    }

    if (event.target.closest("#refresh-prayer-times")) {
      if (prayerLocation) calculatePrayerTimes();
      else requestPrayerLocation();
      return;
    }

    if (event.target.closest("#seerah-reminder-resume")) {
      const last = data.preferences.lastSeerahWatch;
      if (!last) return;
      const sIdx = SEERAH_SERIES.findIndex((s) => s.id === last.seriesId || s.teacher === last.teacher);
      const targetSeries = sIdx >= 0 ? sIdx : Math.max(0, last.seriesIndex || 0);
      const series = SEERAH_SERIES[targetSeries];
      const epIdx = last.episodeIndex || 0;
      const ep = series?.episodes?.[epIdx] || { id: last.episodeId, title: last.episodeTitle };
      if (ep?.id) playSingleSeerahEpisode(ep, targetSeries, epIdx, last.seconds || 0);
      return;
    }

    const resumeSeriesBtn = event.target.closest("[data-resume-series], [data-resume-playlist]");
    if (resumeSeriesBtn) {
      const sIdx = Number(resumeSeriesBtn.dataset.seriesIndex);
      const series = SEERAH_SERIES[sIdx];
      const seriesKey = series?.id || resumeSeriesBtn.dataset.resumePlaylist || series?.playlistId;
      const progress = data.preferences.seerahProgress?.[seriesKey];
      if (series?.episodes?.length) {
        const epIdx = progress?.index || 0;
        const ep = series.episodes[epIdx] || series.episodes[0];
        playSingleSeerahEpisode(ep, sIdx, epIdx, progress?.seconds || 0);
      } else {
        cuePlaylist(sIdx, { index: progress?.index || 0, seconds: progress?.seconds || 0, autoplay: true });
      }
      return;
    }

    const playlistEpisodeButton = event.target.closest("[data-playlist-select]");
    if (playlistEpisodeButton) {
      playPlaylistEpisode(Number(playlistEpisodeButton.dataset.seriesIndex), Number(playlistEpisodeButton.dataset.playlistSelect));
      return;
    }

    const videoButton = event.target.closest("[data-video]");
    if (videoButton) {
      const sIdx = Number(videoButton.dataset.seriesIndex);
      const epIdx = Number(videoButton.dataset.episodeIndex);
      const series = Number.isInteger(sIdx) && sIdx >= 0
        ? SEERAH_SERIES[sIdx]
        : SEERAH_SERIES.find((item) => item.episodes?.some((episode) => episode.id === videoButton.dataset.video));
      const actualSeriesIdx = series ? SEERAH_SERIES.indexOf(series) : -1;
      const episode = series?.episodes?.find((item) => item.id === videoButton.dataset.video);
      if (episode) playSingleSeerahEpisode(episode, actualSeriesIdx, Number.isInteger(epIdx) && epIdx >= 0 ? epIdx : 0);
      return;
    }

    const openSurahBtn = event.target.closest("[data-open-surah]");
    if (openSurahBtn) {
      openQuranSurah(Number(openSurahBtn.dataset.openSurah), openSurahBtn.dataset.openAyah ? Number(openSurahBtn.dataset.openAyah) : null);
      return;
    }

    const surahBtn = event.target.closest("button[data-surah-id]");
    if (surahBtn) {
      openQuranSurah(Number(surahBtn.dataset.surahId));
      return;
    }

    if (event.target.closest("#mushaf-drawer-open")) {
      openMushafDrawer(activeMushafDrawerTab);
      return;
    }
    if (event.target.id === "mushaf-drawer-backdrop") {
      closeMushafDrawer();
      return;
    }
    const dtabBtn = event.target.closest("[data-mushaf-tab]");
    if (dtabBtn) {
      openMushafDrawer(dtabBtn.dataset.mushafTab);
      return;
    }
    const delBmBtn = event.target.closest("[data-del-mushaf-bm]");
    if (delBmBtn) {
      event.stopPropagation();
      const bmId = delBmBtn.dataset.delMushafBm;
      if(!storePins(getMushafBookmarks().filter(b=>b.id!==bmId)))return;
      renderMushafDrawerList(document.querySelector("#mushaf-drawer-search")?.value || "");
      showToast("تم حذف الفاصل");
      return;
    }
    const delNoteBtn = event.target.closest("[data-del-mushaf-note]");
    if (delNoteBtn) {
      event.stopPropagation();
      const key = delNoteBtn.dataset.delMushafNote;
      const notes = getMushafNotes();
      delete notes[key];
      save();
      renderMushafDrawerList(document.querySelector("#mushaf-drawer-search")?.value || "");
      renderMushafStage(0);
      showToast("تم حذف الملاحظة");
      return;
    }
    const drawerJump = event.target.closest("[data-drawer-jump-page]");
    if (drawerJump) {
      const p = Number(drawerJump.dataset.drawerJumpPage) || 1;
      const s = Number(drawerJump.dataset.drawerJumpSurah) || null;
      const a = Number(drawerJump.dataset.drawerJumpAyah) || null;
      closeMushafDrawer();
      openMushafPage(p, { focusSurah: s, focusAyah: a, direction: 0, showBars: false });
      return;
    }

    if (event.target.closest("#mushaf-bookmark-btn")) { togglePagePin(); return; }
    if (event.target.closest("#mushaf-search-open")) {
      const bd = document.querySelector("#mushaf-search-backdrop");
      if (bd) {
        bd.hidden = false;
        const inp = document.querySelector("#mushaf-full-search-input");
        if (inp) { inp.value = ""; renderMushafFullSearch(""); window.setTimeout(() => inp.focus(), 60); }
      }
      return;
    }
    if (event.target.closest("#mushaf-search-close") || event.target.id === "mushaf-search-backdrop") {
      const bd = document.querySelector("#mushaf-search-backdrop");
      if (bd) bd.hidden = true;
      return;
    }
    const searchJump = event.target.closest("[data-search-jump-page]");
    if (searchJump) {
      const p = Number(searchJump.dataset.searchJumpPage) || 1;
      const s = Number(searchJump.dataset.searchJumpSurah) || null;
      const a = Number(searchJump.dataset.searchJumpAyah) || null;
      const bd = document.querySelector("#mushaf-search-backdrop");
      if (bd) bd.hidden = true;
      openMushafPage(p, { focusSurah: s, focusAyah: a, direction: 0, showBars: false });
      return;
    }

    if (event.target.closest("#mushaf-settings-open")) {
      const bd = document.querySelector("#mushaf-settings-backdrop");
      if (bd) bd.hidden = false;
      return;
    }
    if (event.target.closest("#mushaf-settings-close") || event.target.id === "mushaf-settings-backdrop") {
      const bd = document.querySelector("#mushaf-settings-backdrop");
      if (bd) bd.hidden = true;
      return;
    }
    const mushafThemeOpt = event.target.closest("[data-mushaf-theme-opt]");
    if (mushafThemeOpt) {
      setMushafTheme(mushafThemeOpt.dataset.mushafThemeOpt);
      save();
      return;
    }

    if (event.target.closest("#mushaf-ayah-close") || event.target.id === "mushaf-ayah-backdrop") {
      const bd = document.querySelector("#mushaf-ayah-backdrop");
      if (bd) bd.hidden = true;
      return;
    }
    if (event.target.closest("#mushaf-ayah-bookmark") && activeAyahSheetTarget) { toggleVersePin(); return; }
    if (event.target.closest("#mushaf-ayah-copy") && activeAyahSheetTarget) {
      const t = activeAyahSheetTarget;
      const txt = `﴿ ${t.text} ﴾ — سورة ${t.surahName} (${formatNumber(t.ayahId)})`;
      navigator.clipboard?.writeText?.(txt).catch(() => {});
      showToast("تم نسخ الآية");
      return;
    }
    if (event.target.closest("#mushaf-ayah-share") && activeAyahSheetTarget) {
      const t = activeAyahSheetTarget;
      const txt = `﴿ ${t.text} ﴾\n— سورة ${t.surahName} · الآية ${formatNumber(t.ayahId)} (تطبيق مع الرسول ﷺ)`;
      if (nativeBridge.isAvailable()) nativeBridge.shareText(`سورة ${t.surahName}`, txt);
      else if (navigator.share) navigator.share({ title: `سورة ${t.surahName}`, text: txt }).catch(() => {});
      else navigator.clipboard?.writeText?.(txt).catch(() => {});
      return;
    }
    if (event.target.closest("#mushaf-note-delete") && activeAyahSheetTarget) {
      const key = `${activeAyahSheetTarget.surahId}:${activeAyahSheetTarget.ayahId}`;
      delete getMushafNotes()[key];
      save();
      renderMushafStage(0);
      document.querySelector("#mushaf-ayah-backdrop").hidden = true;
      showToast("تم حذف الملاحظة");
      return;
    }

    if(event.target.closest("#hide-mushaf-tools")){setMushafBarsVisible(false);return;}
    // Single tap anywhere else on Mushaf stage ONLY toggles floating toolbars (NEVER turns pages!)
    if (event.target.closest("#mushaf-stage") && !event.target.closest("button, input, a")) {
      if (Date.now() < mushafJustSwipedUntil) return;
      setMushafBarsVisible(mushafBarsHidden);
      return;
    }

    if (event.target.closest("#quran-back")) { showQuranIndex(); return; }
    if (event.target.closest("#quran-resume-btn")) {
      const bm = data.preferences.quranBookmark;
      if (bm?.surahId) openQuranSurah(bm.surahId, bm.ayah);
      return;
    }
    if (event.target.closest("#quran-font-dec")) { setQuranFontSize(quranFontSize - 1); save(); return; }
    if (event.target.closest("#quran-font-inc")) { setQuranFontSize(quranFontSize + 1); save(); return; }
    if (event.target.closest("#mushaf-prev")) { stepMushafSpread(-1); return; }
    if (event.target.closest("#mushaf-next")) { stepMushafSpread(1); return; }


    const openDhikrTile = event.target.closest("[data-open-dhikr-category]");
    if (openDhikrTile) {
      const wanted = openDhikrTile.dataset.openDhikrCategory;
      const cat = DHIKR_CATEGORIES.find((c) => c.title === wanted);
      if (cat) openDhikrReader(cat);
      return;
    }

    if (event.target.closest("#dhikr-reader-close")) {
      closeDhikrReader();
      return;
    }
    if (event.target.closest("#dhikr-reader-font")) {
      dhikrReaderFontStep = (dhikrReaderFontStep + 1) % 3;
      renderDhikrReaderCards();
      return;
    }
    if (event.target.closest("#dhikr-reader-reset") && activeDhikrReaderCategory) {
      (activeDhikrReaderCategory.items || []).forEach((_, idx) => {
        const key = `${activeDhikrReaderCategory.id || activeDhikrReaderCategory.title}:${idx}`;
        delete dhikrSessionCounts[key];
      });
      renderDhikrReaderCards();
      showToast("تمت إعادة العدادات للصفر");
      return;
    }

    const dhikrV2Card = event.target.closest("[data-dhikr-v2-key]");
    if (dhikrV2Card) {
      const key = dhikrV2Card.dataset.dhikrV2Key;
      const target = Math.max(1, Number(dhikrV2Card.dataset.dhikrV2Target) || 1);
      const prev = Number(dhikrSessionCounts[key]) || 0;
      const next = prev >= target ? 0 : prev + 1;
      dhikrSessionCounts[key] = next;
      try { navigator.vibrate?.(next === target ? [18, 30, 18] : 14); } catch {}
      const done = next >= target;
      dhikrV2Card.classList.toggle("is-done", done);
      const circumference = 2 * Math.PI * 24;
      const offset = circumference * (1 - Math.min(1, next / target));
      const fg = dhikrV2Card.querySelector(".dhikr-v2-ring-fg");
      if (fg) fg.setAttribute("stroke-dashoffset", offset.toFixed(1));
      const numEl = dhikrV2Card.querySelector(".dhikr-v2-ring-num");
      if (numEl) numEl.textContent = done ? "✓" : `${formatNumber(next)}/${formatNumber(target)}`;
      updateDhikrReaderProgress();
      if (next === target) {
        const nextCard = dhikrV2Card.nextElementSibling;
        if (nextCard) {
          window.setTimeout(() => nextCard.scrollIntoView({ behavior: "smooth", block: "center" }), 220);
        } else {
          showToast("تقبّل الله منك، أتممت جميع أذكار هذا الباب 🌿");
        }
      }
      return;
    }

    const dhikrCountBtn = event.target.closest("[data-dhikr-count-key]");
    if (dhikrCountBtn) {
      const key = dhikrCountBtn.dataset.dhikrCountKey;
      const target = Math.max(1, Number(dhikrCountBtn.dataset.dhikrTarget) || 1);
      const prev = Number(dhikrSessionCounts[key]) || 0;
      const next = prev >= target ? 0 : prev + 1;
      dhikrSessionCounts[key] = next;
      try { navigator.vibrate?.(14); } catch {}
      dhikrCountBtn.classList.toggle("done", next >= target);
      dhikrCountBtn.closest(".dhikr-text-card")?.classList.toggle("is-done", next >= target);
      dhikrCountBtn.textContent = next >= target
        ? `✓ اكتمل (${formatNumber(target)})`
        : `${formatNumber(next)} / ${formatNumber(target)} · اضغط للعد`;
      if (next === target) showToast("أتممت عدد هذا الذكر، تقبّل الله منك");
      return;
    }

    const categoryButton = event.target.closest("button[data-dhikr-category]");
    if (categoryButton) {
      const wanted = categoryButton.dataset.dhikrCategory;
      const cat = DHIKR_CATEGORIES.find((c) => c.title.includes(wanted));
      if (cat) openDhikrReader(cat);
      return;
    }

    const openCustomBookBtn = event.target.closest("[data-open-custom-book]");
    if (openCustomBookBtn) {
      showCustomBookById(openCustomBookBtn.dataset.openCustomBook);
      return;
    }

    const delCustomBookBtn = event.target.closest("[data-delete-custom-book]");
    if (delCustomBookBtn) {
      const dbKey = delCustomBookBtn.dataset.deleteCustomBook;
      const bId = delCustomBookBtn.dataset.deleteCustomBookId;
      await deleteCustomBookByKey(dbKey, bId);
      showToast("تم حذف الكتاب من جهازك");
      return;
    }

    const catalogBookBtn = event.target.closest("[data-open-catalog-book]");
    if (catalogBookBtn) {
      showCatalogBook(catalogBookBtn.dataset.openCatalogBook);
      return;
    }

    const readerThemeBtn = event.target.closest("[data-reader-theme-btn]");
    if (readerThemeBtn) {
      applyBookReaderTheme(readerThemeBtn.dataset.readerThemeBtn);
      save();
      return;
    }

    if (event.target.closest("#book-zoom-out")) { setBookZoom(bookZoom - 0.2); renderBookPage(bookRenderedPage || bookPage, 0, true); return; }
    if (event.target.closest("#book-zoom-in")) { setBookZoom(bookZoom + 0.2); renderBookPage(bookRenderedPage || bookPage, 0, true); return; }
    if (event.target.closest("#book-close")) {
      closeBookReader();
      return;
    }

    const bookmarkPage = event.target.closest("#book-bookmarks [data-book-page]");
    if (bookmarkPage) {
      const target = Number(bookmarkPage.dataset.bookPage);
      renderBookPage(target, target >= bookRequestedPage ? 1 : -1);
      return;
    }

    if (event.target.closest("#book-prev")) {
      if (bookPdfDocument && bookRequestedPage > 1) renderBookPage(bookRequestedPage - 1, -1);
      return;
    }
    if (event.target.closest("#book-next")) {
      if (bookPdfDocument && bookRequestedPage < bookPdfDocument.numPages) renderBookPage(bookRequestedPage + 1, 1);
      return;
    }
    if (event.target.closest("#book-bookmark")) {
      if (!bookPdfDocument) return;
      const prefs = bookReaderPrefs();
      const existing = prefs.bookmarks.indexOf(bookPage);
      if (existing >= 0) prefs.bookmarks.splice(existing, 1);
      else prefs.bookmarks.push(bookPage);
      save();
      renderBookBookmarks();
      document.querySelector("#book-bookmark").textContent = existing >= 0 ? "أضف علامة مرجعية" : "أزل علامة الصفحة";
      return;
    }
    if (event.target.closest("#book-highlight-toggle")) {
      const button = document.querySelector("#book-highlight-toggle");
      setReadingPen(button.getAttribute("aria-pressed") !== "true");
      return;
    }

    if (event.target.closest("#remove-book")) {
      try {
        ++bookOpenToken;
        ++bookRenderToken;
        if (bookRenderTask) {
          try { bookRenderTask.cancel(); } catch { /* a finished task needs no cancellation */ }
          bookRenderTask = null;
        }
        if (bookLoadingTask) {
          try { await bookLoadingTask.destroy(); } catch { /* a finished task needs no cancellation */ }
          bookLoadingTask = null;
        }
        const db = await getBookDatabase();
        await new Promise((resolve, reject) => {
          const transaction = db.transaction("books", "readwrite");
          transaction.objectStore("books").clear();
          transaction.oncomplete = resolve;
          transaction.onerror = () => reject(transaction.error);
        });
        db.close();
        if (bookPdfDocument) await bookPdfDocument.destroy();
        bookPdfDocument = null;
        customBooksEntries.forEach((entry) => {
          if (data.preferences.bookReaderById && entry?.id) {
            delete data.preferences.bookReaderById[entry.id];
          }
        });
        customBooksEntries = [];
        savedBookEntry = null;
        save();
        bookRenderedPage = 0;
        bookPage = 1;
        bookRequestedPage = 1;
        clearBookPreRenderCache();
        document.querySelector("#book-canvas").width = 0;
        document.querySelector("#book-canvas").height = 0;
        const flipSheetEl = document.querySelector("#book-flip-sheet");
        if (flipSheetEl) flipSheetEl.hidden = true;
        document.querySelector("#book-flip-canvas").width = 0;
        document.querySelector("#book-flip-canvas").height = 0;
        document.querySelector("#book-annotations").width = 0;
        document.querySelector("#book-annotations").height = 0;
        closeBookReader();
        document.querySelector("#book-stage").setAttribute("aria-busy", "false");
        const removeBtnEl = document.querySelector("#remove-book");
        if (removeBtnEl) removeBtnEl.hidden = true;
        const statusEl = document.querySelector("#book-status");
        if (statusEl) statusEl.textContent = "تمت إزالة كتبك المضافة. يمكنك قراءة أي كتاب من المكتبة أو إضافة كتاب PDF جديد.";
        renderBookShelf();
        showToast("تمت إزالة الكتب المضافة");
      } catch {
        showToast("تعذّرت إزالة الملف من هذا الجهاز.");
      }
      return;
    }

    const shareButton = event.target.closest("[data-share]");
    if (shareButton) {
      shareItem(shareButton.dataset.share);
      return;
    }

    const prayer = event.target.closest("[data-prayer]");
    if (prayer) {
      ensureActiveDay();
      const name = prayer.dataset.prayer;
      today.prayers[name] = !today.prayers[name];
      save();
      renderPrayers();
      renderSummary();
      updatePrayerResponse(today.prayers[name]);
      return;
    }

    if (event.target.closest("[data-dhikr-prev]")) {
      selectTasbeeh(-1);
      return;
    }
    if (event.target.closest("[data-dhikr-next]")) {
      selectTasbeeh(1);
      return;
    }

    if (event.target.closest("[data-counter-plus]")) {
      changeActiveDhikr(1);
      return;
    }
    if (event.target.closest("[data-counter-minus]")) {
      changeActiveDhikr(-1);
      return;
    }
    if (event.target.closest("[data-counter-reset]")) {
      ensureActiveDay();
      const key = TASBEEH_DHIKR[currentTasbeehIndex()].key;
      today.counts[key] = 0;
      save();
      renderCounter();
      renderSummary();
      showToast("بدأ العد من جديد.");
      return;
    }

    if (event.target.closest("[data-toggle-challenge]")) {
      toggleChallenge();
      return;
    }

    const mood = event.target.closest("[data-mood]");
    if (mood) {
      ensureActiveDay();
      today.mood = today.mood === mood.dataset.mood ? null : mood.dataset.mood;
      save();
      renderMood();
      showToast(today.mood ? "شكرًا لمشاركتك شعورك" : "يمكنك اختيار شعورك متى أحببت");
      return;
    }

    const taskCheckbox = event.target.closest("[data-task]");
    if (taskCheckbox) {
      ensureActiveDay();
      const task = today.tasks.find((entry) => entry.id === taskCheckbox.dataset.task);
      if (task) {
        task.done = taskCheckbox.checked;
        save();
        renderTasks();
        showToast(task.done ? "خطوة طيبة أُضيفت ليومك" : "تم تحديث العمل");
      }
    }
  });

  document.querySelector("#gratitude-form").addEventListener("submit", (event) => {
    event.preventDefault();
    ensureActiveDay();
    const input = document.querySelector("#gratitude-input");
    const value = input.value.trim();
    if (!value) return;
    today.gratitudes.unshift(value);
    today.gratitudes = today.gratitudes.slice(0, 12);
    input.value = "";
    save();
    renderGratitudes();
    showToast("حُفظت نعمتك لهذا اليوم");
  });

  document.querySelector("#task-form").addEventListener("submit", (event) => {
    event.preventDefault();
    ensureActiveDay();
    const input = document.querySelector("#task-input");
    const value = input.value.trim();
    if (!value) return;
    const id = globalThis.crypto?.randomUUID ? crypto.randomUUID() : `task-${Date.now()}`;
    today.tasks.push({ id, text: value, done: false });
    input.value = "";
    save();
    renderTasks();
    showToast("أُضيف عملك إلى قائمة اليوم");
  });

  document.querySelector("#reflection-input").addEventListener("input", (event) => {
    ensureActiveDay();
    today.reflection = event.target.value;
    save();
  });

  document.querySelector("#adhan-exact-alarm-btn")?.addEventListener("click", () => {
    if (nativeBridge.isAvailable()) {
      nativeBridge.openExactAlarmSettings();
    }
  });

  document.querySelector("#adhan-file").addEventListener("change", async (event) => {
    const files = [...(event.target.files || [])];
    event.target.value = "";
    if (!files.length) return;
    const accepted = files.filter((file) => (file.type.startsWith("audio/") || /\.(mp3|ogg|m4a|wav|aac|flac)$/i.test(file.name)) && file.size <= 30 * 1024 * 1024);
    if (accepted.length < files.length) showToast("تجاهلت ملفًا غير صوتي أو أكبر من ٣٠ ميجابايت.");
    const available = Math.max(0, 20 - customAdhanEntries.length);
    let remainingBytes = 100 * 1024 * 1024 - customAdhanEntries.reduce((sum, entry) => sum + (entry.blob?.size || 0), 0);
    const imports = [];
    for (const file of accepted.slice(0, available)) {
      if (file.size > remainingBytes) continue;
      imports.push(file);
      remainingBytes -= file.size;
    }
    if (accepted.length > available) showToast("يمكن حفظ ٢٠ صوتًا على هذا الجهاز. أزل ملفًا لإضافة غيره.");
    if (accepted.length && !imports.length && available > 0) showToast("المساحة المخصصة للأصوات على هذا الجهاز وصلت إلى ١٠٠ ميجابايت.");
    if (!imports.length) return;
    try {
      let lastEntry = null;
      for (const file of imports) {
        const savedEntry = await storeCustomAdhan(file);
        customAdhanEntries.push(savedEntry);
        lastEntry = savedEntry;
      }
      setAdhanAudio(lastEntry);
      updateAdhanStatus(`حُفظ ${formatNumber(imports.length)} من الأصوات على هذا الجهاز. جرّب معاينة الصوت قبل تفعيله.`);
      showToast(`أُضيف ${formatNumber(imports.length)} من أصوات الأذان`);
    } catch {
      renderAdhanOptions(data.preferences.adhanId || "builtin");
      showToast("تعذّر حفظ الملف الصوتي على هذا الجهاز.");
    }
  });

  let activePickerConfig = null;

  function renderPickerSheetOptions(query = "") {
    const listEl = document.querySelector("#picker-sheet-list");
    if (!listEl || !activePickerConfig) return;
    const q = (query || "").trim().toLowerCase();
    listEl.replaceChildren();
    let totalRendered = 0;

    (activePickerConfig.groups || []).forEach((group) => {
      const matched = (group.options || []).filter((opt) => {
        if (!q) return true;
        return `${opt.title || ""} ${opt.subtitle || ""}`.toLowerCase().includes(q);
      });
      if (!matched.length) return;
      if (group.label) {
        const groupLabel = document.createElement("div");
        groupLabel.className = "picker-group-label";
        groupLabel.textContent = group.label;
        listEl.append(groupLabel);
      }
      matched.forEach((opt) => {
        const selected = opt.value === activePickerConfig.selectedValue;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `picker-option${selected ? " is-selected" : ""}`;
        btn.setAttribute("role", "option");
        btn.setAttribute("aria-selected", String(selected));

        const textWrap = document.createElement("span");
        textWrap.className = "picker-option-copy";
        const titleEl = document.createElement("strong");
        titleEl.textContent = opt.title;
        textWrap.append(titleEl);
        if (opt.subtitle) {
          const subEl = document.createElement("small");
          subEl.textContent = opt.subtitle;
          textWrap.append(subEl);
        }

        const markEl = document.createElement("span");
        markEl.className = "picker-option-check";
        markEl.setAttribute("aria-hidden", "true");
        markEl.textContent = selected ? "✓" : "";

        btn.append(textWrap, markEl);
        btn.addEventListener("click", () => {
          const cb = activePickerConfig?.onSelect;
          closePickerSheet();
          if (typeof cb === "function") cb(opt.value);
        });
        listEl.append(btn);
        totalRendered += 1;
      });
    });

    if (!totalRendered) {
      const empty = document.createElement("p");
      empty.className = "empty-state";
      empty.textContent = "لا توجد نتائج مطابقة للبحث.";
      listEl.append(empty);
    }
  }

  function closePickerSheet() {
    const backdrop = document.querySelector("#picker-sheet-backdrop");
    if (!backdrop || backdrop.hidden) return;
    backdrop.hidden = true;
    document.body.style.overflow = "";
    if (activePickerConfig?.trigger) document.getElementById(activePickerConfig.trigger)?.setAttribute("aria-expanded","false");
    activePickerConfig = null;
  }

  function openPickerSheet(config) {
    const backdrop = document.querySelector("#picker-sheet-backdrop");
    const titleEl = document.querySelector("#picker-sheet-title");
    const subtitleEl = document.querySelector("#picker-sheet-subtitle");
    const searchInput = document.querySelector("#picker-sheet-search");
    if (!backdrop || !titleEl || !subtitleEl || !searchInput) return;

    activePickerConfig = config;
    if (config.trigger) document.getElementById(config.trigger)?.setAttribute("aria-expanded","true");
    titleEl.textContent = config.title || "اختر من القائمة";
    subtitleEl.textContent = config.subtitle || "";
    subtitleEl.hidden = !config.subtitle;
    searchInput.value = "";
    searchInput.placeholder = config.searchPlaceholder || "ابحث…";
    renderPickerSheetOptions("");
    backdrop.hidden = false;
    document.body.style.overflow = "hidden";
    window.setTimeout(() => {
      const selectedEl = backdrop.querySelector(".picker-option.is-selected");
      selectedEl?.scrollIntoView({ block: "center", behavior: "auto" });
    }, 40);
  }

  document.querySelector("#picker-sheet-close")?.addEventListener("click", closePickerSheet);
  document.querySelector("#picker-sheet-backdrop")?.addEventListener("click", (event) => {
    if (event.target.id === "picker-sheet-backdrop") closePickerSheet();
  });
  document.querySelector("#picker-sheet-search")?.addEventListener("input", (event) => {
    renderPickerSheetOptions(event.target.value);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closePickerSheet();
      closeInfoSheet();
    }
  });

  const PLAY_STORE_URL = "https://play.google.com/store/apps/details?id=com.ma3arasool.app";
  async function showPublishedListing() {
    if (await nativeBridge.openPlayStoreRate()) return;
    if (nativeBridge.isAvailable()) {
      showToast("تعذّر فتح المتجر. تأكّد من وجود Google Play أو متصفّح.");
    } else window.open(PLAY_STORE_URL, "_blank", "noopener");
  }
  const SUPPORT_PRODUCTS = [
    "support_tier_50", "support_tier_100", "support_tier_250",
    "support_tier_500", "support_tier_1000", "support_tier_2000",
  ];
  const supportPrices = new Map();
  let selectedProduct = "";
  let checkoutProduct = "";
  let supportTimer;
  const supportMessages = {
    purchased: "تم دعم التطبيق بنجاح عبر Google Play. جزاك الله خيرًا.",
    pending: "الدفع معلّق لدى Google Play. انتظر التأكيد ولا تكرّر الدفع.",
    processing: "جارٍ تأكيد المساهمة مع Google Play. لا تكرّر الدفع.",
    retrying_owned: "لديك عملية سابقة قيد المراجعة. لا تكرّر الدفع.",
    canceled: "أُلغيت العملية. لم يتم الدفع.",
    price_changed: "تغيّر السعر. راجع المبلغ الجديد قبل المتابعة.",
    product_not_configured: "مبالغ الدعم غير متاحة حاليًا في متجر Google Play.",
    network_error: "تعذّر الاتصال بالمتجر. تحقّق من الإنترنت وحاول مرة أخرى.",
    billing_unavailable: "الدفع غير متاح على هذا الجهاز حاليًا. تأكّد من تسجيل الدخول إلى Google Play.",
    error: "تعذّر إتمام العملية. راجع حالة الطلب في Google Play.",
  };

  function paintSupport(message, loading = false) {
    const grid = document.querySelector("#support-amounts-grid");
    const next = document.querySelector("#support-continue-btn");
    if (!grid || !next) return;
    const busy = Boolean(checkoutProduct);
    grid.replaceChildren();
    for (const id of SUPPORT_PRODUCTS) {
      if (!supportPrices.has(id)) continue;
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.supportTier = id;
      button.className = "support-tier-btn";
      button.textContent = supportPrices.get(id);
      button.setAttribute("aria-pressed", String(id === selectedProduct));
      button.disabled = busy;
      grid.append(button);
    }
    const noPrices = !busy && !loading && !supportPrices.size;
    const offerStore = false && [supportMessages.product_not_configured,
      supportMessages.billing_unavailable, supportMessages.network_error].includes(message);
    document.querySelector("#support-store-btn").hidden = !offerStore;
    next.classList.toggle("button-olive", !offerStore);
    next.classList.toggle("button-outline", offerStore);
    document.querySelector("#support-tier-note").textContent = offerStore && message === supportMessages.product_not_configured
      ? "تعذّر تحميل مبالغ الدعم. تأكّد من اتصالك بالمتجر ثم أعد المحاولة." : message;
    next.disabled = busy || loading || (supportPrices.size > 0 && !selectedProduct);
    if (loading) next.textContent = "جارٍ تحميل الأسعار…";
    else if (busy) next.textContent = "جارٍ فتح Google Play…";
    else if (!supportPrices.size) next.textContent = "إعادة المحاولة";
    else next.textContent = selectedProduct
      ? `المتابعة عبر Google Play · ${supportPrices.get(selectedProduct)}`
      : "المتابعة عبر Google Play";
  }

  function loadSupportPrices() {
    window.clearTimeout(supportTimer);
    selectedProduct = "";
    supportPrices.clear();
    paintSupport("نطلب الأسعار بعملتك من Google Play.", true);
    if (!nativeBridge.querySupportProducts()) {
      paintSupport(supportMessages.billing_unavailable);
      return;
    }
    supportTimer = window.setTimeout(() => {
      nativeBridge.cancelSupportPreparation();
      paintSupport(supportMessages.network_error);
    }, 15000);
  }

  window.__onAndroidBillingProducts = (msg) => {
    window.clearTimeout(supportTimer);
    supportPrices.clear();
    if (msg?.ready && Array.isArray(msg.products)) {
      for (const product of msg.products) {
        if (SUPPORT_PRODUCTS.includes(product?.productId) && typeof product.formattedPrice === "string"
            && product.formattedPrice.trim()) {
          supportPrices.set(product.productId, product.formattedPrice);
        }
      }
    }
    if (!supportPrices.has(selectedProduct)) selectedProduct = "";
    paintSupport(supportPrices.size
      ? (checkoutProduct ? "راجع المبلغ في نافذة Google Play قبل تأكيد الدفع." : "اختر المبلغ المناسب لك.")
      : supportMessages[msg?.error] || supportMessages.product_not_configured);
  };

  window.__onAndroidBillingResult = (msg) => {
    const status = msg?.status;
    const message = supportMessages[status] || supportMessages.error;
    if (status === "purchased") showToast(message);
    if (checkoutProduct && msg?.productId && checkoutProduct !== msg.productId) return;
    window.clearTimeout(supportTimer);
    checkoutProduct = "";
    if (status !== "canceled") selectedProduct = "";
    if (["processing", "pending", "retrying_owned"].includes(status)) {
      supportPrices.delete(msg?.productId);
    }
    paintSupport(message);
  };


  let selectedSuggestionKind = "اقتراح ميزة جديدة";

  function closeInfoSheet() {
    const backdrop = document.querySelector("#info-sheet-backdrop");
    if (!backdrop || backdrop.hidden) return;
    if (backdrop.querySelector("#support-continue-btn")) {
      window.clearTimeout(supportTimer);
      nativeBridge.cancelSupportPreparation();
      checkoutProduct = "";
    }
    backdrop.hidden = true;
    document.body.style.overflow = "";
  }

  async function shareApplication() {
    const shareTitle = "تطبيق مع الرسول ﷺ";
    const shareText = "أنصحك بتطبيق «مع الرسول ﷺ» — رفيق يومي للذكر، والمصحف الشريف، ومواقيت الصلاة، والسيرة النبوية، ويوميات الخير:\nhttps://play.google.com/store/apps/details?id=com.ma3arasool.app";
    if (nativeBridge.isAvailable()) {
      nativeBridge.shareText(shareTitle, shareText);
      return;
    }
    try {
      if (navigator.share) {
        await navigator.share({ title: shareTitle, text: shareText });
        return;
      }
      await navigator.clipboard.writeText(shareText);
      showToast("نُسخت رسالة مشاركة التطبيق");
    } catch {
      showToast("تعذّرت مشاركة التطبيق حاليًا.");
    }
  }

  function renderInfoSheetContent(kind) {
    const titleEl = document.querySelector("#info-sheet-title");
    const bodyEl = document.querySelector("#info-sheet-body");
    if (!titleEl || !bodyEl) return;

    if (kind === "support") {
      titleEl.textContent = "دعم التطبيق";
      const android = nativeBridge.isAvailable();
      bodyEl.innerHTML = `
        <div class="info-hero">
          <img class="info-hero-logo" src="./assets/app-icon-192.png" alt="" />
          <h4>ساهم في تطوير «مع الرسول ﷺ»</h4>
          <p>دعمك اختياري ويساعدنا على تطوير التطبيق وإضافة محتوى نافع جديد، مع بقاء جميع مزايا التطبيق مجانية بالكامل للجميع.</p>
        </div>
        ${android ? `
        <div class="info-panel">
          <h5>مساهمة لمرة واحدة</h5>
          <div class="support-amounts-grid" id="support-amounts-grid" role="group" aria-label="مبلغ الدعم"></div>
          <p class="support-note" id="support-tier-note" role="status" aria-live="polite"></p>
        </div>
        <button class="button button-olive" type="button" id="support-store-btn" hidden>عرض التطبيق على Google Play</button>
        <button class="button button-olive" type="button" id="support-continue-btn" disabled>جارٍ تحميل الأسعار…</button>
        <p class="support-note">يتم الدفع عبر Google Play مرة واحدة فقط، بدون اشتراك أو تجديد تلقائي.</p>`
        : `<p class="support-note">الدعم متاح من داخل تطبيق أندرويد.</p>
          <a class="button button-olive" href="${PLAY_STORE_URL}" target="_blank" rel="noopener">عرض التطبيق على Google Play</a>`}
        <button class="button button-outline" type="button" id="support-email-btn">استفسار عن الدعم</button>
      `;
      bodyEl.querySelector("#support-amounts-grid")?.addEventListener("click", (event) => {
        const id = event.target.closest("[data-support-tier]")?.dataset.supportTier;
        if (checkoutProduct || !supportPrices.has(id)) return;
        selectedProduct = id;
        paintSupport("راجع المبلغ في نافذة Google Play قبل تأكيد الدفع.");
        bodyEl.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
      });
      bodyEl.querySelector("#support-continue-btn")?.addEventListener("click", () => {
        if (checkoutProduct) return;
        if (!supportPrices.size) return loadSupportPrices();
        if (!supportPrices.has(selectedProduct)) return;
        checkoutProduct = selectedProduct;
        paintSupport("جارٍ مراجعة السعر مع Google Play…");
        if (!nativeBridge.launchSupportPurchase(selectedProduct)) {
          window.__onAndroidBillingResult({ status: "billing_unavailable" });
        }
      });
      bodyEl.querySelector("#support-store-btn")?.addEventListener("click", showPublishedListing);
      bodyEl.querySelector("#support-email-btn")?.addEventListener("click", async () => {
        const subject = "استفسار عن دعم تطبيق مع الرسول ﷺ";
        const body = "السلام عليكم، لديّ استفسار عن دعم التطبيق عبر Google Play.";
        const sentMail = await nativeBridge.sendSuggestionEmail(SUPPORT_EMAIL, subject, body);
        if (!sentMail) {
          window.open(`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`, "_blank", "noopener");
        }
      });
      if (android) loadSupportPrices();
      return;
    }

    if (kind === "about") {
      titleEl.textContent = "عن التطبيق";
      bodyEl.innerHTML = `
        <div class="info-hero">
          <img class="info-hero-logo" src="./assets/app-icon-192.png" alt="" />
          <h4>مع الرسول ﷺ</h4>
          <span class="info-hero-motto">اسمه كفعله: لنكون مع الرسول ﷺ كل يوم</span>
          <p>فكرة تطبيق «مع الرسول ﷺ» نابعة من اسمه؛ ليست مجرد نصوص تُقرأ في وقتٍ عابر، بل صحبةٌ يوميةٌ تعيش بها ومعها كأنك مع النبي ﷺ في يومك كلّه — تستحضر عاداته، وتسمع كلامه، وتتأمل مواقفه، وتسير على هديه وسنته وسيرته العطرة في خطواتٍ عمليةٍ قريبةٍ لقلبك.</p>
        </div>
        <div class="info-panel">
          <h5>✨ كيف تكون «مع الرسول ﷺ» كل يوم؟</h5>
          <ul class="about-features-list">
            <li><strong>عاداته وهديه في الصلاة:</strong> متابعة الصلوات الخمس، ومواقيت الصلاة الدقيقة حسب موقعك أو مدينتك مع عدّاد شاشة القفل و٢٠ أذانًا بدون إنترنت.</li>
            <li><strong>كلامه ﷺ ووصاياه:</strong> حديثٌ صحيحٌ متجدد كل يوم مع إمكانية القراءة والاستزادة من صحيح البخاري ومسلم، ومشاركة الكلمة الطيبة بضغطة واحدة.</li>
            <li><strong>سيرته ومواقفه ﷺ:</strong> سلاسل السيرة النبوية الصوتية والمرئية وكتب السيرة الموثوقة، مع حفظ موضع توقفك وتذكيرٍ لطيف لاستكمال الصحبة عند الانقطاع.</li>
            <li><strong>هديه مع القرآن والذكر والدعاء:</strong> المصحف الشريف كاملًا بالرسم العثماني (٦٠٤ صفحات)، وأذكار الصباح والمساء وحصن المسلم، و٤٣ دعاءً قرآنيًا، وسبحة رقمية تعينك على دوام الذكر.</li>
            <li><strong>الاقتداء بسنته وأخلاقه في يومك:</strong> ركن «يومياتي» لتثبيت خُطوة أخلاقية يومية من هديه ﷺ، وتدوين الامتنان، ومتابعة أثر قربك يومًا بعد يوم.</li>
          </ul>
        </div>
        <div class="about-goal-box">🎯 رسالتنا: أن يكون «مع الرسول ﷺ» اسمه كفعله؛ رفيقًا يصاحبك في ساعات يومك، ويُحيي فيك سنته وكلامه وهديه ومواقفه وسيرته لتنعم بسكينة الاقتداء بحبيبك ﷺ.</div>
        <p class="support-note">التسجيلات الصوتية للأذان من أرشيف Internet Archive (CC BY-NC-ND 4.0) وWikimedia Commons.</p>
        <div class="info-actions-row">
          <button class="button button-olive" type="button" id="about-go-suggest">تقديم اقتراح</button>
          <button class="button button-outline" type="button" id="about-go-rate">قيّم التطبيق</button>
        </div>
      `;
      bodyEl.querySelector("#about-go-suggest")?.addEventListener("click", () => renderInfoSheetContent("suggestion"));
      bodyEl.querySelector("#about-go-rate")?.addEventListener("click", () => renderInfoSheetContent("rate"));
      return;
    }

    if (kind === "rate") {
      titleEl.textContent = "تقييم التطبيق";
      let selectedStarRating = 0;
      bodyEl.innerHTML = `
        <div class="info-hero">
          <img class="info-hero-logo" src="./assets/app-icon-192.png" alt="" />
          <h4>ما تقييمك لتطبيق «مع الرسول ﷺ»؟</h4>
          <p>اختر عدد النجوم في Google Play لنشر تقييمك.</p>
        </div>
        <div class="info-panel">
          <div class="rate-stars" id="rate-stars-group" role="group" aria-label="اختر عدد النجوم">
            ${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="rate-star-btn${n <= selectedStarRating ? " is-active" : ""}" aria-pressed="false" data-star="${n}" aria-label="${formatNumber(n)} نجوم">★</button>`).join("")}
          </div>
          <p class="support-note" id="rate-feedback-copy" role="status">اختيارك هنا للمعاينة فقط.</p>
        </div>
        <button class="button button-olive" type="button" id="rate-store-btn">تقييم على Google Play</button>
        <button class="button button-outline" type="button" id="rate-feedback-btn">أو أرسل لنا ملاحظتك مباشرة</button>
      `;
      bodyEl.querySelector("#rate-stars-group")?.addEventListener("click", (e) => {
        const starBtn = e.target.closest("[data-star]");
        if (!starBtn) return;
        selectedStarRating = Number(starBtn.dataset.star);
        bodyEl.querySelectorAll("[data-star]").forEach(el => {
          el.classList.toggle("is-active", Number(el.dataset.star) <= selectedStarRating);
          el.setAttribute("aria-pressed", String(el === starBtn));
        });
        bodyEl.querySelector("#rate-feedback-copy").textContent = "اختيارك هنا لا ينتقل تلقائيًا إلى المتجر."; 
      });
      bodyEl.querySelector("#rate-store-btn")?.addEventListener("click", showPublishedListing);
      bodyEl.querySelector("#rate-feedback-btn")?.addEventListener("click", () => renderInfoSheetContent("suggestion"));
      return;
    }

    if (kind === "suggestion") {
      titleEl.textContent = "تقديم اقتراح / تواصل معنا";
      const types = ["اقتراح ميزة جديدة", "تحسين في الواجهة", "ملاحظة أو خطأ", "رسالة شكر"];
      bodyEl.innerHTML = `
        <div class="info-hero">
          <h4>نسعد بسماع رأيك واقتراحك</h4>
          <p>كل فكرة أو ملاحظة تكتبها تساعدنا على جعل «مع الرسول ﷺ» أفضل وأكثر نفعًا لك وللجميع.</p>
        </div>
        <form class="suggestion-form" id="suggestion-form">
          <div class="suggestion-pills" id="suggestion-type-pills">
            ${types.map((t) => `<button type="button" class="suggestion-pill${t === selectedSuggestionKind ? " is-active" : ""}" data-suggest-type="${t}">${t}</button>`).join("")}
          </div>
          <label class="sr-only" for="suggestion-message-input">نص الاقتراح</label>
          <textarea id="suggestion-message-input" rows="5" maxlength="800" placeholder="اكتب اقتراحك أو الملاحظة التي تود إضافتها هنا…"></textarea>
          <button class="button button-olive" type="submit">إرسال إلى البريد (${SUPPORT_EMAIL})</button>
          <p class="support-note" id="suggestion-status-note">يُفتح تطبيق البريد (Gmail) لإرسال رسالتك إلى <strong>${SUPPORT_EMAIL}</strong> أو نسخها.</p>
        </form>
      `;
      bodyEl.querySelector("#suggestion-type-pills")?.addEventListener("click", (e) => {
        const pill = e.target.closest("[data-suggest-type]");
        if (!pill) return;
        selectedSuggestionKind = pill.dataset.suggestType;
        bodyEl.querySelectorAll("[data-suggest-type]").forEach((el) => {
          el.classList.toggle("is-active", el.dataset.suggestType === selectedSuggestionKind);
        });
      });
      bodyEl.querySelector("#suggestion-form")?.addEventListener("submit", async (e) => {
        e.preventDefault();
        const msgInput = bodyEl.querySelector("#suggestion-message-input");
        const msg = (msgInput?.value || "").trim();
        if (!msg) {
          showToast("اكتب اقتراحك أولًا من فضلك.");
          return;
        }
        const subject = `تطبيق مع الرسول ﷺ — ${selectedSuggestionKind}`;
        const sentMail = await nativeBridge.sendSuggestionEmail(SUPPORT_EMAIL, subject, msg);
        if (!sentMail) {
          window.open(`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(msg)}`, "_blank", "noopener");
          try { await navigator.clipboard.writeText(`${SUPPORT_EMAIL}\n${subject}\n\n${msg}`); } catch {}
        }
        data.preferences.lastSuggestionAt = Date.now();
        save();
        const noteEl = bodyEl.querySelector("#suggestion-status-note");
        if (noteEl) noteEl.textContent = `جزاك الله خيرًا! تم فتح البريد للإرسال إلى ${SUPPORT_EMAIL}.`;
        showToast(`جاري فتح البريد لإرسال رسالتك إلى ${SUPPORT_EMAIL}`);
      });
      return;
    }

    if (kind === "privacy") {
      titleEl.textContent = "سياسة الخصوصية";
      bodyEl.innerHTML = `
        <div class="info-hero">
          <h4>خصوصيتك أمانة</h4>
          <p>صُمّم تطبيق «مع الرسول ﷺ» ليعمل باحترام كامل لخصوصيتك وهدوء وقتك.</p>
        </div>
        <div class="info-panel">
          <h5>كيف تُحفظ بياناتك؟</h5>
          <ul class="about-features-list">
            <li>تُحفظ صلواتك وأذكارك ويومياتك وعلامة المصحف محليًا على جهازك فقط ولا تُرفع لأي خادم.</li>
            <li>إذن الموقع الجغرافي (GPS) يُستخدم فقط لحساب مواقيت الصلاة على جهازك ولا يتم تتبعه أو مشاركته.</li>
            <li>يعرض التطبيق إعلانات بانر غير مخصّصة ومقيّدة بالتصنيف العائلي العام (G) عبر Google AdMob في الشاشات العامة فقط بعيدًا عن المصحف والأذكار والصلاة، بدون استخدام معرّف الإعلانات (AD_ID) أو التتبع التسويقي.</li>
            <li>عند دعم التطبيق يتولّى Google Play معالجة الدفع. يتحقّق التطبيق من حالة المساهمة ولا يحفظ بيانات بطاقتك.</li>
            <li>للتشغيل داخل السيرة النبوية يتم فتح قوائم YouTube المضمّنة فقط عند اختيارك تشغيل درس.</li>
          </ul>
        </div>
      `;
    }
  }

  function openInfoSheet(kind) {
    const backdrop = document.querySelector("#info-sheet-backdrop");
    if (!backdrop) return;
    renderInfoSheetContent(kind);
    backdrop.hidden = false;
    document.body.style.overflow = "hidden";
    backdrop.querySelector(".info-sheet-body")?.scrollTo({ top: 0 });
  }

  document.querySelector("#info-sheet-close")?.addEventListener("click", closeInfoSheet);
  document.querySelector("#info-sheet-backdrop")?.addEventListener("click", (event) => {
    if (event.target.id === "info-sheet-backdrop") closeInfoSheet();
  });
  document.querySelectorAll("[data-open-info]").forEach((btn) => {
    btn.addEventListener("click", () => openInfoSheet(btn.dataset.openInfo));
  });
  document.querySelector("#share-app-btn")?.addEventListener("click", shareApplication);

  function selectManualCity(cityId) {
    const city = MANUAL_CITIES.find((item) => item.id === cityId);
    if (!city) return;
    applyPrayerLocation({ latitude: city.latitude, longitude: city.longitude, cityId: city.id, label: city.name }, `المدينة المختارة: ${city.name}`);
    confirmLocation("تحدّثت المواقيت حسب توقيت " + city.name);
  }

  function selectAdhanById(adhanId) {
    const entry = findAdhanEntry(adhanId);
    setAdhanAudio(entry);
    updateAdhanStatus("");
  }

  document.querySelector("#city-picker-trigger")?.addEventListener("click", () => {
    const selectedCityId = document.querySelector("#city-select")?.value || prayerLocation?.cityId || "";
    openPickerSheet({
      trigger: "city-picker-trigger",
      title: "اختر مدينتك",
      subtitle: "اختر من المدن لحساب مواقيت الصلاة بدقة أو استخدم GPS",
      searchPlaceholder: "ابحث باسم المدينة أو الدولة…",
      selectedValue: selectedCityId,
      groups: [
        {
          label: `المدن العربية والإسلامية (${formatNumber(MANUAL_CITIES.length)})`,
          options: MANUAL_CITIES.map((city) => {
            const parts = city.name.split(/\s*—\s*/);
            return {
              value: city.id,
              title: parts[0] || city.name,
              subtitle: parts[1] || "",
            };
          }),
        },
      ],
      onSelect: selectManualCity,
    });
  });

  document.querySelector("#adhan-picker-trigger")?.addEventListener("click", () => {
    const selectedId = document.querySelector("#adhan-select")?.value || data.preferences.adhanId || "mishary-afasy";
    const builtinList = builtinAdhans.length
      ? builtinAdhans
      : [{ id: "builtin", name: "أذان هادئ مدمج", place: "الصوت الافتراضي", src: BUILTIN_ADHAN, source: "أذان هادئ مدمج" }];
    const groups = [
      {
        label: `أذانات مضمّنة (${formatNumber(builtinList.length)})`,
        options: builtinList.map((entry, idx) => ({
          value: entry.id,
          title: `${formatNumber(idx + 1)} · ${entry.name}`,
          subtitle: entry.place || "",
        })),
      },
    ];
    if (customAdhanEntries.length) {
      groups.push({
        label: `أصواتك المحفوظة (${formatNumber(customAdhanEntries.length)})`,
        options: customAdhanEntries.map((entry, idx) => ({
          value: entry.id,
          title: `${formatNumber(idx + 1)} · ${entry.name}`,
          subtitle: "ملف صوتي من جهازك",
        })),
      });
    }
    openPickerSheet({
      trigger: "adhan-picker-trigger",
      title: "اختر صوت المؤذن",
      subtitle: "يمكنك المعاينة مباشرة أو التبديل بين الأصوات المضمّنة وملفاتك",
      searchPlaceholder: "ابحث باسم الشيخ أو المسجد…",
      selectedValue: selectedId,
      groups,
      onSelect: selectAdhanById,
    });
  });

  document.querySelector("#city-select").addEventListener("change", (event) => {
    selectManualCity(event.target.value);
  });

  document.querySelector("#adhan-select").addEventListener("change", (event) => {
    selectAdhanById(event.target.value);
  });

  document.querySelector("#adhan-reset").addEventListener("click", async () => {
    const selectedId = document.querySelector("#adhan-select").value;
    const entry = customAdhanEntries.find((item) => item.id === selectedId);
    if (!entry) return;
    try {
      await removeCustomAdhan(entry.id);
      customAdhanEntries = customAdhanEntries.filter((item) => item.id !== entry.id);
      const next = customAdhanEntries[0] || null;
      setAdhanAudio(next);
      updateAdhanStatus(next ? `تمت إزالة الصوت. الصوت المحدد الآن: ${next.name}.` : "الأذان الافتراضي جاهز للمعاينة.");
      showToast("تمت إزالة الصوت المحدد");
    } catch {
      showToast("تعذّر إزالة الصوت المحفوظ.");
    }
  });

  const adhanAudioEl = document.querySelector("#adhan-audio");
  const adhanPlayBtnEl = document.querySelector("#adhan-play-btn");
  const adhanSeekEl = document.querySelector("#adhan-seek");
  const adhanMuteBtnEl = document.querySelector("#adhan-mute-btn");

  window.__onAndroidAdhanPreviewState = (msg) => {
    if (!msg || typeof msg !== "object" || !nativeAdhanState.active) return;
    if (msg.assetPath && nativeAdhanState.assetPath && msg.assetPath !== nativeAdhanState.assetPath) return;
    nativeAdhanState.playing = Boolean(msg.playing);
    nativeAdhanState.muted = Boolean(msg.muted);
    nativeAdhanState.currentSec = Math.max(0, (Number(msg.currentMs) || 0) / 1000);
    nativeAdhanState.durationSec = Math.max(0, (Number(msg.durationMs) || 0) / 1000);
    if (pendingAdhanSeekRatio !== null && nativeAdhanState.durationSec > 0) {
      const r = pendingAdhanSeekRatio;
      pendingAdhanSeekRatio = null;
      applyAdhanSeekRatio(r);
      return;
    }
    syncAdhanPlayerUi();
    if (msg.playing) {
      updateAdhanStatus("");
    } else if (msg.error) {
      updateAdhanStatus("تعذّر تشغيل الصوت. جرّب صوتًا آخر.");
    }
  };

  adhanPlayBtnEl?.addEventListener("click", () => {
    if (nativeAdhanState.active) {
      if (nativeAdhanState.playing) {
        nativeAdhanState.playing = false;
        nativeBridge.adhanPreviewPause();
        syncAdhanPlayerUi();
      } else {
        nativeBridge.adhanPreviewPlay(nativeAdhanState.assetPath, -1, nativeAdhanState.muted);
      }
      return;
    }
    if (!adhanAudioEl) return;
    if (adhanAudioEl.paused || adhanAudioEl.ended) {
      const startPlay = () => adhanAudioEl.play().catch(() => {
        syncAdhanPlayerUi();
        updateAdhanStatus("تعذّر تشغيل الصوت. جرّب صوتًا آخر.");
      });
      if (adhanAudioEl.currentTime < 0.05) {
        warmAudioHardwareOnce().then(startPlay);
      } else {
        startPlay();
      }
    } else {
      adhanAudioEl.pause();
    }
  });

  adhanMuteBtnEl?.addEventListener("click", () => {
    if (nativeAdhanState.active) {
      nativeAdhanState.muted = !nativeAdhanState.muted;
      nativeBridge.adhanPreviewMute(nativeAdhanState.muted);
      syncAdhanPlayerUi();
      return;
    }
    if (!adhanAudioEl) return;
    adhanAudioEl.muted = !adhanAudioEl.muted;
    syncAdhanPlayerUi();
  });

  function applyAdhanSeekRatio(ratio, autoStart = false) {
    const clamped = Math.max(0, Math.min(1, ratio));
    if (nativeAdhanState.active) {
      if (nativeAdhanState.durationSec > 0) {
        pendingAdhanSeekRatio = null;
        const targetSec = clamped * nativeAdhanState.durationSec;
        const targetMs = Math.round(targetSec * 1000);
        nativeAdhanState.currentSec = targetSec;
        const curEl = document.querySelector("#adhan-time-current");
        if (curEl) curEl.textContent = formatAudioClock(targetSec);
        nativeBridge.adhanPreviewSeek(nativeAdhanState.assetPath, targetMs, nativeAdhanState.muted);
        if (autoStart && !nativeAdhanState.playing) {
          nativeBridge.adhanPreviewPlay(nativeAdhanState.assetPath, targetMs, nativeAdhanState.muted);
        }
        return;
      }
      pendingAdhanSeekRatio = clamped;
      nativeBridge.adhanPreviewLoad(nativeAdhanState.assetPath, nativeAdhanState.muted);
      return;
    }
    if (!adhanAudioEl) return;
    if (Number.isFinite(adhanAudioEl.duration) && adhanAudioEl.duration > 0) {
      pendingAdhanSeekRatio = null;
      const targetTime = clamped * adhanAudioEl.duration;
      try { adhanAudioEl.currentTime = targetTime; } catch {}
      const curEl = document.querySelector("#adhan-time-current");
      if (curEl) curEl.textContent = formatAudioClock(targetTime);
      if (autoStart && adhanAudioEl.paused) {
        adhanAudioEl.play().catch(() => {});
      }
      return;
    }
    pendingAdhanSeekRatio = clamped;
    try { adhanAudioEl.load(); } catch {}
  }

  adhanSeekEl?.addEventListener("pointerdown", () => { adhanSeeking = true; });
  adhanSeekEl?.addEventListener("touchstart", () => { adhanSeeking = true; }, { passive: true });
  adhanSeekEl?.addEventListener("pointerup", () => { adhanSeeking = false; });
  adhanSeekEl?.addEventListener("pointercancel", () => { adhanSeeking = false; });
  adhanSeekEl?.addEventListener("touchend", () => { adhanSeeking = false; }, { passive: true });
  adhanSeekEl?.addEventListener("touchcancel", () => { adhanSeeking = false; }, { passive: true });
  adhanSeekEl?.addEventListener("input", () => {
    if (!adhanSeekEl) return;
    const ratio = Math.max(0, Math.min(1, Number(adhanSeekEl.value) / 1000));
    adhanSeekEl.style.setProperty("--seek-pct", `${(ratio * 100).toFixed(2)}%`);
    const activeDur = nativeAdhanState.active
      ? nativeAdhanState.durationSec
      : (adhanAudioEl && Number.isFinite(adhanAudioEl.duration) ? adhanAudioEl.duration : 0);
    if (activeDur > 0) {
      const targetTime = ratio * activeDur;
      const curEl = document.querySelector("#adhan-time-current");
      if (curEl) curEl.textContent = formatAudioClock(targetTime);
    }
  });
  adhanSeekEl?.addEventListener("change", () => {
    adhanSeeking = false;
    if (adhanSeekEl) {
      const ratio = Math.max(0, Math.min(1, Number(adhanSeekEl.value) / 1000));
      applyAdhanSeekRatio(ratio);
    }
    syncAdhanPlayerUi();
  });

  adhanAudioEl?.addEventListener("loadedmetadata", () => {
    if (pendingAdhanSeekRatio !== null && Number.isFinite(adhanAudioEl.duration) && adhanAudioEl.duration > 0) {
      const r = pendingAdhanSeekRatio;
      pendingAdhanSeekRatio = null;
      applyAdhanSeekRatio(r);
    }
    syncAdhanPlayerUi();
  });
  adhanAudioEl?.addEventListener("durationchange", syncAdhanPlayerUi);
  adhanAudioEl?.addEventListener("timeupdate", syncAdhanPlayerUi);
  adhanAudioEl?.addEventListener("pause", syncAdhanPlayerUi);
  adhanAudioEl?.addEventListener("ended", syncAdhanPlayerUi);
  adhanAudioEl?.addEventListener("volumechange", syncAdhanPlayerUi);
  adhanAudioEl?.addEventListener("play", () => {
    syncAdhanPlayerUi();
    updateAdhanStatus("");
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") {
      saveSeerahProgress();
      return;
    }
    if (prayerLocation) calculatePrayerTimes();
  });

  window.addEventListener("beforeunload", saveSeerahProgress);

  document.querySelector("#book-file").addEventListener("change", async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".pdf") && file.type !== "application/pdf") {
      showToast("اختر ملف PDF من فضلك.");
      return;
    }
    if (file.size > 80 * 1024 * 1024) {
      showToast("حجم الملف أكبر من ٨٠ ميجابايت.");
      return;
    }
    const statusEl = document.querySelector("#book-status");
    if (statusEl) {
      statusEl.hidden = false;
      statusEl.textContent = "جارٍ حفظ الكتاب بشكل دائم على جهازك…";
    }
    try {
      const record = await storeBook(file);
      const entry = {
        id: record.id,
        dbKey: record.id,
        name: record.name,
        size: record.size,
        addedAt: record.addedAt,
        buffer: record.buffer,
      };
      customBooksEntries = [entry, ...customBooksEntries.filter((x) => x.id !== entry.id)];
      savedBookEntry = entry;
      const removeBtn = document.querySelector("#remove-book");
      if (removeBtn) removeBtn.hidden = false;
      renderBookShelf();
      if (statusEl) statusEl.textContent = `تم حفظ «${record.name}» دائمًا في مكتبتك.`;
      showBook(entry);
      showToast("حُفظ الكتاب في مكتبتك بشكل دائم");
    } catch {
      if (statusEl) statusEl.textContent = "تعذّر حفظ الملف. قد تكون مساحة التخزين على الجهاز غير كافية.";
      showToast("تعذّر حفظ الكتاب على هذا الجهاز.");
    }
  });

  document.querySelector("#mushaf-drawer-search")?.addEventListener("input", (event) => {
    renderMushafDrawerList(event.target.value);
  });

  document.querySelector("#mushaf-full-search-input")?.addEventListener("input", (event) => {
    renderMushafFullSearch(event.target.value);
  });

  document.querySelector("#mushaf-settings-jump-form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    const input = document.querySelector("#mushaf-page-input");
    const target = Math.max(1, Math.min(604, Number.parseInt(input?.value || "1", 10) || 1));
    const bd = document.querySelector("#mushaf-settings-backdrop");
    if (bd) bd.hidden = true;
    openMushafPage(target, { direction: 0, showBars: false });
  });

  document.querySelector("#mushaf-note-form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!activeAyahSheetTarget) return;
    const text = (document.querySelector("#mushaf-note-input")?.value || "").trim();
    const key = `${activeAyahSheetTarget.surahId}:${activeAyahSheetTarget.ayahId}`;
    const notes = getMushafNotes();
    if (text) {
      notes[key] = {
        surahId: activeAyahSheetTarget.surahId,
        surahName: activeAyahSheetTarget.surahName,
        ayahId: activeAyahSheetTarget.ayahId,
        page: activeAyahSheetTarget.page,
        text,
        updatedAt: Date.now(),
      };
      showToast("تم حفظ ملاحظتك على الآية");
    } else {
      delete notes[key];
      showToast("تم حذف الملاحظة");
    }
    save();
    renderMushafStage(0);
    const bd = document.querySelector("#mushaf-ayah-backdrop");
    if (bd) bd.hidden = true;
  });


  document.querySelector("#mushaf-page-slider")?.addEventListener("change", (event) => {
    const target = Math.max(1, Math.min(604, Number.parseInt(event.target.value, 10) || 1));
    openMushafPage(target, { keepScroll: true, showBars: true });
  });

  const mushafStageEl = document.querySelector("#mushaf-stage");
  let mushafTouchStartX = null;
  let mushafTouchStartY = null;
  let mushafTouchStartTime = 0;
  let mushafTouchLockedAxis = null;
  let mushafDragPageEl = null;
  let mushafJustSwipedUntil = 0;
  // One stationary pointer selects a verse. Taps and drags stay with the reader.
  const verseTarget="#mushaf-stage .quran-ayah[data-surah-id][data-ayah-num]";
  let pendingVerse=null, heldPointer=null, ignoreReleaseUntil=0;
  function cancelVerseHold(){
    if(!pendingVerse)return;
    clearTimeout(pendingVerse.timeout);
    pendingVerse=null;
  }
  document.addEventListener("pointerdown",event=>{
    const additional=!!pendingVerse || !event.isPrimary;
    cancelVerseHold();
    if(additional || event.button!==0)return;
    ignoreReleaseUntil=0;
    heldPointer=null;
    const verse=event.target.closest(verseTarget);
    if(!verse)return;
    const {pointerId,clientX:x,clientY:y}=event;
    const request=pageRequest;
    const timeout=setTimeout(()=>{
      pendingVerse=null;
      if(request!==pageRequest || !verse.isConnected || document.hidden ||
         !verse.closest("#screen-quran.active") || !verse.getClientRects().length ||
         !document.getElementById("mushaf-ayah-backdrop").hidden)return;
      heldPointer=pointerId;
      mushafTouchStartX=null;
      resetMushafDrag(false);
      const {surahId,ayahNum,mushafPage}=verse.dataset;
      openMushafAyahSheet(Number(surahId),Number(ayahNum),Number(mushafPage)||activeMushafPage);
    },500);
    pendingVerse={pointerId,x,y,timeout};
  },true);
  document.addEventListener("pointermove",e=>{
    if(!pendingVerse || pendingVerse.pointerId!==e.pointerId)return;
    if(Math.hypot(e.clientX-pendingVerse.x,e.clientY-pendingVerse.y)>=8)cancelVerseHold();
  },{capture:true,passive:true});
  function releaseVerse(e){
    if(pendingVerse?.pointerId===e.pointerId)cancelVerseHold();
    if(heldPointer===e.pointerId){
      heldPointer=null;
      ignoreReleaseUntil=performance.now()+450;
    }
  }
  document.addEventListener("pointerup",releaseVerse,true);
  document.addEventListener("pointercancel",releaseVerse,true);
  window.addEventListener("blur",cancelVerseHold);
  document.addEventListener("visibilitychange",cancelVerseHold);
  document.addEventListener("scroll",cancelVerseHold,{capture:true,passive:true});
  mushafStageEl?.addEventListener("contextmenu",e=>{
    if(e.target.closest(verseTarget))e.preventDefault();
  });
  // Some WebViews send a click to the newly opened sheet when the finger lifts.
  document.addEventListener("click",e=>{
    if(e.detail && (heldPointer!==null || performance.now()<ignoreReleaseUntil)){
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  },true);


  // The live QCF sheets stay upright. Only paper edges, shadow and translation move.
  const reduceTurn = window.matchMedia("(prefers-reduced-motion: reduce)");
  const canTurn = () => !reduceTurn.matches && typeof Element.prototype.animate === "function";
  let underSheet = null, stopTurn = null, dragOffset = 0, dragWidth = 1;
  const sheetX = px => "translate3d(" + px + "px,0,0)";
  function removePreview() {
    underSheet?.remove();
    underSheet = null;
  }
  function clearSheetStyle(page) {
    page.classList.remove("turn-front", "turn-back", "turn-left", "turn-right");
    page.style.removeProperty("transform");
    page.removeAttribute("aria-hidden");
    page.removeAttribute("inert");
  }
  function prepareSheet(slot) {
    return buildSingleMushafPageEl(slot, "mushaf-page-single", "صفحة " + formatNumber(slot.page));
  }
  function setBackgroundSheet(page) {
    page.setAttribute("aria-hidden", "true");
    page.setAttribute("inert", "");
    page.classList.add("turn-back");
  }
  function setPaperEdge(page, sign) {
    page.classList.add("turn-front");
    page.classList.toggle("turn-right", sign > 0);
    page.classList.toggle("turn-left", sign < 0);
  }
  function finishMotion(front, behind, endX, duration, cleanup) {
    const options = {duration, easing:"cubic-bezier(.22,.64,.25,1)", fill:"both"};
    const shift = (el, end) => el.animate([
      {transform:el.style.transform || sheetX(0)}, {transform:sheetX(end)}
    ],options);
    const exit = shift(front, endX);
    const enter = behind && shift(behind, 0);
    const done = () => {
      if (stopTurn !== done) return;
      stopTurn = null;
      exit.onfinish = exit.oncancel = null;
      exit.cancel();
      enter?.cancel();
      cleanup();
    };
    stopTurn = done;
    exit.onfinish = exit.oncancel = done;
  }
  function mountMushafSheet(stage, slot, direction) {
    stopTurn?.();
    const old = stage.querySelector(".mushaf-page");
    const sign = Math.sign(direction);
    const turn = old && sign && canTurn() && slot.page - Number(old.dataset.mushafPage) === sign;
    const reuse = turn && Number(underSheet?.dataset.mushafPage) === slot.page;
    const page = reuse ? underSheet : prepareSheet(slot);
    const from = reuse ? dragOffset : 0;
    underSheet = mushafDragPageEl = mushafTouchStartX = mushafTouchLockedAxis = null;
    dragOffset = 0;
    if (reuse) clearSheetStyle(page);
    stage.replaceChildren(page);
    if (!reuse) fitMushafPageToViewport(page);
    if (!turn) return page;

    const width = page.offsetWidth;
    const remaining = Math.max(0, 1 - Math.abs(from) / Math.max(1, width));
    setBackgroundSheet(old);
    setPaperEdge(old, sign);
    stage.append(old);
    old.style.transform = sheetX(from);
    page.style.transform = sheetX(-sign * width * .065 * remaining);
    finishMotion(old, page, sign * (width + 42), Math.round(140 + 220 * remaining), () => {
      old.remove();
      clearSheetStyle(page);
    });
    return page;
  }
  function resetMushafDrag(animateBack = false) {
    const page = mushafDragPageEl;
    mushafDragPageEl = mushafTouchLockedAxis = mushafTouchStartX = null;
    const offset = dragOffset;
    dragOffset = 0;
    const reset = () => {
      if (page) clearSheetStyle(page);
      removePreview();
    };
    if (animateBack && page?.isConnected && offset && canTurn()) {
      finishMotion(page, null, 0, 165, reset);
    } else reset();
  }
  reduceTurn.addEventListener?.("change", () => {
    stopTurn?.();
    resetMushafDrag();
  });
  mushafStageEl?.addEventListener("touchstart", event => {
    stopTurn?.();
    resetMushafDrag();
    if (event.touches.length !== 1) return;
    mushafJustSwipedUntil = 0;
    mushafTouchStartX = event.touches[0].clientX;
    mushafTouchStartY = event.touches[0].clientY;
    mushafTouchStartTime = performance.now();
    mushafDragPageEl = mushafStageEl.querySelector(".mushaf-page");
    dragWidth = mushafDragPageEl?.offsetWidth || 1;
  }, {passive:true});
  mushafStageEl?.addEventListener("touchmove", event => {
    if (mushafTouchStartX === null || event.touches.length !== 1 || !mushafDragPageEl) return;
    const dx = event.touches[0].clientX - mushafTouchStartX;
    const dy = event.touches[0].clientY - mushafTouchStartY;
    if (!mushafTouchLockedAxis) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      mushafTouchLockedAxis = Math.abs(dx) >= Math.abs(dy)*1.1 ? "x" : "y";
    }
    if (mushafTouchLockedAxis !== "x") return;
    cancelVerseHold();
    if (!canTurn()) return;
    const sign = Math.sign(dx);
    const target = activeMushafPage + sign;
    if (underSheet && Number(underSheet.dataset.mushafPage) !== target) removePreview();
    if (!sign || target < 1 || target > 604 || !qcfReadyFonts.has(target)) {
      clearSheetStyle(mushafDragPageEl);
      dragOffset = 0;
      return;
    }
    if (!underSheet) {
      underSheet = prepareSheet(buildMushafPages(quranData)[target]);
      setBackgroundSheet(underSheet);
      setPaperEdge(mushafDragPageEl, sign);
      mushafStageEl.append(underSheet);
      fitMushafPageToViewport(underSheet);
    }
    dragOffset = sign * Math.min(dragWidth, Math.abs(dx)*.90);
    mushafDragPageEl.style.transform = sheetX(dragOffset);
    underSheet.style.transform = sheetX(-sign * (dragWidth-Math.abs(dragOffset))*.065);
  }, {passive:true});
  mushafStageEl?.addEventListener("touchcancel", () => resetMushafDrag(true), {passive:true});
  mushafStageEl?.addEventListener("touchend", event => {
    if (mushafTouchStartX === null || !event.changedTouches.length) return;
    const dx = event.changedTouches[0].clientX - mushafTouchStartX;
    const dy = event.changedTouches[0].clientY - mushafTouchStartY;
    const elapsed = Math.max(1, performance.now() - mushafTouchStartTime);
    if (Math.hypot(dx,dy) < 10 && !mushafTouchLockedAxis) return resetMushafDrag();
    mushafJustSwipedUntil = Date.now()+300;
    const horizontal = mushafTouchLockedAxis !== "y" && Math.abs(dx) > Math.abs(dy)*1.25;
    const delta = Math.sign(dx); // Arabic reading order. Rightward advances.
    const target = activeMushafPage + delta;
    if (horizontal && target >= 1 && target <= 604 &&
        (Math.abs(dx) >= 36 || (Math.abs(dx) >= 22 && Math.abs(dx)/elapsed >= .24))) {
      mushafTouchStartX = null;
      if (!underSheet || Number(underSheet.dataset.mushafPage) !== target) resetMushafDrag();
      stepMushafSpread(delta);
      return;
    }
    resetMushafDrag(true);
  }, {passive:true});

  // Widget Studio HSB Color Picker Sliders + Custom Wallpaper Photo Preview
  document.querySelector("#ws-hue-slider")?.addEventListener("input", (event) => {
    wsCurrentHsb.h = Number(event.target.value) || 0;
    syncColorPickerUi();
  });
  document.querySelector("#ws-sat-slider")?.addEventListener("input", (event) => {
    wsCurrentHsb.s = Number(event.target.value) || 0;
    syncColorPickerUi();
  });
  document.querySelector("#ws-bri-slider")?.addEventListener("input", (event) => {
    wsCurrentHsb.b = Number(event.target.value) || 0;
    syncColorPickerUi();
  });
  document.querySelector("#ws-custom-wallpaper-input")?.addEventListener("change", (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      wsCustomWallpaperUrl = String(reader.result || "");
      const stage = document.querySelector("#ws-preview-stage");
      if (stage && wsCustomWallpaperUrl) {
        stage.style.backgroundImage = `url("${wsCustomWallpaperUrl}")`;
      }
    };
    reader.readAsDataURL(file);
  });

  document.querySelector("#dhikr-search").addEventListener("input", (event) => {
    chapterPage = 0; renderDhikrCatalog(event.target.value);
  });

  document.querySelector("#book-page-input").addEventListener("change", (event) => {
    if (!bookPdfDocument) return;
    const target = Math.max(1, Math.min(bookPdfDocument.numPages, Number.parseInt(event.target.value, 10) || 1));
    renderBookPage(target, target >= bookRequestedPage ? 1 : -1);
  });

  document.querySelector("#book-page-slider").addEventListener("change", (event) => {
    if (!bookPdfDocument) return;
    const target = Math.max(1, Math.min(bookPdfDocument.numPages, Number.parseInt(event.target.value, 10) || 1));
    renderBookPage(target, target >= bookRequestedPage ? 1 : -1);
  });

  const bookStage = document.querySelector("#book-stage");
  const bookStageScroll = document.querySelector("#book-stage-scroll");
  const annotationsCanvas = document.querySelector("#book-annotations");
  let bookSwipeStartX = null, bookSwipeStartY = null;
  let pinchState = null;

  function pinchDistance(touches) {
    return Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);
  }

  bookStageScroll.addEventListener("touchstart", (event) => {
    if (!bookPdfDocument) return;
    if (event.touches.length === 2) {
      event.preventDefault();
      bookSwipeStartX = null;
      bookHighlightStroke = null;
      const rect = bookStage.getBoundingClientRect();
      const midX = (event.touches[0].clientX + event.touches[1].clientX) / 2;
      const midY = (event.touches[0].clientY + event.touches[1].clientY) / 2;
      pinchState = {
        startDistance: Math.max(10, pinchDistance(event.touches)),
        startZoom: bookZoom,
        liveZoom: bookZoom,
        originX: rect.width > 0 ? Math.max(0, Math.min(1, (midX - rect.left) / rect.width)) : 0.5,
        originY: rect.height > 0 ? Math.max(0, Math.min(1, (midY - rect.top) / rect.height)) : 0.5,
      };
      return;
    }
    if (event.touches.length === 1 && !bookStage.classList.contains("highlighting") && bookZoom <= 1) {
      bookSwipeStartX = event.touches[0].clientX;
      bookSwipeStartY = event.touches[0].clientY;
    }
  }, { passive: false });

  bookStageScroll.addEventListener("touchmove", (event) => {
    if (!pinchState || event.touches.length !== 2) return;
    event.preventDefault();
    const scaleRatio = pinchDistance(event.touches) / pinchState.startDistance;
    const nextZoom = Math.max(0.9, Math.min(3.0, pinchState.startZoom * scaleRatio));
    pinchState.liveZoom = nextZoom;
    const visualFactor = nextZoom / bookZoom;
    bookStage.style.transformOrigin = `${(pinchState.originX * 100).toFixed(1)}% ${(pinchState.originY * 100).toFixed(1)}%`;
    bookStage.style.transform = `scale(${visualFactor})`;
    const label = document.querySelector("#book-zoom-label");
    if (label) label.textContent = `${formatNumber(Math.round(nextZoom * 100))}٪`;
  }, { passive: false });

  function finishBookTouch(event) {
    if (pinchState) {
      if (event.touches && event.touches.length >= 2) return;
      const finalZoom = pinchState.liveZoom;
      const anchor = pinchState;
      pinchState = null;
      const prevW = bookStage.offsetWidth || bookStageScroll.clientWidth || 1;
      const prevH = bookStage.offsetHeight || bookStageScroll.clientHeight || 1;
      setBookZoom(finalZoom);
      if (bookStageScroll && bookZoom > 1.02) {
        const nextW = bookStage.offsetWidth || prevW;
        const nextH = bookStage.offsetHeight || prevH;
        const scrollMaxX = Math.max(0, nextW - bookStageScroll.clientWidth);
        const scrollMaxY = Math.max(0, nextH - bookStageScroll.clientHeight);
        bookStageScroll.scrollTop = Math.max(0, Math.min(scrollMaxY, Math.round(anchor.originY * nextH - bookStageScroll.clientHeight / 2)));
        if (scrollMaxX > 0) {
          const isRtl = getComputedStyle(bookStageScroll).direction === "rtl";
          const targetCenter = Math.round(anchor.originX * nextW - bookStageScroll.clientWidth / 2);
          const clampedPos = Math.max(0, Math.min(scrollMaxX, targetCenter));
          bookStageScroll.scrollLeft = isRtl ? -(scrollMaxX - clampedPos) : clampedPos;
        }
      }
      renderBookPage(bookRenderedPage || bookPage, 0, true);
      return;
    }
    if (bookSwipeStartX !== null && !bookStage.classList.contains("highlighting") && bookZoom <= 1 && event.changedTouches?.length) {
      const delta = event.changedTouches[0].clientX - bookSwipeStartX;
      bookSwipeStartX = null;
      const dy = event.changedTouches[0].clientY - bookSwipeStartY;
      if (event.type === "touchend" && Math.abs(delta) >= 36 && Math.abs(delta) > Math.abs(dy) * 1.25) {
        const step = delta > 0 ? 1 : -1;
        renderBookPage(bookRequestedPage + step, step);
      }
    } else {
      bookSwipeStartX = null;
    }
  }
  bookStageScroll.addEventListener("touchend", finishBookTouch);
  bookStageScroll.addEventListener("touchcancel", finishBookTouch);

  function highlightPoint(event) {
    const bounds = annotationsCanvas.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)),
      y: Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height)),
    };
  }
  annotationsCanvas.addEventListener("pointerdown", (event) => {
    if (pinchState || !bookStage.classList.contains("highlighting") || !bookPdfDocument) return;
    event.preventDefault();
    annotationsCanvas.setPointerCapture(event.pointerId);
    bookHighlightStroke = { page: bookPage, points: [highlightPoint(event)] };
    drawBookHighlights();
  });
  annotationsCanvas.addEventListener("pointermove", (event) => {
    if (pinchState || !bookHighlightStroke || bookHighlightStroke.page !== bookPage) return;
    const next = highlightPoint(event);
    const prior = bookHighlightStroke.points.at(-1);
    if (Math.hypot(next.x - prior.x, next.y - prior.y) < .0025) return;
    if (bookHighlightStroke.points.length < 450) bookHighlightStroke.points.push(next);
    drawBookHighlights();
  });
  function finishBookHighlight() {
    if (!bookHighlightStroke) return;
    const prefs = bookReaderPrefs();
    const key = String(bookHighlightStroke.page);
    prefs.highlights[key] ||= [];
    prefs.highlights[key].push({ points: bookHighlightStroke.points, frame: bookScanBoxes.get(activeBookId + "/" + key) });
    prefs.highlights[key] = prefs.highlights[key].slice(-150);
    bookHighlightStroke = null;
    save();
    drawBookHighlights();
  }
  annotationsCanvas.addEventListener("pointerup", finishBookHighlight);
  annotationsCanvas.addEventListener("pointercancel", finishBookHighlight);

  window.__onAndroidNotifPermissionResult = (granted, permanentlyDenied = false) => {
    nativeBridge.setNotificationPermission(granted);
    data.preferences.onboardingNotificationAsked = true;
    const action = pendingNotifAction;
    pendingNotifAction = null;
    if (granted) {
      if (action === "lockscreen") data.preferences.lockscreenCountdown = true;
      else if (action === "dailyHadith") data.preferences.dailyHadithReminder = true;
      else if (action === "seerahNudge") data.preferences.seerahNudgeEnabled = true;
      data.preferences.adhanEnabled ??= true;
      save();
      enableAllNotificationsFromGrant();
      updateSeerahNudgeUi();
      updateAdhanStatus("");
      syncSwNotificationSnapshot(true);
      syncLockscreenCountdown();
      if (action && action !== "lockscreen") showToast("فُعّلت التذكيرات");
    } else {
      save();
      restoreReminderSettings();
      syncLockscreenCountdown();
      updateSeerahNudgeUi();
      syncSwNotificationSnapshot(true);
      if (permanentlyDenied && nativeBridge.isAvailable()) {
        showToast("يمكنك السماح بالإشعارات من «ملفي» ثم «تنبيهات الصلاة».");
      } else if (action) {
        showToast("يرجى السماح بالإشعارات لتشغيل هذه الميزة");
      }
    }
  };

  window.__navigateToScreen = (screenName) => {
    if (screenName) setScreen(screenName);
  };

  window.__handleAndroidBack = () => {
    if (closeWidgetStudioBack()) return true;
    const dhikrModal = document.querySelector("#dhikr-reader-modal");
    if (dhikrModal && !dhikrModal.hidden) {
      closeDhikrReader();
      return true;
    }
    for (const sel of ["#mushaf-ayah-backdrop", "#mushaf-settings-backdrop", "#mushaf-search-backdrop", "#mushaf-drawer-backdrop"]) {
      const el = document.querySelector(sel);
      if (el && !el.hidden) {
        el.hidden = true;
        return true;
      }
    }
    const infoBackdrop = document.querySelector("#info-sheet-backdrop");
    if (infoBackdrop && !infoBackdrop.hidden) {
      closeInfoSheet();
      return true;
    }
    const pickerBackdrop = document.querySelector("#picker-sheet-backdrop");
    if (pickerBackdrop && !pickerBackdrop.hidden) {
      closePickerSheet();
      return true;
    }
    const bookViewer = document.querySelector("#book-viewer-wrap");
    if (bookViewer && !bookViewer.hidden) {
      closeBookReader();
      return true;
    }
    const activeScreen = document.querySelector(".screen.active");
    if (activeScreen && activeScreen.id !== "screen-home") {
      setScreen("home");
      return true;
    }
    return false;
  };

  async function handleNotificationGrantFlow(triggerUiBanner = false) {
    if (nativeBridge.isAvailable()) {
      nativeBridge.requestNotifications();
      return;
    }
    if (!("Notification" in window)) {
      showToast("الإشعارات غير متاحة حاليًا.");
      return;
    }
    if (location.protocol === "file:") {
      showToast("تعذّر تفعيل الإشعارات في هذا الوضع.");
      return;
    }
    const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
    data.preferences.onboardingNotificationAsked = true;
    save();
    const banner = document.querySelector("#notification-onboarding");
    if (banner) banner.hidden = true;
    if (permission !== "granted") {
      restoreReminderSettings();
      showToast("لم يتم تفعيل الإشعارات بعد.");
      return;
    }
    enableAllNotificationsFromGrant();
    if (triggerUiBanner) {
      showToast("يمكنك تخصيص التنبيهات من «ملفي».");
    }
  }

  document.querySelector("#onboarding-allow-notif")?.addEventListener("click", () => {
    handleNotificationGrantFlow(true);
  });

  document.querySelector("#onboarding-skip-notif")?.addEventListener("click", () => {
    data.preferences.onboardingNotificationAsked = true;
    save();
    const banner = document.querySelector("#notification-onboarding");
    if (banner) banner.hidden = true;
  });

  document.querySelector("#reminder-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!nativeBridge.isAvailable() && !("Notification" in window)) {
      showToast("الإشعارات غير متاحة حاليًا.");
      return;
    }
    if (!nativeBridge.isAvailable() && (!("serviceWorker" in navigator) || location.protocol === "file:")) {
      showToast("تعذّر تفعيل الإشعارات في هذا الوضع.");
      return;
    }
    if (getNotifPermissionState() !== "granted") {
      if (nativeBridge.isAvailable()) {
        data.preferences.dailyHadithTime = document.querySelector("#reminder-time").value || "08:00";
        save();
        pendingNotifAction = "dailyHadith";
        nativeBridge.requestNotifications();
        return;
      }
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        const statusEl = document.querySelector("#reminder-status");
        if (statusEl) {
          statusEl.hidden = false;
          statusEl.textContent = "الإشعارات متوقفة من إعدادات الهاتف";
        }
        showToast("لم يتم تفعيل الإشعارات.");
        return;
      }
    }
    const chosenTime = document.querySelector("#reminder-time").value || "08:00";
    const [hh, mm] = chosenTime.split(":").map((part) => Number.parseInt(part, 10) || 0);
    const chosenToday = new Date();
    chosenToday.setHours(hh, mm, 0, 0);
    const resetHadithToday = chosenToday.getTime() > Date.now();
    if (resetHadithToday) {
      data.preferences.lastHadithNotifiedDate = "";
    }
    data.preferences.dailyHadithReminder = true;
    data.preferences.dailyHadithTime = chosenTime;
    if (!data.preferences.notificationsAutoConfigured) {
      data.preferences.seerahNudgeEnabled ??= true;
      data.preferences.lockscreenCountdown ??= true;
      data.preferences.notificationsAutoConfigured = true;
    }
    save();
    restoreReminderSettings();
    syncLockscreenCountdown();
    syncSwNotificationSnapshot(true, { resetHadithToday });
    registerBackgroundNotificationSync();
    showToast("تم حفظ وتفعيل تنبيه حديث اليوم");
  });

  document.querySelector("#reminder-exact-alarm-btn")?.addEventListener("click", () => {
    if (nativeBridge.isAvailable()) {
      nativeBridge.openExactAlarmSettings();
    }
  });

  document.querySelector("#reminder-disable").addEventListener("click", () => {
    data.preferences.dailyHadithReminder = false;
    save();
    window.clearTimeout(reminderTimer);
    document.querySelector("#reminder-disable").hidden = true;
    document.querySelector("#reminder-save").textContent = "تفعيل";
    const statusEl = document.querySelector("#reminder-status");
    if (statusEl) {
      statusEl.hidden = true;
      statusEl.textContent = "";
    }
    updateReminderExactAlarmUi();
    syncSwNotificationSnapshot(true);
    showToast("تم إيقاف التنبيه");
  });

  document.querySelector("#seerah-nudge-toggle")?.addEventListener("click", async () => {
    if ((!nativeBridge.isAvailable() && !("Notification" in window)) || location.protocol === "file:") {
      showToast("الإشعارات غير متاحة حاليًا.");
      return;
    }
    const perm = getNotifPermissionState();
    const currentlyActive = data.preferences.seerahNudgeEnabled !== false && perm === "granted";
    if (!currentlyActive && perm !== "granted") {
      if (nativeBridge.isAvailable()) {
        pendingNotifAction = "seerahNudge";
        nativeBridge.requestNotifications();
        return;
      }
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        updateSeerahNudgeUi();
        showToast("اسمح بالإشعارات أولًا لتفعيل تذكير السيرة.");
        return;
      }
      data.preferences.seerahNudgeEnabled = true;
      data.preferences.dailyHadithReminder ??= true;
      data.preferences.lockscreenCountdown ??= true;
      data.preferences.notificationsAutoConfigured = true;
      save();
      restoreReminderSettings();
      syncLockscreenCountdown();
      showToast("تم تفعيل إشعارات السيرة والحديث تلقائيًا");
      return;
    }
    data.preferences.seerahNudgeEnabled = !currentlyActive;
    save();
    updateSeerahNudgeUi();
    syncSwNotificationSnapshot();
    if (data.preferences.seerahNudgeEnabled) {
      registerBackgroundNotificationSync();
      showToast("تم تفعيل تذكير السيرة والقراءة اللطيف");
    } else {
      showToast("تم إيقاف تذكير السيرة اللطيف");
    }
  });

  document.querySelector("#hadith-next-btn")?.addEventListener("click", () => {
    showNextHadith();
  });
  document.querySelector("#hadith-search-input")?.addEventListener("input", (event) => {
    hadithArchiveRendered = true;
    renderHadithArchiveList(event.target.value || "");
  });
  document.querySelector(".home-hadith-archive")?.addEventListener("toggle", (event) => {
    if (event.target?.open && !hadithArchiveRendered) {
      hadithArchiveRendered = true;
      renderHadithArchiveList(document.querySelector("#hadith-search-input")?.value || "");
    }
  });

  let heavyBootStarted = false;
  function runDeferredBootWork() {
    if (heavyBootStarted) return;
    heavyBootStarted = true;
    // Library and Mushaf data are loaded on first use.
    window.setTimeout(() => {
      loadDhikrCatalog();
    }, 60);
    window.setTimeout(() => {
      restoreAdhanSettings();
      requestInitialPrayerLocation();
      mergeSwNotificationProgress().then(() => {
        restoreReminderSettings();
        restoreNotificationOnboarding();
        syncSwNotificationSnapshot();
        checkGentleContinuityReminders(false);
      });
    }, 220);
  }

  function initAppSplash() {
    const splash=document.getElementById("app-splash");
    const reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;
    let dismissed=false,finished=false,deadline;
    const finish=()=>{
      if(finished)return;
      finished=true;
      splash?.remove();
      runDeferredBootWork();
    };
    const nativeOpening = nativeBridge.isAvailable() && new URLSearchParams(location.search).get("qaIntro") === "1";
    const skip=nativeOpening || !splash || !!new URLSearchParams(location.search).get("screen");
    function dismiss(){
      if(dismissed)return;
      dismissed=true;
      clearTimeout(deadline);
      document.removeEventListener("visibilitychange",start);
      document.body.classList.add("app-revealed");
      if(skip || reduced)return finish();
      splash.addEventListener("transitionend",e=>{
        if(e.target===splash && e.propertyName==="opacity")finish();
      });
      splash.classList.add("is-exiting");
      setTimeout(finish,200);
    }
    if (nativeOpening) nativeBridge.openingReady();
    if(skip)return dismiss();
    splash.addEventListener("click",dismiss,{once:true});
    splash.addEventListener("touchstart",dismiss,{once:true,passive:true});
    // Navigation and WebView startup can precede the first visible frame by seconds.
    function start(){
      if(dismissed || document.hidden || deadline!==undefined)return;
      requestAnimationFrame(()=>{
        if(dismissed || document.hidden || deadline!==undefined)return;
        splash.classList.add("logo-running");
        const earliest=performance.now()+(reduced?1250:1360);
        deadline=setTimeout(dismiss,reduced?1250:1360);
        // If the first paint was late, still allow one second to read the line.
        if(!reduced) {
          splash.querySelector(".opening p")?.addEventListener("animationend",()=>{
            if(dismissed)return;
            clearTimeout(deadline);
            deadline=setTimeout(dismiss,Math.max(1020,earliest-performance.now()));
          },{once:true});
        }
      });
    }
    document.addEventListener("visibilitychange",start);
    start();
  }

  bindTasbeehSwipe();
  applyTheme(currentTheme());
  renderAll();
  updateQuranResumeBanner();
  restorePrayerSettings();
  nativeBridge.init();
  if (nativeBridge.isAvailable()) {
    nativeBridge.setSystemTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
  }
  initAppSplash();
  window.setInterval(updateHomePrayerCountdown, 15000);
  window.addEventListener("resize", fitHomeCountdownText);
  document.fonts?.ready?.then(fitHomeCountdownText);
  lockscreenUpdateTimer = window.setInterval(syncLockscreenCountdown, 60000);
  adhanPollTimer = window.setInterval(() => {
    ensureActiveDay(true);
    if (prayerLocation && (!prayerTimesToday || getDateKey() !== prayerTimesDateKey)) calculatePrayerTimes();
    else checkPrayerAdhan();
  }, 10000);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") ensureActiveDay(true);
    else flushMushafPageSave();
  });
  window.addEventListener("pagehide", flushMushafPageSave);
  window.addEventListener("focus", () => ensureActiveDay(true));
  const runtimeHelp = document.querySelector("#runtime-help");
  if (runtimeHelp) runtimeHelp.hidden = true;
  const initialScreen = new URLSearchParams(location.search).get("screen");
  if (initialScreen) {
    setScreen(initialScreen);
    if (location.hash) {
      const hashId = location.hash.slice(1);
      if (hashId) window.setTimeout(() => document.getElementById(hashId)?.scrollIntoView({ block: "start" }), 80);
    }
  }

  const systemTheme = window.matchMedia?.("(prefers-color-scheme: dark)");
  systemTheme?.addEventListener?.("change", (event) => {
    if (!data.preferences.theme) applyTheme(event.matches ? "dark" : "light");
  });

  if (!nativeBridge.isAvailable() && "serviceWorker" in navigator && location.protocol !== "file:") {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    });
  }
})();

function adaptiveArabic(){
    const bar=document.querySelector('.bottom-nav');
    const label=bar?.querySelector('[data-nav=home] small');
    if(!label || !window.ResizeObserver)return;
    const root=document.documentElement;
    const update=()=>{
      if(!bar.offsetWidth || !label.offsetWidth)return;
      const ratio=label.offsetWidth/bar.clientWidth;
      root.classList.toggle('wide-labels',ratio>.162);
      root.classList.toggle('very-wide-labels',ratio>.193);
      root.style.setProperty('--nav-block',bar.offsetHeight+'px');
    };
    const observer=new ResizeObserver(update);
    observer.observe(bar);observer.observe(label);
    document.fonts.ready.then(update);
  }
adaptiveArabic();

