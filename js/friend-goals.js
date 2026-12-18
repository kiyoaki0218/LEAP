/* ============================================================
   js/friend-goals.js - 共同目標（S3: 相互目標・共同クエスト）の純粋ロジック
   ------------------------------------------------------------
   Supabase の friend_goals 行:
     { id, creator_id, partner_id, target_type, target_value,
       progress_creator, progress_partner, status, created_at, expires_at }
   target_type: "questions"（合計解答数）/ "correct"（合計正解数）/ "streak"（連続日数の最大）
   ============================================================ */
(function (root) {
  const TARGET_TYPES = ["questions", "correct", "streak"];
  const TARGET_LABELS = {
    questions: "2人合計の解答数",
    correct: "2人合計の正解数",
    streak: "どちらかの連続学習日数"
  };
  const TARGET_UNITS = {
    questions: "問",
    correct: "問",
    streak: "日"
  };
  const TARGET_PRESETS = {
    questions: [50, 100, 200],
    correct: [30, 60, 120],
    streak: [3, 7, 14]
  };
  const REWARD_COINS = 50;
  const DURATION_DAYS = 7;
  const STATUSES = ["active", "completed", "expired", "cancelled"];

  function num(v) {
    const n = Number(v);
    return isFinite(n) && n > 0 ? Math.floor(n) : 0;
  }

  function normalize(row) {
    const r = (row && typeof row === "object") ? row : {};
    const type = TARGET_TYPES.indexOf(r.target_type) >= 0 ? r.target_type : "questions";
    return {
      id: r.id != null ? String(r.id) : "",
      creator_id: r.creator_id || "",
      partner_id: r.partner_id || "",
      target_type: type,
      target_value: Math.max(1, num(r.target_value)),
      progress_creator: num(r.progress_creator),
      progress_partner: num(r.progress_partner),
      status: STATUSES.indexOf(r.status) >= 0 ? r.status : "active",
      created_at: r.created_at || "",
      expires_at: r.expires_at || ""
    };
  }

  function progressTotal(goal) {
    const g = normalize(goal);
    if (g.target_type === "streak") {
      return Math.max(g.progress_creator, g.progress_partner);
    }
    return g.progress_creator + g.progress_partner;
  }

  function isCompleted(goal) {
    const g = normalize(goal);
    return g.status === "completed" || progressTotal(g) >= g.target_value;
  }

  function isExpired(goal, nowMs) {
    const g = normalize(goal);
    if (g.status === "completed" || g.status === "cancelled") return false;
    if (g.status === "expired") return true;
    if (!g.expires_at) return false;
    const t = Date.parse(g.expires_at);
    if (!isFinite(t)) return false;
    return t <= (typeof nowMs === "number" ? nowMs : Date.now());
  }

  function statusOf(goal, nowMs) {
    const g = normalize(goal);
    if (g.status === "cancelled") return "cancelled";
    if (isCompleted(g)) return "completed";
    if (isExpired(g, nowMs)) return "expired";
    return "active";
  }

  function summarize(goal, nowMs) {
    const g = normalize(goal);
    const total = progressTotal(g);
    const target = g.target_value;
    const status = statusOf(g, nowMs);
    return {
      total: Math.min(total, target),
      rawTotal: total,
      target: target,
      pct: target > 0 ? Math.min(100, Math.round((total / target) * 100)) : 0,
      remaining: Math.max(0, target - total),
      completed: status === "completed",
      status: status,
      label: TARGET_LABELS[g.target_type],
      unit: TARGET_UNITS[g.target_type]
    };
  }

  function labelOf(goal) {
    const g = normalize(goal);
    return `${TARGET_LABELS[g.target_type]} ${g.target_value}${TARGET_UNITS[g.target_type]} を ${DURATION_DAYS}日以内`;
  }

  function buildCreatePayload(userId, partnerId, targetType, targetValue, nowMs) {
    const type = TARGET_TYPES.indexOf(targetType) >= 0 ? targetType : "questions";
    const now = typeof nowMs === "number" ? nowMs : Date.now();
    const expires = new Date(now + DURATION_DAYS * 24 * 60 * 60 * 1000);
    return {
      creator_id: String(userId || ""),
      partner_id: String(partnerId || ""),
      target_type: type,
      target_value: Math.max(1, num(targetValue)),
      progress_creator: 0,
      progress_partner: 0,
      status: "active",
      expires_at: expires.toISOString()
    };
  }

  // 自分の側の進捗を更新する。questions/correct は加算、streak は大きい方を採用
  function applyProgress(goal, userId, amount) {
    const g = normalize(goal);
    const delta = Math.max(0, Math.floor(Number(amount) || 0));
    const isCreator = String(userId || "") === g.creator_id;
    const key = isCreator ? "progress_creator" : "progress_partner";
    const next = g.target_type === "streak"
      ? Math.max(g[key], delta)
      : g[key] + delta;
    g[key] = next;
    return { goal: g, total: progressTotal(g), patch: { [key]: next } };
  }

  root.LeapFriendGoals = {
    TARGET_TYPES: TARGET_TYPES,
    TARGET_LABELS: TARGET_LABELS,
    TARGET_UNITS: TARGET_UNITS,
    TARGET_PRESETS: TARGET_PRESETS,
    REWARD_COINS: REWARD_COINS,
    DURATION_DAYS: DURATION_DAYS,
    normalize: normalize,
    progressTotal: progressTotal,
    isCompleted: isCompleted,
    isExpired: isExpired,
    statusOf: statusOf,
    summarize: summarize,
    labelOf: labelOf,
    buildCreatePayload: buildCreatePayload,
    applyProgress: applyProgress
  };
})(typeof window !== "undefined" ? window : globalThis);
