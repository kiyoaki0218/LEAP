/* ============================================================
   js/realtime-battle.js - リアルタイム対戦（B2）の純粋ロジック
   ------------------------------------------------------------
   battle_rooms 行:
     { id, host_id, guest_id, subject, range_label, question_ids,
       status, host_score, host_elapsed, host_at,
       guest_score, guest_elapsed, guest_at, winner_id,
       started_at, created_at, expires_at }
   status: waiting / ready / playing / completed / cancelled / expired
   Realtime チャンネル名: battle:<room_id>
   ============================================================ */
(function (root) {
  const SUBJECTS = ["leap", "kobun"];
  const STATUSES = ["waiting", "ready", "playing", "completed", "cancelled", "expired"];
  const RESULTS = ["win", "lose", "draw"];
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  function num(v) {
    const n = Number(v);
    return isFinite(n) && n >= 0 ? Math.floor(n) : 0;
  }

  function normalize(row) {
    const r = (row && typeof row === "object") ? row : {};
    const ids = Array.isArray(r.question_ids)
      ? r.question_ids.map(Number).filter(n => isFinite(n) && n > 0)
      : [];
    const hasHost = r.host_score !== null && r.host_score !== undefined && isFinite(Number(r.host_score));
    const hasGuest = r.guest_score !== null && r.guest_score !== undefined && isFinite(Number(r.guest_score));
    return {
      id: r.id != null ? String(r.id) : "",
      host_id: r.host_id || "",
      guest_id: r.guest_id || "",
      subject: SUBJECTS.indexOf(r.subject) >= 0 ? r.subject : "leap",
      range_label: r.range_label || "全範囲",
      question_ids: ids,
      status: STATUSES.indexOf(r.status) >= 0 ? r.status : "waiting",
      host_score: hasHost ? num(r.host_score) : null,
      host_elapsed: hasHost ? num(r.host_elapsed) : null,
      guest_score: hasGuest ? num(r.guest_score) : null,
      guest_elapsed: hasGuest ? num(r.guest_elapsed) : null,
      winner_id: r.winner_id || null,
      host_at: r.host_at || "",
      guest_at: r.guest_at || "",
      started_at: r.started_at || "",
      created_at: r.created_at || "",
      expires_at: r.expires_at || ""
    };
  }

  function channelName(id) {
    const roomId = String(id || "").trim();
    return roomId ? "battle:" + roomId : "";
  }

  // 入力（ルームIDそのもの / 招待URL / 途中まで貼ったURL）からルームIDを取り出す
  function parseRoomId(input) {
    const raw = String(input || "").trim();
    if (!raw) return "";
    if (UUID_RE.test(raw)) return raw;
    const m = /[?&](?:battle|realtime)=([0-9a-f-]{36})/i.exec(raw);
    if (m && UUID_RE.test(m[1])) return m[1];
    return "";
  }

  function isParticipant(row, userId) {
    const b = normalize(row);
    const uid = String(userId || "");
    return !!uid && (b.host_id === uid || b.guest_id === uid);
  }

  function isHost(row, userId) {
    return normalize(row).host_id === String(userId || "");
  }

  function isExpired(row, nowMs) {
    const b = normalize(row);
    if (b.status === "completed" || b.status === "cancelled" || b.status === "expired") return false;
    if (!b.expires_at) return false;
    const t = Date.parse(b.expires_at);
    if (!isFinite(t)) return false;
    return t <= (typeof nowMs === "number" ? nowMs : Date.now());
  }

  function statusOf(row, nowMs) {
    const b = normalize(row);
    if (b.status === "expired") return "expired";
    if (isExpired(b, nowMs)) return "expired";
    return b.status;
  }

  function canStart(row, userId) {
    const b = normalize(row);
    return !!b.id && b.host_id === String(userId || "") && !!b.guest_id && statusOf(b) === "ready";
  }

  function canCancel(row, userId) {
    const b = normalize(row);
    const st = statusOf(b);
    return !!b.id && b.host_id === String(userId || "") && (st === "waiting" || st === "ready");
  }

  function canJoin(row, userId) {
    const b = normalize(row);
    const uid = String(userId || "");
    const st = statusOf(b);
    if (!b.id || !uid || st === "expired" || st === "completed" || st === "cancelled") return false;
    if (b.host_id === uid) return false;
    return !b.guest_id || b.guest_id === uid;
  }

  // 自分の視点の対戦結果。勝敗判定は B1 と同じ（正解数→同点は時間→同じなら引き分け）
  function outcomeFor(row, userId) {
    const b = normalize(row);
    const uid = String(userId || "");
    const myIsHost = b.host_id === uid;
    const myIsGuest = b.guest_id === uid;
    if (!myIsHost && !myIsGuest) {
      return {
        allowed: false, isHost: false, status: statusOf(b),
        myScore: null, oppScore: null, myElapsed: null, oppElapsed: null,
        playedMine: false, playedOpp: false, result: null
      };
    }
    const myScore = myIsHost ? b.host_score : b.guest_score;
    const oppScore = myIsHost ? b.guest_score : b.host_score;
    const myElapsed = myIsHost ? b.host_elapsed : b.guest_elapsed;
    const oppElapsed = myIsHost ? b.guest_elapsed : b.host_elapsed;
    const playedMine = myScore !== null;
    const playedOpp = oppScore !== null;
    let result = null;
    if (b.status === "completed") {
      if (!b.winner_id) result = "draw";
      else result = b.winner_id === uid ? "win" : "lose";
    } else if (b.status === "cancelled") {
      result = "draw";
    }
    return {
      allowed: true,
      isHost: myIsHost,
      status: statusOf(b),
      myScore: myScore,
      oppScore: oppScore,
      myElapsed: myElapsed,
      oppElapsed: oppElapsed,
      playedMine: playedMine,
      playedOpp: playedOpp,
      result: RESULTS.indexOf(result) >= 0 ? result : null
    };
  }

  // 確定済みルームの決まり方: score（正解数）/ time（同点時のタイム差）/ draw（完全引き分け）/ ""（未確定）
  function decidedBy(row) {
    const b = normalize(row);
    if (b.status !== "completed") return "";
    if (b.host_score === null || b.guest_score === null) return "";
    if (b.host_score !== b.guest_score) return "score";
    if (b.host_elapsed === null || b.guest_elapsed === null) return "";
    if (b.host_elapsed !== b.guest_elapsed) return "time";
    return "draw";
  }

  function statusLabel(row, nowMs) {
    const b = normalize(row);
    const st = statusOf(b, nowMs);
    if (st === "waiting") return "相手の参加待ち";
    if (st === "ready") return "相手が参加しました";
    if (st === "playing") return "対戦中";
    if (st === "completed") return "対戦終了";
    if (st === "cancelled") return "キャンセル";
    if (st === "expired") return "期限切れ";
    return "";
  }

  root.LeapRealtimeBattle = {
    normalize: normalize,
    channelName: channelName,
    parseRoomId: parseRoomId,
    isParticipant: isParticipant,
    isHost: isHost,
    isExpired: isExpired,
    statusOf: statusOf,
    statusLabel: statusLabel,
    canStart: canStart,
    canCancel: canCancel,
    canJoin: canJoin,
    outcomeFor: outcomeFor,
    decidedBy: decidedBy
  };
})(typeof window !== "undefined" ? window : globalThis);
