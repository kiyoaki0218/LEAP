/* ============================================================
   js/friend-battles.js - 非同期1対1対戦（S3/B1）の純粋ロジック
   ------------------------------------------------------------
   friend_battles 行:
     { id, challenger_id, opponent_id, subject, range_label,
       question_ids, status, challenger_score, challenger_elapsed,
       opponent_score, opponent_elapsed, winner_id, created_at, expires_at }
   status: pending / accepted / completed / expired / declined
   ============================================================ */
(function (root) {
  const QUESTION_COUNT = 10;
  const DURATION_DAYS = 7;
  const SUBJECTS = ["leap", "kobun"];
  const STATUSES = ["pending", "accepted", "completed", "expired", "declined"];
  const MAX_SCORE = 10;
  const MAX_ELAPSED = 7200;
  // 対戦報酬: 勝利 100 Coin + 50 EXP / 引き分け 50 Coin + 25 EXP / 敗北 0
  const REWARD_WIN = { coins: 100, exp: 50 };
  const REWARD_DRAW = { coins: 50, exp: 25 };

  function num(v) {
    const n = Number(v);
    return isFinite(n) && n >= 0 ? Math.floor(n) : 0;
  }

  function normalize(row) {
    const r = (row && typeof row === "object") ? row : {};
    const ids = Array.isArray(r.question_ids)
      ? r.question_ids.map(Number).filter(n => isFinite(n) && n > 0)
      : [];
    const hasChallengerScore = r.challenger_score !== null && r.challenger_score !== undefined && isFinite(Number(r.challenger_score));
    const hasOpponentScore = r.opponent_score !== null && r.opponent_score !== undefined && isFinite(Number(r.opponent_score));
    return {
      id: r.id != null ? String(r.id) : "",
      challenger_id: r.challenger_id || "",
      opponent_id: r.opponent_id || "",
      subject: SUBJECTS.indexOf(r.subject) >= 0 ? r.subject : "leap",
      range_label: r.range_label || "全範囲",
      question_ids: ids,
      status: STATUSES.indexOf(r.status) >= 0 ? r.status : "pending",
      challenger_score: hasChallengerScore ? num(r.challenger_score) : null,
      challenger_elapsed: hasChallengerScore ? num(r.challenger_elapsed) : null,
      opponent_score: hasOpponentScore ? num(r.opponent_score) : null,
      opponent_elapsed: hasOpponentScore ? num(r.opponent_elapsed) : null,
      winner_id: r.winner_id || null,
      rewarded_challenger: r.rewarded_challenger === true,
      rewarded_opponent: r.rewarded_opponent === true,
      challenger_at: r.challenger_at || "",
      opponent_at: r.opponent_at || "",
      created_at: r.created_at || "",
      expires_at: r.expires_at || ""
    };
  }

  function isExpired(row, nowMs) {
    const b = normalize(row);
    if (b.status === "completed" || b.status === "declined") return false;
    if (b.status === "expired") return true;
    if (!b.expires_at) return false;
    const t = Date.parse(b.expires_at);
    if (!isFinite(t)) return false;
    return t <= (typeof nowMs === "number" ? nowMs : Date.now());
  }

  function statusOf(row, nowMs) {
    const b = normalize(row);
    if (b.status === "completed" || b.status === "declined") return b.status;
    if (isExpired(b, nowMs)) return "expired";
    return b.status;
  }

  function buildCreatePayload(challengerId, opponentId, subject, rangeLabel, questionIds, nowMs) {
    const ids = (Array.isArray(questionIds) ? questionIds : [])
      .map(Number).filter(n => isFinite(n) && n > 0);
    const now = typeof nowMs === "number" ? nowMs : Date.now();
    return {
      challenger_id: String(challengerId || ""),
      opponent_id: String(opponentId || ""),
      subject: SUBJECTS.indexOf(subject) >= 0 ? subject : "leap",
      range_label: String(rangeLabel || "全範囲").slice(0, 60),
      question_ids: ids,
      status: "pending",
      expires_at: new Date(now + DURATION_DAYS * 24 * 60 * 60 * 1000).toISOString()
    };
  }

  // pool から重複なしで count 語の ID を選ぶ
  function pickQuestionIds(pool, count, randomFn) {
    const ids = [];
    const seen = new Set();
    (Array.isArray(pool) ? pool : []).forEach((w) => {
      const id = Number(w && w.id);
      if (isFinite(id) && id > 0 && !seen.has(id)) {
        seen.add(id);
        ids.push(id);
      }
    });
    const rnd = typeof randomFn === "function" ? randomFn : Math.random;
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      const tmp = ids[i]; ids[i] = ids[j]; ids[j] = tmp;
    }
    const n = Math.max(1, num(count) || QUESTION_COUNT);
    return ids.slice(0, n);
  }

  // 高い正解数が勝ち。同点なら短い時間（秒）が勝ち。両方同じなら引き分け（null）
  function decideWinner(challengerScore, challengerElapsed, opponentScore, opponentElapsed, challengerId, opponentId) {
    const cs = num(challengerScore);
    const os = num(opponentScore);
    if (cs > os) return challengerId || "challenger";
    if (os > cs) return opponentId || "opponent";
    const ce = num(challengerElapsed);
    const oe = num(opponentElapsed);
    if (ce < oe) return challengerId || "challenger";
    if (oe < ce) return opponentId || "opponent";
    return null;
  }

  function outcomeFor(row, userId) {
    const b = normalize(row);
    const uid = String(userId || "");
    const isChallenger = uid && uid === b.challenger_id;
    const isOpponent = uid && uid === b.opponent_id;
    const status = statusOf(b);
    const myScore = isChallenger ? b.challenger_score : (isOpponent ? b.opponent_score : null);
    const oppScore = isChallenger ? b.opponent_score : (isOpponent ? b.challenger_score : null);
    const myElapsed = isChallenger ? b.challenger_elapsed : (isOpponent ? b.opponent_elapsed : null);
    const oppElapsed = isChallenger ? b.opponent_elapsed : (isOpponent ? b.challenger_elapsed : null);
    let result = "pending";
    if (status === "completed") {
      if (!b.winner_id) result = "draw";
      else if (b.winner_id === uid) result = "win";
      else result = "lose";
    } else if (status === "expired") result = "expired";
    else if (status === "declined") result = "declined";
    return {
      isChallenger: isChallenger,
      isOpponent: isOpponent,
      role: isChallenger ? "challenger" : (isOpponent ? "opponent" : ""),
      status: status,
      myScore: myScore,
      oppScore: oppScore,
      myElapsed: myElapsed,
      oppElapsed: oppElapsed,
      playedMine: myScore !== null && myScore !== undefined,
      playedOpp: oppScore !== null && oppScore !== undefined,
      result: result,
      winnerId: b.winner_id || null
    };
  }

  // 自分がまだ挑戦できるか
  function canPlay(row, userId, nowMs) {
    const b = normalize(row);
    const o = outcomeFor(b, userId);
    if (!o.role) return false;
    if (o.status === "expired" || o.status === "declined") return false;
    if (o.playedMine) return false;
    return true;
  }

  // 勝敗確定後にもらえる報酬。両者そろって completed かつ実際に勝った/引き分けのときだけ対象
  function rewardFor(row, userId) {
    const b = normalize(row);
    const uid = String(userId || "");
    const status = statusOf(b);
    const isParticipant = uid && (uid === b.challenger_id || uid === b.opponent_id);
    const bothScores = b.challenger_score !== null && b.opponent_score !== null;
    if (status !== "completed" || !isParticipant || !bothScores) {
      return { eligible: false, coins: 0, exp: 0, reason: status === "completed" ? "not_eligible" : "unfinished" };
    }
    const claimed = uid === b.challenger_id ? b.rewarded_challenger : b.rewarded_opponent;
    if (claimed) return { eligible: false, coins: 0, exp: 0, reason: "claimed" };
    if (!b.winner_id) return { eligible: true, coins: REWARD_DRAW.coins, exp: REWARD_DRAW.exp, reason: "draw" };
    if (b.winner_id === uid) return { eligible: true, coins: REWARD_WIN.coins, exp: REWARD_WIN.exp, reason: "win" };
    return { eligible: false, coins: 0, exp: 0, reason: "lose" };
  }

  function pad2(n) { return (n < 10 ? "0" : "") + n; }
  function localDateString(d) { return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()); }

  // 今週（月曜 00:00 ローカル時刻〜来週月曜未満）の範囲
  function weekRange(nowMs) {
    const now = new Date(typeof nowMs === "number" ? nowMs : Date.now());
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const diff = (start.getDay() + 6) % 7; // 月曜=0
    start.setDate(start.getDate() - diff);
    const end = new Date(start.getTime());
    end.setDate(end.getDate() + 7);
    const todayStr = localDateString(now);
    return { startMs: start.getTime(), endMs: end.getTime(), from: localDateString(start), to: todayStr };
  }

  // 週間対戦リーグ: 今週確定した対戦から勝点（勝=3 / 分=1 / 負=0）を集計して順位を付ける
  // players: [{ id, name, isSelf }]
  function weeklyLeague(battles, players, nowMs) {
    const range = weekRange(nowMs);
    const list = Array.isArray(players) ? players : [];
    const rows = list.map((p) => ({
      id: String((p && p.id) || ""),
      name: String((p && p.name) || "学習者"),
      isSelf: !!(p && p.isSelf),
      points: 0, wins: 0, draws: 0, losses: 0, played: 0
    }));
    const byId = {};
    rows.forEach((r) => { if (r.id) byId[r.id] = r; });
    const completed = (Array.isArray(battles) ? battles : [])
      .map((raw) => ({ b: normalize(raw), t: battleSortTime(raw) }))
      .filter((x) => x.b.status === "completed" && x.t >= range.startMs && x.t < range.endMs);
    completed.forEach(({ b }) => {
      [b.challenger_id, b.opponent_id].forEach((uid) => {
        const row = byId[uid];
        if (!row) return;
        const o = outcomeFor(b, uid);
        row.played += 1;
        if (o.result === "win") { row.wins += 1; row.points += 3; }
        else if (o.result === "draw") { row.draws += 1; row.points += 1; }
        else if (o.result === "lose") { row.losses += 1; }
      });
    });
    rows.sort((a, b) =>
      (b.points - a.points)
      || (b.wins - a.wins)
      || (b.draws - a.draws)
      || (a.losses - b.losses)
      || (a.isSelf ? -1 : (b.isSelf ? 1 : 0))
      || String(a.name).localeCompare(String(b.name))
    );
    let lastPoints = null;
    let lastRank = 0;
    rows.forEach((r, i) => {
      if (lastPoints === null || r.points !== lastPoints) {
        lastRank = i + 1;
        lastPoints = r.points;
      }
      r.rank = lastRank;
    });
    return {
      from: range.from,
      to: range.to,
      rows: rows,
      battles: completed.length
    };
  }

  function battleSortTime(row) {
    const r = (row && typeof row === "object") ? row : {};
    const times = [r.opponent_at, r.challenger_at, r.created_at]
      .map(v => v ? Date.parse(v) : NaN)
      .filter(t => isFinite(t));
    return times.length ? Math.max.apply(null, times) : 0;
  }

  // 2人（自分と相手）の通算対戦戦績と現在の連勝・連敗（因縁表示）
  function headToHead(battles, userId, opponentId) {
    const uid = String(userId || "");
    const oid = String(opponentId || "");
    if (!uid || !oid || uid === oid) {
      return { total: 0, wins: 0, losses: 0, draws: 0, winRate: 0, currentStreak: 0, streakType: "", lastResult: "" };
    }
    const rows = (Array.isArray(battles) ? battles : [])
      .filter((raw) => {
        const b = normalize(raw);
        const pair = (b.challenger_id === uid && b.opponent_id === oid) || (b.challenger_id === oid && b.opponent_id === uid);
        return pair && b.status === "completed" && b.winner_id !== undefined;
      })
      .map((raw, idx) => ({ row: raw, t: battleSortTime(raw), idx: idx }))
      .sort((a, b) => (a.t - b.t) || (a.idx - b.idx));
    let wins = 0, losses = 0, draws = 0;
    let currentStreak = 0, streakType = "", lastResult = "";
    rows.forEach((item) => {
      const o = outcomeFor(item.row, uid);
      if (o.status !== "completed") return;
      lastResult = o.result;
      if (o.result === "win") {
        wins += 1;
        currentStreak = streakType === "win" ? currentStreak + 1 : 1;
        streakType = "win";
      } else if (o.result === "lose") {
        losses += 1;
        currentStreak = streakType === "lose" ? currentStreak + 1 : 1;
        streakType = "lose";
      } else if (o.result === "draw") {
        draws += 1;
        currentStreak = 0;
        streakType = "";
      }
    });
    const total = wins + losses + draws;
    const decided = wins + losses;
    return {
      total: total,
      wins: wins,
      losses: losses,
      draws: draws,
      winRate: decided > 0 ? Math.round((wins / decided) * 100) : 0,
      currentStreak: currentStreak,
      streakType: streakType,
      lastResult: lastResult
    };
  }

  // 自分が断れるか（相手からの挑戦で、自分がまだプレイしていない pending）
  function canDecline(row, userId) {
    const b = normalize(row);
    const o = outcomeFor(b, userId);
    return o.isOpponent && o.status === "pending" && !o.playedMine;
  }

  root.LeapFriendBattles = {
    QUESTION_COUNT: QUESTION_COUNT,
    DURATION_DAYS: DURATION_DAYS,
    SUBJECTS: SUBJECTS,
    STATUSES: STATUSES,
    MAX_SCORE: MAX_SCORE,
    MAX_ELAPSED: MAX_ELAPSED,
    REWARD_WIN: REWARD_WIN,
    REWARD_DRAW: REWARD_DRAW,
    normalize: normalize,
    isExpired: isExpired,
    statusOf: statusOf,
    buildCreatePayload: buildCreatePayload,
    pickQuestionIds: pickQuestionIds,
    decideWinner: decideWinner,
    outcomeFor: outcomeFor,
    canPlay: canPlay,
    rewardFor: rewardFor,
    weekRange: weekRange,
    weeklyLeague: weeklyLeague,
    headToHead: headToHead,
    canDecline: canDecline
  };
})(typeof window !== "undefined" ? window : globalThis);
