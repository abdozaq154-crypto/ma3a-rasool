const CACHE_NAME = "ma3a-rasool-shell-v50";
const APP_FILES = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./manifest.json",
  "./icon.svg",
  "./assets/beautiful-adhan.ogg",
  "./assets/books/raheeq-cover.jpg",
  "./assets/adhkar/catalog.json",
  "./assets/adhans/catalog.json",
  "./assets/seerah/catalog.json",
  "./assets/seerah/nudges.json",
  "./assets/quran/quran.json",
  "./assets/quran/hizb-quarters.json",
  "./assets/vendor/adhan/adhan.umd.min.js",
  "./assets/vendor/pdfjs/pdf.min.mjs",
  "./assets/vendor/pdfjs/pdf.worker.min.mjs",
  "./assets/fonts/noto-sans-arabic.woff2",
  "./assets/fonts/uthmanic-hafs.woff2",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_FILES)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))),
    ),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const requestUrl = new URL(event.request.url);
  if (requestUrl.origin !== self.location.origin) return;
  if (
    event.request.headers.has("range")
    || /\.(pdf|mp3|ogg|m4a|wav)$/i.test(requestUrl.pathname)
  ) {
    return;
  }
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((response) => {
        const cacheControl = (response?.headers?.get("cache-control") || "").toLowerCase();
        if (response && response.status === 200 && response.type === "basic" && !response.redirected && !cacheControl.includes("no-store")) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy)).catch(() => {});
        }
        return response;
      }).catch(() => {
        if (event.request.mode === "navigate") return caches.match("./index.html");
        throw new TypeError(`Offline asset unavailable: ${event.request.url}`);
      });
    }),
  );
});

const NOTIF_DB_NAME = "ma3a-rasool-notif";
const NOTIF_STORE_NAME = "state";
const AR_NUMBER_FORMAT = new Intl.NumberFormat("ar-EG");

function getSwDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getSwDayOfYear(key) {
  const [year, month, day] = key.split("-").map(Number);
  return Math.floor((Date.UTC(year, month - 1, day) - Date.UTC(year, 0, 1)) / 86400000);
}

function openSwNotifDb() {
  if (!("indexedDB" in self)) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(NOTIF_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(NOTIF_STORE_NAME)) db.createObjectStore(NOTIF_STORE_NAME);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readSwNotifState() {
  const db = await openSwNotifDb();
  if (!db) return null;
  try {
    return await new Promise((resolve) => {
      const tx = db.transaction(NOTIF_STORE_NAME, "readonly");
      const req = tx.objectStore(NOTIF_STORE_NAME).get("config");
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  } finally {
    db.close();
  }
}

async function writeSwNotifState(state) {
  const db = await openSwNotifDb();
  if (!db) return;
  try {
    await new Promise((resolve) => {
      const tx = db.transaction(NOTIF_STORE_NAME, "readwrite");
      tx.objectStore(NOTIF_STORE_NAME).put(state, "config");
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore background write restrictions
  } finally {
    db.close();
  }
}

async function runBackgroundNotificationChecks() {
  const state = await readSwNotifState();
  if (!state) return;
  const now = new Date();
  const todayId = getSwDateKey(now);
  let dirty = false;

  if (state.dailyHadithReminder && state.lastHadithNotifiedDate !== todayId && Array.isArray(state.hadiths) && state.hadiths.length) {
    const [hour = 8, minute = 0] = (state.dailyHadithTime || "08:00").split(":").map(Number);
    const scheduled = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute, 0, 0);
    if (now.getTime() >= scheduled.getTime()) {
      const hadith = state.hadiths[getSwDayOfYear(todayId) % state.hadiths.length] || state.hadiths[0];
      await self.registration.showNotification("نفحة محبة من هديه ﷺ · حديث اليوم", {
        body: `تذكرة ودّ ولطف لقلبك اليوم 🌿 قال رسول الله ﷺ: «${hadith.text}» — ${hadith.source}`,
        tag: `daily-hadith-${todayId}`,
        icon: "./icon.svg",
        data: { screen: "home" },
      });
      state.lastHadithNotifiedDate = todayId;
      dirty = true;
    }
  }

  const TWO_DAYS_MS = 48 * 60 * 60 * 1000;
  const nowMs = now.getTime();
  const watchPaused = Boolean(state.lastWatch?.episodeTitle && state.lastWatch?.updatedAt && (nowMs - state.lastWatch.updatedAt >= TWO_DAYS_MS));
  const bookPaused = Boolean(state.latestBook?.page > 1 && state.latestBook?.lastReadAt && (nowMs - state.latestBook.lastReadAt >= TWO_DAYS_MS));
  const cooldownOk = !state.lastContinuityNudgeAt || (nowMs - state.lastContinuityNudgeAt >= TWO_DAYS_MS);

  if (state.seerahNudgeEnabled !== false && (watchPaused || bookPaused) && state.lastContinuityNudgeDate !== todayId && cooldownOk) {
    try {
      let res = await caches.match("./assets/seerah/nudges.json");
      if (!res || !res.ok) {
        res = await fetch("./assets/seerah/nudges.json");
      }
      const pool = res && res.ok ? await res.json() : [];
      if (Array.isArray(pool) && pool.length) {
        let queue = Array.isArray(state.nudgeQueue) ? state.nudgeQueue.filter((i) => i >= 0 && i < pool.length) : [];
        if (!queue.length) {
          queue = Array.from({ length: pool.length }, (_, i) => i);
          for (let i = queue.length - 1; i > 0; i -= 1) {
            const j = Math.floor(Math.random() * (i + 1));
            [queue[i], queue[j]] = [queue[j], queue[i]];
          }
          if (queue[0] === state.lastNudgeIndex && queue.length > 1) {
            [queue[0], queue[queue.length - 1]] = [queue[queue.length - 1], queue[0]];
          }
        }
        const chosenIdx = queue.shift();
        const picked = pool[chosenIdx] || pool[0];
        let stopContext = "";
        if (watchPaused) {
          stopContext = ` — موضعك مع ${state.lastWatch.teacher || "الشيخ"}: «${state.lastWatch.episodeTitle}»`;
        } else if (bookPaused) {
          stopContext = ` — توقفت في «${state.latestBook.title || "كتاب السيرة"}» عند صفحة ${AR_NUMBER_FORMAT.format(state.latestBook.page)}`;
        }
        await self.registration.showNotification(picked.title, {
          body: `${picked.body}${stopContext}`,
          tag: `seerah-gentle-nudge-${chosenIdx}`,
          icon: "./icon.svg",
          data: { screen: "library" },
        });
        state.nudgeQueue = queue;
        state.lastNudgeIndex = chosenIdx;
        state.lastContinuityNudgeDate = todayId;
        state.lastContinuityNudgeAt = nowMs;
        dirty = true;
      }
    } catch {
      // Ignore if nudges fail to load in background
    }
  }

  if (dirty) await writeSwNotifState(state);
}

self.addEventListener("periodicsync", (event) => {
  if (event.tag === "ma3a-rasool-daily-check") {
    event.waitUntil(runBackgroundNotificationChecks());
  }
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const screen = event.notification.data?.screen || "home";
  const target = new URL(`./?screen=${encodeURIComponent(screen)}`, self.registration.scope);
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      const existing = clients.find((client) => "focus" in client && client.url.startsWith(self.registration.scope));
      if (existing) {
        return existing.navigate(target.href).then((client) => client?.focus());
      }
      return self.clients.openWindow(target.href);
    }),
  );
});
