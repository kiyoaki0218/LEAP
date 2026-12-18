// ============================================================
// js/notification.js - LEAP 学習リマインダー通知モジュール
// Web Notification API と Service Worker によるブラウザ通知
// ============================================================

(function(global) {
  "use strict";

  const STORAGE_KEYS = {
    ENABLED: "LEAP_NOTIF_ENABLED",
    TIME: "LEAP_NOTIF_TIME",
    REVIEW: "LEAP_NOTIF_REVIEW",
    STREAK: "LEAP_NOTIF_STREAK",
    LAST_DATE: "LEAP_NOTIF_LAST_DATE"
  };

  const DEFAULT_CONFIG = {
    enabled: false,
    time: "20:00",
    review: true,
    streak: true
  };

  /**
   * ブラウザがNotification APIに対応しているか
   */
  function isSupported() {
    return typeof window !== "undefined" && "Notification" in window;
  }

  /**
   * 現在の通知パーミッションを取得
   * @returns {"granted" | "denied" | "default" | "unsupported"}
   */
  function getPermission() {
    if (!isSupported()) return "unsupported";
    return Notification.permission;
  }

  /**
   * 通知設定を取得
   */
  function getConfig() {
    try {
      const enabled = localStorage.getItem(STORAGE_KEYS.ENABLED) === "true";
      const time = localStorage.getItem(STORAGE_KEYS.TIME) || DEFAULT_CONFIG.time;
      const review = localStorage.getItem(STORAGE_KEYS.REVIEW) !== "false"; // default true
      const streak = localStorage.getItem(STORAGE_KEYS.STREAK) !== "false"; // default true
      return { enabled, time, review, streak };
    } catch (e) {
      return { ...DEFAULT_CONFIG };
    }
  }

  /**
   * 通知設定を保存
   */
  function saveConfig(cfg) {
    try {
      if (typeof cfg.enabled === "boolean") {
        localStorage.setItem(STORAGE_KEYS.ENABLED, String(cfg.enabled));
      }
      if (typeof cfg.time === "string" && /^\d{2}:\d{2}$/.test(cfg.time)) {
        localStorage.setItem(STORAGE_KEYS.TIME, cfg.time);
      }
      if (typeof cfg.review === "boolean") {
        localStorage.setItem(STORAGE_KEYS.REVIEW, String(cfg.review));
      }
      if (typeof cfg.streak === "boolean") {
        localStorage.setItem(STORAGE_KEYS.STREAK, String(cfg.streak));
      }
    } catch (e) {
      console.warn("[notification] Failed to save config:", e);
    }
  }

  /**
   * 権限リクエスト
   */
  async function requestPermission() {
    if (!isSupported()) return "unsupported";
    try {
      const permission = await Notification.requestPermission();
      return permission;
    } catch (e) {
      console.warn("[notification] Permission request failed:", e);
      return Notification.permission;
    }
  }

  /**
   * 今日の日付文字列 (YYYY-MM-DD)
   */
  function getTodayString() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  /**
   * 通知の文面を構築
   */
  function buildReminderContent(options = {}) {
    const { dueReviewCount = 0, streakDays = 0 } = options;

    let title = "📖 今日のLEAP単語学習の時間です！";
    let body = "少しずつ継続して、着実にボキャブラリーを増やしましょう。";

    if (dueReviewCount > 0 && options.includeReview !== false) {
      title = `🧠 忘却曲線の復習が ${dueReviewCount} 語待っています！`;
      body = "覚えた単語を記憶に定着させるベストタイミングです。サクッと確認しよう！";
    } else if (streakDays > 0 && options.includeStreak !== false) {
      title = `🔥 連続学習 ${streakDays} 日目！今日も続けよう`;
      body = "今日のクイズを1回解いて、ストリークをさらに伸ばしましょう！";
    }

    return {
      title,
      body,
      icon: "./icon-192.png",
      badge: "./icon-192.png",
      tag: "leap-study-reminder",
      renotify: true,
      data: {
        url: "./",
        type: "reminder",
        timestamp: Date.now()
      }
    };
  }

  /**
   * 実際に通知を表示する
   */
  async function showNotification(title, options = {}) {
    if (getPermission() !== "granted") {
      console.warn("[notification] Notification permission not granted");
      return false;
    }

    const notifOptions = {
      icon: "./icon-192.png",
      badge: "./icon-192.png",
      ...options
    };

    // ServiceWorker registration 経由で出す（バックグラウンドやPWAでも安定動作）
    try {
      if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.ready;
        if (reg && typeof reg.showNotification === "function") {
          await reg.showNotification(title, notifOptions);
          return true;
        }
      }
    } catch (swErr) {
      console.warn("[notification] ServiceWorker showNotification failed, fallback to new Notification:", swErr);
    }

    // フォールバック: 通常の Notification コンストラクタ
    try {
      const notif = new Notification(title, notifOptions);
      notif.onclick = function() {
        window.focus();
        if (options.data && options.data.url) {
          location.href = options.data.url;
        }
        notif.close();
      };
      return true;
    } catch (e) {
      console.error("[notification] Fallback Notification failed:", e);
      return false;
    }
  }

  /**
   * テスト通知を送信
   */
  async function sendTestNotification() {
    if (getPermission() !== "granted") {
      const res = await requestPermission();
      if (res !== "granted") {
        return { success: false, reason: "permission_denied" };
      }
    }

    const success = await showNotification("🎉 【LEAP】通知テスト成功！", {
      body: "通知は正常に機能しています。設定した時刻に学習リマインダーをお届けします！",
      tag: "leap-test-notification",
      renotify: true
    });

    return { success, reason: success ? null : "send_failed" };
  }

  /**
   * 設定時刻から graceMinutes 分以内かどうかを判定
   * （1分間隔のチェックはタイマー遅延で分をまたぐことがあるため、猶予を持たせる）
   */
  function isReminderDue(targetTimeStr, now = new Date(), graceMinutes = 180) {
    if (!targetTimeStr || !/^\d{2}:\d{2}$/.test(targetTimeStr)) return false;
    const [th, tm] = targetTimeStr.split(":").map(Number);
    const target = th * 60 + tm;
    const current = now.getHours() * 60 + now.getMinutes();
    const diff = current - target;
    return diff >= 0 && diff <= graceMinutes;
  }

  /**
   * 現在時刻と設定時刻が一致するか判定
   */
  function isTimeToNotify(targetTimeStr, now = new Date()) {
    return isReminderDue(targetTimeStr, now, 0);
  }

  /**
   * 学習状況コンテキスト（復習単語数、ストリーク）を取得
   */
  function getStudyContext() {
    let dueReviewCount = 0;
    let streakDays = 0;

    try {
      // 復習待ち単語数の取得
      if (typeof getDueReviewWords === "function") {
        const due = getDueReviewWords();
        if (Array.isArray(due)) dueReviewCount = due.length;
      } else {
        const rawWeak = localStorage.getItem("LEAP_WEAK_WORDS");
        if (rawWeak) {
          const weak = JSON.parse(rawWeak);
          const today = getTodayString();
          dueReviewCount = Object.values(weak).filter(w => w && w.nextReview && w.nextReview <= today && !w.overcome).length;
        }
      }
    } catch (e) {}

    try {
      // 連続日数の取得
      if (typeof getStreakDays === "function") {
        streakDays = getStreakDays();
      } else {
        const rawStreak = localStorage.getItem("LEAP_STREAK");
        if (rawStreak) {
          const s = JSON.parse(rawStreak);
          streakDays = s.count || 0;
        }
      }
    } catch (e) {}

    return { dueReviewCount, streakDays };
  }

  /**
   * リマインダーの定期チェック＆発信
   */
  async function checkAndTriggerReminder(force = false) {
    const cfg = getConfig();
    if (!cfg.enabled && !force) return false;
    if (getPermission() !== "granted") return false;
    // サーバー経由の Web Push が有効なときは、アプリを開いたときのローカル通知を出さない
    // （アプリ起動時に通知がまとめて届く・二重になるのを防ぐ）。
    if (!force && isPushSupported() && getPushStatus() === "ok") return false;

    const today = getTodayString();
    const lastNotified = localStorage.getItem(STORAGE_KEYS.LAST_DATE);

    if (!force) {
      if (lastNotified === today) {
        // 本日すでに通知済み
        return false;
      }
      if (!isReminderDue(cfg.time)) {
        // まだその時間ではない（設定時刻から3時間は遅延しても送る）
        return false;
      }
    }

    const ctx = getStudyContext();
    const payload = buildReminderContent({
      dueReviewCount: ctx.dueReviewCount,
      streakDays: ctx.streakDays,
      includeReview: cfg.review,
      includeStreak: cfg.streak
    });

    const sent = await showNotification(payload.title, payload);
    if (sent) {
      try {
        localStorage.setItem(STORAGE_KEYS.LAST_DATE, today);
      } catch (e) {}
    }
    return sent;
  }

  // タイマー初期化
  let checkIntervalId = null;
  function startReminderTimer() {
    if (checkIntervalId) clearInterval(checkIntervalId);
    // 初回起動時チェック（10秒後）
    setTimeout(() => {
      checkAndTriggerReminder(false);
    }, 10000);
    // 1分ごとにチェック
    checkIntervalId = setInterval(() => {
      checkAndTriggerReminder(false);
    }, 60000);
  }

  // タブが再表示されたときにもチェックする（スリープ中はタイマーが止まるため）
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        checkAndTriggerReminder(false);
      }
    });
  }

  // ============================================================
  // Web Push（アプリを閉じていても届く通知）
  //  - ブラウザの購読情報を Supabase の leap_push_subscriptions に保存する
  //  - 送信は api/push/send.js（Vercel の cron・1分ごと）が行う
  //  - LEAP_PUSH_CONFIG.publicKey が空のときは無効（従来どおりアプリ内の通知のみ）
  // ============================================================

  const PUSH_CONFIG =
    typeof global.LEAP_PUSH_CONFIG === "object" && global.LEAP_PUSH_CONFIG ? global.LEAP_PUSH_CONFIG : {};
  const PUSH_SYNC_KEY = "LEAP_PUSH_SYNCED_TIME_V1";
  const PUSH_STATUS_KEY = "LEAP_PUSH_SYNC_STATUS_V1";

  function getPushStatus() {
    try {
      return localStorage.getItem(PUSH_STATUS_KEY) || "";
    } catch (e) {
      return "";
    }
  }

  function setPushStatus(status) {
    try {
      if (status) localStorage.setItem(PUSH_STATUS_KEY, String(status));
      else localStorage.removeItem(PUSH_STATUS_KEY);
    } catch (e) {}
  }

  function getPushPublicKey() {
    return typeof PUSH_CONFIG.publicKey === "string" ? PUSH_CONFIG.publicKey.trim() : "";
  }

  function isPushSupported() {
    return (
      typeof navigator !== "undefined" &&
      "serviceWorker" in navigator &&
      typeof window !== "undefined" &&
      "PushManager" in window &&
      !!getPushPublicKey()
    );
  }

  function urlBase64ToUint8Array(base64String) {
    const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
    const raw = atob(base64);
    const output = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i += 1) {
      output[i] = raw.charCodeAt(i);
    }
    return output;
  }

  function getTimezone() {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Tokyo";
    } catch (e) {
      return "Asia/Tokyo";
    }
  }

  function getSupabaseSettings() {
    const cfg =
      typeof global.LEAP_SUPABASE_CONFIG === "object" && global.LEAP_SUPABASE_CONFIG
        ? global.LEAP_SUPABASE_CONFIG
        : {};
    if (!cfg.url || !cfg.anonKey) return null;
    return { url: String(cfg.url).replace(/\/+$/, ""), anonKey: cfg.anonKey };
  }

  function supabaseHeaders(settings, extra) {
    return {
      apikey: settings.anonKey,
      Authorization: `Bearer ${settings.anonKey}`,
      "Content-Type": "application/json",
      ...(extra || {})
    };
  }

  async function getPushSubscription() {
    if (!isPushSupported()) return null;
    try {
      const reg = await navigator.serviceWorker.ready;
      return await reg.pushManager.getSubscription();
    } catch (e) {
      return null;
    }
  }

  async function savePushSubscriptionToServer(sub, reminderTime) {
    const settings = getSupabaseSettings();
    if (!settings) return false;
    const json = sub && typeof sub.toJSON === "function" ? sub.toJSON() : {};
    const keys = json.keys || {};
    if (!json.endpoint || !keys.p256dh || !keys.auth) return false;
    const payload = {
      endpoint: json.endpoint,
      p256dh: keys.p256dh,
      auth: keys.auth,
      reminder_time: reminderTime,
      timezone: getTimezone(),
      enabled: true,
      updated_at: new Date().toISOString()
    };
    try {
      // upsert（on_conflict）は、SELECT 権限のない RLS テーブルでは失敗する。
      // 新規登録は通常の INSERT、既存（409）は endpoint 指定の UPDATE で行う。
      const insertRes = await fetch(`${settings.url}/rest/v1/leap_push_subscriptions`, {
        method: "POST",
        headers: supabaseHeaders(settings, { Prefer: "return=minimal" }),
        body: JSON.stringify(payload)
      });
      if (insertRes.ok) return true;
      if (insertRes.status !== 409) return false;
      const updateRes = await fetch(
        `${settings.url}/rest/v1/leap_push_subscriptions?endpoint=eq.${encodeURIComponent(json.endpoint)}`,
        {
          method: "PATCH",
          headers: supabaseHeaders(settings, { Prefer: "return=minimal" }),
          body: JSON.stringify(payload)
        }
      );
      return updateRes.ok;
    } catch (e) {
      console.warn("[notification] push subscription save failed:", e);
      return false;
    }
  }

  /**
   * 設定に合わせて Web Push の購読を登録・更新・解除する
   */
  async function syncPushSubscription(cfg = getConfig()) {
    if (!isPushSupported()) return { ok: false, reason: "unsupported" };
    if (!getSupabaseSettings()) return { ok: false, reason: "no_supabase" };

    if (!cfg.enabled || getPermission() !== "granted") {
      return unsubscribePush();
    }

    try {
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(getPushPublicKey())
        });
      }
      const saved = await savePushSubscriptionToServer(sub, cfg.time);
      if (!saved) {
        setPushStatus("failed");
        return { ok: false, reason: "save_failed" };
      }
      setPushStatus("ok");
      try {
        localStorage.setItem(PUSH_SYNC_KEY, cfg.time);
      } catch (e) {}
      return { ok: true, reason: null };
    } catch (e) {
      console.warn("[notification] push subscribe failed:", e);
      setPushStatus("failed");
      return { ok: false, reason: "subscribe_failed" };
    }
  }

  /**
   * Web Push の購読をやめる（サーバー側も無効にする）
   */
  async function unsubscribePush() {
    if (!isPushSupported()) return { ok: false, reason: "unsupported" };
    const settings = getSupabaseSettings();
    try {
      const sub = await getPushSubscription();
      if (sub) {
        if (settings) {
          await fetch(
            `${settings.url}/rest/v1/leap_push_subscriptions?endpoint=eq.${encodeURIComponent(sub.endpoint)}`,
            {
              method: "PATCH",
              headers: supabaseHeaders(settings),
              body: JSON.stringify({ enabled: false, updated_at: new Date().toISOString() })
            }
          );
        }
        await sub.unsubscribe();
      }
      try {
        localStorage.removeItem(PUSH_SYNC_KEY);
      } catch (e) {}
      setPushStatus("");
      return { ok: true, reason: null };
    } catch (e) {
      console.warn("[notification] push unsubscribe failed:", e);
      return { ok: false, reason: "error" };
    }
  }

  /**
   * サーバー経由のテスト通知（アプリを閉じていても届く経路の確認）
   */
  async function sendPushTestNotification() {
    if (!isPushSupported()) return { success: false, reason: "unsupported" };
    const sub = await getPushSubscription();
    if (!sub) return { success: false, reason: "not_subscribed" };
    const endpoint = PUSH_CONFIG.sendEndpoint || "/api/push/send";
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: sub.endpoint })
      });
      if (!res.ok) return { success: false, reason: `http_${res.status}` };
      return { success: true, reason: null };
    } catch (e) {
      return { success: false, reason: "network" };
    }
  }

  // ============================================================
  // UI 連携
  // ============================================================

  function refreshNotificationModalUI() {
    const modal = document.getElementById("notification-modal");
    if (!modal) return;

    const perm = getPermission();
    const cfg = getConfig();

    // 権限バッジ
    const badgeEl = document.getElementById("notif-perm-badge");
    const guideEl = document.getElementById("notif-perm-guide");
    const reqBtn = document.getElementById("notif-request-btn");

    if (badgeEl) {
      if (perm === "granted") {
        badgeEl.className = "text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700";
        badgeEl.textContent = "✓ 許可されています";
        if (reqBtn) reqBtn.classList.add("hidden");
        if (guideEl) guideEl.classList.add("hidden");
      } else if (perm === "denied") {
        badgeEl.className = "text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700";
        badgeEl.textContent = "✕ ブラウザでブロック中";
        if (reqBtn) reqBtn.classList.add("hidden");
        if (guideEl) {
          guideEl.classList.remove("hidden");
          guideEl.textContent = "ブラウザのURL欄左の鍵アイコン（またはサイト設定）から「通知」を許可に切り替えてください。";
        }
      } else if (perm === "unsupported") {
        badgeEl.className = "text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-200 text-slate-600";
        badgeEl.textContent = "お使いの環境では非対応";
        if (reqBtn) reqBtn.classList.add("hidden");
        if (guideEl) {
          guideEl.classList.remove("hidden");
          guideEl.textContent = "※ iOSの場合は「ホーム画面に追加」したPWAから通知を受信できます。";
        }
      } else {
        badgeEl.className = "text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800";
        badgeEl.textContent = "！ 未許可";
        if (reqBtn) reqBtn.classList.remove("hidden");
        if (guideEl) guideEl.classList.add("hidden");
      }
    }

    // 設定入力欄の同期
    const enableToggle = document.getElementById("notif-toggle-enabled");
    const timeInput = document.getElementById("notif-time-input");
    const reviewToggle = document.getElementById("notif-toggle-review");
    const streakToggle = document.getElementById("notif-toggle-streak");
    const optionsSection = document.getElementById("notif-options-section");

    if (enableToggle) enableToggle.checked = cfg.enabled && perm === "granted";
    if (timeInput) timeInput.value = cfg.time;
    if (reviewToggle) reviewToggle.checked = cfg.review;
    if (streakToggle) streakToggle.checked = cfg.streak;

    // Web Push（アプリを閉じていても届く通知）の状態
    const pushEl = document.getElementById("notif-push-status");
    if (pushEl) {
      if (!isPushSupported()) {
        pushEl.textContent = "※ この環境では「アプリを閉じている間の通知」が未設定です。通知はアプリを開いている間だけ届きます。";
        pushEl.className = "text-[11px] text-slate-400 leading-relaxed px-1";
      } else if (cfg.enabled && perm === "granted") {
        const pushStatus = getPushStatus();
        if (pushStatus === "failed") {
          pushEl.textContent = "⚠ サーバーへの通知登録に失敗しました。通信環境を確認し、通知をONにし直してください。";
          pushEl.className = "text-[11px] text-rose-600 font-bold leading-relaxed px-1";
        } else if (pushStatus === "ok") {
          pushEl.textContent = "✓ アプリを閉じていても届く通知が有効です。";
          pushEl.className = "text-[11px] text-emerald-600 font-bold leading-relaxed px-1";
        } else {
          pushEl.textContent = "通知をサーバーに登録しています…";
          pushEl.className = "text-[11px] text-slate-500 leading-relaxed px-1";
        }
      } else {
        pushEl.textContent = "通知をONにすると、アプリを閉じていても設定時刻に届きます。";
        pushEl.className = "text-[11px] text-slate-500 leading-relaxed px-1";
      }
    }

    if (optionsSection) {
      if (cfg.enabled && perm === "granted") {
        optionsSection.classList.remove("opacity-50", "pointer-events-none");
      } else {
        optionsSection.classList.add("opacity-50", "pointer-events-none");
      }
    }
  }

  function openNotificationModal() {
    const modal = document.getElementById("notification-modal");
    if (!modal) return;
    refreshNotificationModalUI();
    modal.classList.remove("hidden");
    modal.classList.add("flex");
  }

  function closeNotificationModal() {
    const modal = document.getElementById("notification-modal");
    if (!modal) return;
    modal.classList.add("hidden");
    modal.classList.remove("flex");
  }

  async function handleRequestPermissionClick() {
    const perm = await requestPermission();
    if (perm === "granted") {
      const cfg = getConfig();
      cfg.enabled = true;
      saveConfig(cfg);
      // アプリを閉じていても届くように購読を登録する
      syncPushSubscription(getConfig());
    }
    refreshNotificationModalUI();
  }

  async function handleToggleEnabled(checked) {
    if (checked) {
      const perm = getPermission();
      if (perm !== "granted") {
        const res = await requestPermission();
        if (res !== "granted") {
          refreshNotificationModalUI();
          return;
        }
      }
      saveConfig({ enabled: true });
    } else {
      saveConfig({ enabled: false });
    }
    syncPushSubscription(getConfig());
    refreshNotificationModalUI();
  }

  function handleTimeChange(val) {
    if (/^\d{2}:\d{2}$/.test(val)) {
      saveConfig({ time: val });
      // サーバーの送信時刻も新しい値に合わせる
      syncPushSubscription(getConfig());
    }
  }

  function handleReviewToggle(checked) {
    saveConfig({ review: checked });
  }

  function handleStreakToggle(checked) {
    saveConfig({ streak: checked });
  }

  async function handleTestNotificationClick() {
    const btn = document.getElementById("notif-test-btn");
    const msgEl = document.getElementById("notif-test-msg");
    if (btn) btn.disabled = true;
    if (msgEl) {
      msgEl.className = "text-[11px] text-slate-500 mt-1";
      msgEl.textContent = "通知を送信中...";
    }

    const res = await sendTestNotification();
    // サーバー送信（アプリを閉じていても届く経路）も試す
    const pushRes = res.success ? await sendPushTestNotification() : { success: false, reason: "skipped" };

    if (btn) btn.disabled = false;
    if (msgEl) {
      if (res.success && pushRes.success) {
        msgEl.className = "text-[11px] text-emerald-600 font-bold mt-1";
        msgEl.textContent = "✓ 通知を送信しました（アプリ内＋サーバー送信）。数秒以内に届かなければ、端末の通知設定をご確認ください。";
      } else if (res.success) {
        msgEl.className = "text-[11px] text-emerald-600 font-bold mt-1";
        msgEl.textContent = "✓ テスト通知を送信しました（アプリ内）。アプリを閉じている間の通知は未設定です。";
      } else if (res.reason === "permission_denied") {
        msgEl.className = "text-[11px] text-rose-600 font-bold mt-1";
        msgEl.textContent = "✕ 通知が許可されていません。「通知を許可する」ボタンを押してください。";
      } else {
        msgEl.className = "text-[11px] text-rose-600 font-bold mt-1";
        msgEl.textContent = "✕ 通知の送信に失敗しました。";
      }
    }
    refreshNotificationModalUI();
  }

  /**
   * 通知が現在アクティブ（権限許可済み かつ 設定ON）か
   */
  function isNotificationActive() {
    if (!isSupported()) return false;
    const perm = getPermission();
    const cfg = getConfig();
    return perm === "granted" && cfg.enabled === true;
  }

  /**
   * ホーム画面の通知バナーを一時的に非表示にする
   */
  function dismissNotificationPrompt() {
    try {
      sessionStorage.setItem("LEAP_NOTIF_PROMPT_DISMISSED", "1");
    } catch (e) {}
    const banner = document.getElementById("home-notification-banner");
    if (banner) banner.classList.add("hidden");
  }

  /**
   * ホーム画面から通知をONにする
   */
  async function enableNotificationFromHome() {
    const perm = getPermission();
    if (perm === "unsupported") {
      if (typeof showToast === "function") {
        showToast("お使いの環境は通知に対応していません（※iOSはホーム画面に追加してご利用ください）");
      }
      return;
    }

    if (perm === "denied") {
      openNotificationModal();
      return;
    }

    if (perm === "granted") {
      saveConfig({ enabled: true });
      syncPushSubscription(getConfig());
      if (typeof showToast === "function") {
        showToast("🔔 学習リマインダー通知をONにしました！");
      }
      renderHomeNotificationBanner();
      refreshNotificationModalUI();
      return;
    }

    // default: ユーザーに通知許可をリクエスト
    const res = await requestPermission();
    if (res === "granted") {
      saveConfig({ enabled: true });
      syncPushSubscription(getConfig());
      if (typeof showToast === "function") {
        showToast("🔔 学習リマインダー通知をONにしました！");
      }
      renderHomeNotificationBanner();
      refreshNotificationModalUI();
      // 初回許可のお礼テスト通知を軽く送る
      try {
        showNotification("🎉 通知をONにしました！", {
          body: `毎日 ${getConfig().time} に学習リマインダーをお届けします。`,
          tag: "leap-notif-welcome"
        });
      } catch (e) {}
    } else if (res === "denied") {
      if (typeof showToast === "function") {
        showToast("通知が拒否されました");
      }
      renderHomeNotificationBanner();
      refreshNotificationModalUI();
    }
  }

  /**
   * ホーム画面の通知許可案内バナーの描画・更新
   */
  function renderHomeNotificationBanner() {
    const banner = document.getElementById("home-notification-banner");
    if (!banner) return;

    // すでに通知が有効（権限許可済み かつ enabled === true）の場合は非表示
    if (isNotificationActive()) {
      banner.classList.add("hidden");
      return;
    }

    // 非対応ブラウザの場合は非表示
    if (!isSupported()) {
      banner.classList.add("hidden");
      return;
    }

    // セッションで明示的に閉じられている場合は非表示
    try {
      if (sessionStorage.getItem("LEAP_NOTIF_PROMPT_DISMISSED") === "1") {
        banner.classList.add("hidden");
        return;
      }
    } catch (e) {}

    const perm = getPermission();
    const descEl = document.getElementById("home-notif-banner-desc");
    const btnLabel = document.getElementById("home-notif-enable-label");
    const btn = document.getElementById("home-notif-enable-btn");

    if (perm === "denied") {
      if (descEl) descEl.textContent = "ブラウザ設定で通知がブロックされています。タップして設定を確認してください。";
      if (btnLabel) btnLabel.textContent = "設定を確認する";
      if (btn) {
        btn.className = "px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 active:scale-[0.98] text-white text-xs font-bold rounded-xl shadow-sm transition flex items-center gap-1.5 cursor-pointer";
      }
    } else {
      if (descEl) descEl.textContent = "毎日の学習習慣づくりに！設定時刻にリマインダーをお届けします。";
      if (btnLabel) btnLabel.textContent = "通知をONにする";
      if (btn) {
        btn.className = "px-3.5 py-1.5 bg-sky-600 hover:bg-sky-700 active:scale-[0.98] text-white text-xs font-bold rounded-xl shadow-sm transition flex items-center gap-1.5 cursor-pointer";
      }
    }

    banner.classList.remove("hidden");
  }

  // エクスポート
  global.LEAP_NOTIFICATION = {
    STORAGE_KEYS,
    DEFAULT_CONFIG,
    isSupported,
    getPermission,
    getConfig,
    saveConfig,
    requestPermission,
    buildReminderContent,
    showNotification,
    sendTestNotification,
    isTimeToNotify,
    isReminderDue,
    getStudyContext,
    checkAndTriggerReminder,
    startReminderTimer,
    isNotificationActive,
    isPushSupported,
    getPushStatus,
    getPushSubscription,
    syncPushSubscription,
    unsubscribePush,
    sendPushTestNotification,
    dismissNotificationPrompt,
    enableNotificationFromHome,
    renderHomeNotificationBanner,
    openNotificationModal,
    closeNotificationModal,
    refreshNotificationModalUI,
    handleRequestPermissionClick,
    handleToggleEnabled,
    handleTimeChange,
    handleReviewToggle,
    handleStreakToggle,
    handleTestNotificationClick
  };

  // グローバル関数（インラインHTMLイベントハンドラ用）
  global.openNotificationModal = openNotificationModal;
  global.closeNotificationModal = closeNotificationModal;
  global.handleNotifRequestPermission = handleRequestPermissionClick;
  global.handleNotifToggleEnabled = handleToggleEnabled;
  global.handleNotifTimeChange = handleTimeChange;
  global.handleNotifReviewToggle = handleReviewToggle;
  global.handleNotifStreakToggle = handleStreakToggle;
  global.handleNotifTestClick = handleTestNotificationClick;
  global.enableNotificationFromHome = enableNotificationFromHome;
  global.dismissNotificationPrompt = dismissNotificationPrompt;
  global.renderHomeNotificationBanner = renderHomeNotificationBanner;

  // DOMロード時にタイマー起動＆ホームバナー描画
  if (typeof document !== "undefined") {
    const init = () => {
      startReminderTimer();
      renderHomeNotificationBanner();
      // ログイン端末では、購読と送信時刻をサーバーに合わせておく
      if (getConfig().enabled && getPermission() === "granted") {
        syncPushSubscription(getConfig());
      }
    };
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", init);
    } else {
      init();
    }
  }

})(typeof window !== "undefined" ? window : globalThis);
