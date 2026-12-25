const CACHE = "leap-v141";
const ASSETS = [
  "./",
  "./index.html",
  "./assets/css/app.css",
  "./js/core.js",
  "./js/effects.js",
  "./js/mock-score.js",
  "./js/mock-worker.js",
  "./js/mock-exam.js",
  "./js/roadmap.js",
  "./js/dict-book.js",
  "./js/notification.js?v=leap-v96",
  "./js/cloud-merge.js",
  "./js/cloud-sync.js?v=leap-v115",
  "./js/quiz-resume.js",
  "./js/sm2.js",
  "./js/word-status.js",
  "./js/weekly-ranking.js",
  "./js/friend-goals.js",
  "./js/friend-battles.js",
  "./js/team-battle.js",
  "./js/realtime-battle.js",
  "./js/quests.js",
  "./js/kobun-reading.js",
  "./js/content-report.js",
  "./js/chunk-quiz.js",
  "./js/summary-quiz.js",
  "./js/leaderboard.js",
  "./chunks_data.js",
  "./js/quiz-engine.js?v=leap-v115",
  "./js/ui-stats-dict.js",
  "./js/classic-mode.js",
  "./js/user-state.js",
  "./js/games-affix.js",
  "./js/home-view.js",
  "./js/app-init.js",
  "./supabase_config.js",
  "./words_data.js",
  "./difficulty_data.js",
  "./updates_data.js",
  "./examples_data.js",
  "./reference_data.js",
  "./affix_data.js",
  "./mock_schools_data.js",
  "./kobun/kobun_words_data.js",
  "./kobun/kobun_details_data.js",
  "./kobun/kobun_reference_data.js",
  "./icon.svg",
  "./icon-192.png",
  "./icon-512.png",
  "./apple-touch-icon.png",
  "./favicon.png",
  "./manifest.json"
];

// インストール時に即座に新しいServiceWorkerを適用
self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(ASSETS))
  );
});

// 古いキャッシュをすべて破棄して即座にページを制御下に置く
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// Network-First 戦略:
// HTML（画面の更新）は常にネットワーク最新を最優先で取得！
// オフライン時のみキャッシュから返すことで、更新が即座に反映される
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;

  const url = new URL(e.request.url);

  // Supabase（API・認証・Realtime）と認証リダイレクトは絶対にキャッシュしない（Network-Only）。
  // 古い進捗やセッションがキャッシュから返ると、同期が破綻するため。
  const isSupabase = url.hostname === "supabase.co" || url.hostname.endsWith(".supabase.co") || url.hostname.endsWith(".supabase.in");
  const isAuthCallback = url.searchParams.has("code") || url.searchParams.has("access_token") || (url.hash || "").indexOf("access_token") >= 0;
  if (isSupabase || isAuthCallback) {
    e.respondWith(fetch(e.request));
    return;
  }

  // 管理画面（HTML と専用スクリプト）は常に最新を読み込む。
  // 古い js/admin.js が新しい admin.html と組み合わさると、新しく増えたタブの
  // クリックリスナーが無く「タブが押せない」状態になるため、Network-First にする。
  if (url.pathname.endsWith("/admin.html") || url.pathname.endsWith("/js/admin.js")) {
    e.respondWith(fetch(e.request).catch(() => caches.match(e.request)));
    return;
  }

  const isNavigate = e.request.mode === "navigate" || url.pathname.endsWith(".html") || url.pathname.endsWith("/");

  if (isNavigate) {
    // 画面遷移・HTML読み込みは Network-First
    e.respondWith(
      fetch(e.request)
        .then((networkRes) => {
          if (networkRes && networkRes.ok) {
            const copy = networkRes.clone();
            caches.open(CACHE).then((c) => c.put(e.request, copy));
          }
          return networkRes;
        })
        .catch(() => caches.match(e.request).then((cached) => cached || caches.match("./index.html")))
    );
    return;
  }

  // 静的アセット（画像・単語データ等）は Cache-First + 裏で更新
  e.respondWith(
    caches.match(e.request).then((cached) => {
      const fetchPromise = fetch(e.request).then((networkRes) => {
        if (networkRes && networkRes.ok) {
          const copy = networkRes.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
        }
        return networkRes;
      }).catch(() => cached);
      return cached || fetchPromise;
    })
  );
});

// サーバーからの Web Push（アプリを閉じていても届く）
self.addEventListener("push", (e) => {
  let payload = {
    title: "📖 今日のLEAP単語学習の時間です！",
    body: "少しずつ継続して、着実にボキャブラリーを増やしましょう。",
    url: "./",
    tag: "leap-study-reminder"
  };
  try {
    if (e.data) payload = { ...payload, ...e.data.json() };
  } catch (err) {
    try {
      payload.body = e.data.text();
    } catch (err2) {}
  }
  e.waitUntil(
    (async () => {
      const options = {
        body: payload.body || "",
        icon: "./icon-192.png",
        badge: "./icon-192.png",
        data: { url: payload.url || "./", type: "reminder" },
        tag: payload.tag || "leap-study-reminder",
        renotify: true
      };
      try {
        await self.registration.showNotification(payload.title || "LEAP", options);
      } catch (err) {
        // 一部のブラウザは renotify などを拒否する。最小構成で再試行する。
        try {
          await self.registration.showNotification(payload.title || "LEAP", {
            body: options.body,
            icon: options.icon,
            data: options.data,
            tag: options.tag
          });
        } catch (err2) {
          console.error("[sw] showNotification failed", err, err2);
        }
      }
    })()
  );
});

// 通知クリック時の挙動: 通知を閉じてアプリを開く/フォーカスする
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const targetUrl = (e.notification.data && e.notification.data.url) || "./";
  e.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url && "focus" in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});
