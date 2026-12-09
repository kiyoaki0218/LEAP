/* LEAP: Web Push 送信（アプリを閉じていても通知を届ける）
   このファイルは Vercel のサーバーレス関数として動きます。
   呼び出し: Vercel cron（1分ごと）または外部の cron サービス。
   必須の環境変数: VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / SUPABASE_SERVICE_ROLE_KEY
   任意: VAPID_SUBJECT / SUPABASE_URL / CRON_SECRET
*/
// web-push v4 は ESM 専用のため、CommonJS の require() では読み込めない
// （Node 26 では ERR_REQUIRE_ESM で関数が落ちる）。dynamic import を使う。
let webpushModule = null;
async function getWebpush() {
  if (!webpushModule) webpushModule = await import("web-push");
  return webpushModule;
}

const DEFAULT_SUPABASE_URL = "https://eqyksnvfkjgyjutcixqs.supabase.co";
const TABLE = "leap_push_subscriptions";
// 指定時刻を過ぎても、この分数までは送る（cron の遅れ対策）
const GRACE_MINUTES = 10;
// 端末がオンラインに戻るまで最大 6 時間ためる
const TTL_SECONDS = 6 * 60 * 60;

const REMINDER_TITLE = "📖 今日のLEAP単語学習の時間です！";
const REMINDER_BODY = "少しずつ継続して、着実にボキャブラリーを増やしましょう。";

function toMinutes(value) {
  if (typeof value !== "string") return null;
  const parts = value.split(":");
  if (parts.length < 2) return null;
  const hour = Number(parts[0]);
  const minute = Number(parts[1]);
  if (Number.isNaN(hour) || Number.isNaN(minute)) return null;
  return hour * 60 + minute;
}

function localNow(timezone, now) {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone || "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = fmt.formatToParts(now);
  const get = (type) => parts.find((p) => p.type === type)?.value ?? "00";
  const hour = Number(get("hour")) % 24;
  const minute = Number(get("minute"));
  return {
    minutes: hour * 60 + minute,
    dateKey: `${get("year")}-${get("month")}-${get("day")}`,
  };
}

function isDue(reminderTime, timezone, now) {
  const target = toMinutes(reminderTime);
  if (target === null) return false;
  const diff = localNow(timezone, now).minutes - target;
  return diff >= 0 && diff <= GRACE_MINUTES;
}

function supabaseEnv() {
  return {
    url: process.env.SUPABASE_URL || DEFAULT_SUPABASE_URL,
    key: process.env.SUPABASE_SERVICE_ROLE_KEY || "",
  };
}

async function sb(path, init) {
  const { url, key } = supabaseEnv();
  const headers = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
    ...(init && init.headers),
  };
  return fetch(`${url}/rest/v1/${path}`, { ...init, headers });
}

async function sendTo(row, payload) {
  const webpush = await getWebpush();
  const subscription = { endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } };
  return webpush.sendNotification(subscription, JSON.stringify(payload), {
    // Android(FCM) / iOS(APNs) で遅延・集約されないよう高優先度で送る
    urgency: "high",
    TTL: TTL_SECONDS,
  });
}

module.exports = async (req, res) => {
  const secret = process.env.CRON_SECRET || "";
  const auth = req.headers.authorization || "";
  const authorized = !secret || auth === `Bearer ${secret}`;

  const vapidPublic = process.env.VAPID_PUBLIC_KEY || "";
  const vapidPrivate = process.env.VAPID_PRIVATE_KEY || "";
  const vapidSubject = process.env.VAPID_SUBJECT || "mailto:noreply@example.com";

  if (!vapidPublic || !vapidPrivate) {
    res.status(500).json({ error: "vapid not configured" });
    return;
  }
  if (!supabaseEnv().key) {
    res.status(500).json({ error: "supabase not configured" });
    return;
  }

  const webpush = await getWebpush();
  webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate);

  const now = new Date();

  // --- テスト送信: 本文 { "endpoint": "..." } を POST。DB にある購読だけに送る ---
  if (req.method === "POST") {
    let body = req.body;
    if (typeof body === "string") {
      try {
        body = JSON.parse(body);
      } catch (e) {
        body = {};
      }
    }
    const endpoint = body && typeof body === "object" ? body.endpoint : "";
    if (!endpoint) {
      res.status(400).json({ error: "endpoint is required" });
      return;
    }
    const found = await sb(
      `${TABLE}?select=id,endpoint,p256dh,auth&endpoint=eq.${encodeURIComponent(endpoint)}&limit=1`
    );
    if (!found.ok) {
      res.status(500).json({ error: `supabase error ${found.status}` });
      return;
    }
    const rows = await found.json();
    if (!Array.isArray(rows) || rows.length === 0) {
      res.status(404).json({ error: "subscription not found" });
      return;
    }
    try {
      await sendTo(rows[0], {
        title: "🎉 【LEAP】通知テスト成功！",
        body: "アプリを閉じていても、設定した時刻にリマインダーが届きます。",
        url: "./",
        tag: "leap-test-notification",
        timestamp: now.getTime(),
      });
      res.status(200).json({ test: true, sent: 1 });
    } catch (e) {
      res.status(502).json({ test: true, sent: 0, error: String((e && e.message) || e) });
    }
    return;
  }

  if (!authorized) {
    res.status(401).json({ error: "unauthorized" });
    return;
  }

  const listRes = await sb(
    `${TABLE}?select=id,endpoint,p256dh,auth,reminder_time,timezone,last_sent_on&enabled=eq.true`
  );
  if (!listRes.ok) {
    res.status(500).json({ error: `supabase error ${listRes.status}` });
    return;
  }
  const rows = await listRes.json();
  const all = Array.isArray(rows) ? rows : [];

  const due = [];
  let alreadySent = 0;
  for (const row of all) {
    if (!isDue(row.reminder_time, row.timezone, now)) continue;
    const today = localNow(row.timezone, now).dateKey;
    if (row.last_sent_on === today) {
      alreadySent += 1;
      continue;
    }
    due.push({ row, today });
  }

  let sent = 0;
  let failed = 0;
  const toDisable = [];
  const errors = [];
  const sentByDate = new Map();

  await Promise.all(
    due.map(async ({ row, today }) => {
      try {
        await sendTo(row, {
          title: REMINDER_TITLE,
          body: REMINDER_BODY,
          url: "./",
          tag: "leap-study-reminder",
          timestamp: now.getTime(),
        });
        sent += 1;
        sentByDate.set(today, [...(sentByDate.get(today) || []), row.id]);
      } catch (e) {
        failed += 1;
        const statusCode = e && typeof e === "object" && "statusCode" in e ? e.statusCode : 0;
        errors.push({ id: row.id, statusCode, message: String((e && e.message) || e) });
        // 404 / 410 は購読が無効。自動で止める。
        if (statusCode === 404 || statusCode === 410) toDisable.push(row.id);
      }
    })
  );

  if (toDisable.length > 0) {
    await sb(`${TABLE}?id=in.(${toDisable.join(",")})`, {
      method: "PATCH",
      body: JSON.stringify({ enabled: false, updated_at: now.toISOString() }),
    });
  }

  for (const [dateKey, ids] of sentByDate) {
    await sb(`${TABLE}?id=in.(${ids.join(",")})`, {
      method: "PATCH",
      body: JSON.stringify({ last_sent_on: dateKey }),
    });
  }

  if (failed > 0) console.error("[leap-push] failures", JSON.stringify(errors));

  res.status(200).json({
    checked: all.length,
    due: due.length,
    sent,
    failed,
    skippedAlreadySent: alreadySent,
    disabled: toDisable.length,
    errors,
  });
};
