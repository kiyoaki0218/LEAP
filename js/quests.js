/* ============================================================
   デイリー＆ウィークリークエスト（計画書 Phase 2 の ⑦）
   ------------------------------------------------------------
   DOM に触らない純粋ロジック。ブラウザからも Node のテストからも使える。

   進捗は既存の記録から求める（追加のカウンタを持たない）。
     answers … userData.dailyLog（日別の解答数。正誤共通）
     correct … userData.correctLog（日別の正解数。旧データは expLog ÷ 10 で補う）
     quizzes … userData.quizLog（日別のクイズ完走数）
   週は月曜はじまり。達成したクエストは userData.quests に記録し、
   同じ期間のあいだ二重にコインを付与しない。
   ============================================================ */
(function (root) {
  const EXP_PER_CORRECT = 10;

  const DAILY_QUESTS = [
    { id: "daily_answers", icon: "✍️", title: "20問に解答する", kind: "answers", target: 20, unit: "問", reward: 30 },
    { id: "daily_correct", icon: "🎯", title: "15問正解する", kind: "correct", target: 15, unit: "問", reward: 40 },
    { id: "daily_quiz", icon: "🏁", title: "クイズを1回やりきる", kind: "quizzes", target: 1, unit: "回", reward: 30 }
  ];

  const WEEKLY_QUESTS = [
    { id: "weekly_answers", icon: "📚", title: "100問に解答する", kind: "answers", target: 100, unit: "問", reward: 100 },
    { id: "weekly_correct", icon: "🌟", title: "70問正解する", kind: "correct", target: 70, unit: "問", reward: 120 },
    { id: "weekly_days", icon: "🔥", title: "4日学習する", kind: "days", target: 4, unit: "日", reward: 80 }
  ];

  function pad2(n) { return (n < 10 ? "0" : "") + n; }

  function dateString(d) {
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  }

  function parseDate(value) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ""));
    if (!m) return null;
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return isNaN(d.getTime()) ? null : d;
  }

  // 週の開始日（月曜）を "YYYY-MM-DD" で返す
  function weekStart(value) {
    const base = (value instanceof Date) ? new Date(value.getTime()) : parseDate(value);
    if (!base) return "";
    const diff = (base.getDay() + 6) % 7; // 月曜=0, 日曜=6
    base.setDate(base.getDate() - diff);
    return dateString(base);
  }

  // start 〜 end（両端を含む）の日付文字列の配列
  function datesBetween(startStr, endStr) {
    const start = parseDate(startStr);
    const end = parseDate(endStr);
    if (!start || !end) return [];
    const out = [];
    const cur = new Date(start.getTime());
    while (cur.getTime() <= end.getTime()) {
      out.push(dateString(cur));
      cur.setDate(cur.getDate() + 1);
      if (out.length > 400) break;
    }
    return out;
  }

  function num(value) {
    const n = Number(value);
    return isFinite(n) && n > 0 ? n : 0;
  }

  // 保存状態を整える。日付・週が変わっていれば、その期間の達成記録をリセットする
  function normalize(state, today) {
    const s = (state && typeof state === "object") ? state : {};
    const day = String(today || "");
    const out = {
      dailyDate: String(s.dailyDate || ""),
      daily: Array.isArray(s.daily) ? s.daily.filter(it => it && it.id) : [],
      weeklyStart: String(s.weeklyStart || ""),
      weekly: Array.isArray(s.weekly) ? s.weekly.filter(it => it && it.id) : []
    };
    const ws = day ? weekStart(day) : "";
    if (!day || out.dailyDate !== day) {
      out.dailyDate = day;
      out.daily = [];
    }
    if (!ws || out.weeklyStart !== ws) {
      out.weeklyStart = ws;
      out.weekly = [];
    }
    return out;
  }

  // 今日・今週の進捗値
  function counters(data, today) {
    const d = (data && typeof data === "object") ? data : {};
    const day = String(today || "");
    const dailyLog = (d.dailyLog && typeof d.dailyLog === "object") ? d.dailyLog : {};
    const expLog = (d.expLog && typeof d.expLog === "object") ? d.expLog : {};
    const correctLog = (d.correctLog && typeof d.correctLog === "object") ? d.correctLog : {};
    const quizLog = (d.quizLog && typeof d.quizLog === "object") ? d.quizLog : {};
    const correctOn = (k) => {
      if (Object.prototype.hasOwnProperty.call(correctLog, k)) return num(correctLog[k]);
      return Math.floor(num(expLog[k]) / EXP_PER_CORRECT);
    };
    const start = day ? weekStart(day) : "";
    const days = start ? datesBetween(start, day) : [];
    let weekAnswers = 0;
    let weekCorrect = 0;
    let weekDays = 0;
    days.forEach((k) => {
      const a = num(dailyLog[k]);
      weekAnswers += a;
      if (a > 0) weekDays += 1;
      weekCorrect += correctOn(k);
    });
    return {
      daily: {
        answers: num(dailyLog[day]),
        correct: correctOn(day),
        quizzes: num(quizLog[day])
      },
      weekly: { answers: weekAnswers, correct: weekCorrect, days: weekDays }
    };
  }

  function buildRows(defs, claimedList, values) {
    const claimed = new Set((Array.isArray(claimedList) ? claimedList : []).map(it => it && it.id));
    return defs.map((def) => {
      const raw = num(values[def.kind]);
      return {
        id: def.id,
        icon: def.icon,
        title: def.title,
        unit: def.unit,
        target: def.target,
        reward: def.reward,
        progress: Math.min(def.target, raw),
        done: raw >= def.target,
        claimed: claimed.has(def.id)
      };
    });
  }

  // 状態と学習データから、各行の進捗・新規達成を求める。
  // 戻り値の state を保存すると次回から二重付与しない。
  function evaluate(state, data, today) {
    const normalized = normalize(state, today);
    const c = counters(data, today);
    const daily = buildRows(DAILY_QUESTS, normalized.daily, c.daily);
    const weekly = buildRows(WEEKLY_QUESTS, normalized.weekly, c.weekly);
    const rewards = [];
    const claim = (rows, bucket, period) => {
      rows.forEach((row) => {
        if (!row.done || row.claimed) return;
        bucket.push({ id: row.id, at: String(today || "") });
        row.claimed = true;
        rewards.push({ period: period, id: row.id, title: row.title, reward: row.reward, icon: row.icon });
      });
    };
    claim(daily, normalized.daily, "daily");
    claim(weekly, normalized.weekly, "weekly");
    return {
      state: normalized,
      daily: daily,
      weekly: weekly,
      rewards: rewards,
      coins: rewards.reduce((sum, r) => sum + num(r.reward), 0),
      allDailyDone: daily.every(r => r.claimed),
      dailyDoneCount: daily.filter(r => r.claimed).length,
      weeklyDoneCount: weekly.filter(r => r.claimed).length
    };
  }

  root.LeapQuests = {
    DAILY_QUESTS: DAILY_QUESTS,
    WEEKLY_QUESTS: WEEKLY_QUESTS,
    EXP_PER_CORRECT: EXP_PER_CORRECT,
    weekStart: weekStart,
    datesBetween: datesBetween,
    normalize: normalize,
    counters: counters,
    evaluate: evaluate
  };
})(typeof window !== "undefined" ? window : globalThis);
