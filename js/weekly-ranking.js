/* ============================================================
   フレンド内の期間ランキング（今週 / 今月）の純粋ロジック
   ------------------------------------------------------------
   DOM に触らないので、ブラウザからも Node のテストからも使える。
   週は月曜はじまり、月は1日はじまり。日別の獲得EXP（userData.expLog）
   を合計する。正解数は日別の正解ログ（userData.correctLog）を合計する。
   旧データなど correctLog が無い日は expLog ÷ 10 で補う。
   ============================================================ */
(function (root) {
  const METRICS = [
    { key: "exp", label: "EXP", unit: "EXP" },
    { key: "correct", label: "正解数", unit: "問" }
  ];
  const PERIODS = [
    { key: "week", label: "今週" },
    { key: "month", label: "今月" }
  ];
  const EXP_PER_CORRECT = 10;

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

  // 月の開始日（1日）を "YYYY-MM-DD" で返す
  function monthStart(value) {
    const base = (value instanceof Date) ? new Date(value.getTime()) : parseDate(value);
    if (!base) return "";
    return dateString(new Date(base.getFullYear(), base.getMonth(), 1));
  }

  // 月キー "YYYY-MM"（称賛の重複防止に使う）
  function monthKey(value) {
    const d = parseDate(value) || ((value instanceof Date) ? value : null);
    if (!d) return "";
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1);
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

  // period を { from, to } に解決する
  //   "YYYY-MM-DD"（今日＝今週） / { period: "week"|"month", today } / { from, to }
  function resolveRange(period) {
    if (typeof period === "string") {
      return { from: weekStart(period), to: period };
    }
    const p = (period && typeof period === "object") ? period : {};
    const today = String(p.today || "");
    if (p.from && p.to) return { from: String(p.from), to: String(p.to) };
    if (p.period === "month" && today) return { from: monthStart(today), to: today };
    if (today) return { from: weekStart(today), to: today };
    return { from: "", to: "" };
  }

  // 1人分の期間成績。expLog は日別に獲得EXPを積む
  function periodStats(data, period) {
    const d = (data && typeof data === "object") ? data : {};
    const range = resolveRange(period);
    const dates = datesBetween(range.from, range.to);
    if (!dates.length) return { from: "", to: "", exp: 0, correct: 0, days: 0 };
    const expLog = (d.expLog && typeof d.expLog === "object") ? d.expLog : {};
    const correctLog = (d.correctLog && typeof d.correctLog === "object") ? d.correctLog : {};
    let exp = 0;
    let correct = 0;
    dates.forEach((k) => {
      const v = Number(expLog[k]);
      if (isFinite(v) && v > 0) exp += v;
      if (Object.prototype.hasOwnProperty.call(correctLog, k)) {
        const c = Number(correctLog[k]);
        if (isFinite(c) && c > 0) correct += c;
      } else {
        correct += Math.floor((isFinite(v) && v > 0 ? v : 0) / EXP_PER_CORRECT);
      }
    });
    return {
      from: range.from,
      to: range.to,
      exp: exp,
      correct: Math.round(correct),
      days: dates.length
    };
  }

  // 今週ぶん（後方互換の入口）
  function weeklyStats(data, todayStr) {
    return weekStats(data, todayStr);
  }

  function weekStats(data, todayStr) {
    const s = periodStats(data, { period: "week", today: todayStr });
    return { weekStart: s.from, exp: s.exp, correct: s.correct, days: s.days };
  }

  function monthlyStats(data, todayStr) {
    const s = periodStats(data, { period: "month", today: todayStr });
    return { monthStart: s.from, exp: s.exp, correct: s.correct, days: s.days };
  }

  // entries: [{ id, name, data, isSelf }] を metric（exp / correct）で並べる。同値は同順位
  // period は "YYYY-MM-DD"（今週）/ { period: "week"|"month", today } / { from, to }
  function buildRanking(entries, metric, period) {
    const key = (metric === "correct") ? "correct" : "exp";
    const rows = (Array.isArray(entries) ? entries : []).map((e) => {
      const src = (e && typeof e === "object") ? e : {};
      const s = periodStats(src.data, period);
      return {
        id: String(src.id || ""),
        name: String(src.name || ""),
        isSelf: !!src.isSelf,
        exp: s.exp,
        correct: s.correct,
        value: s[key]
      };
    }).filter((r) => r.id || r.name);
    rows.sort((x, y) => (y.value - x.value) || x.name.localeCompare(y.name, "ja"));
    let prevValue = null;
    let rank = 0;
    rows.forEach((r, i) => {
      if (prevValue === null || r.value !== prevValue) {
        rank = i + 1;
        prevValue = r.value;
      }
      r.rank = rank;
    });
    return rows;
  }

  // 期間の1位（0 のときは MVP なし）
  function topEntry(rows) {
    const list = Array.isArray(rows) ? rows : [];
    if (!list.length) return null;
    if (!(list[0].value > 0)) return null;
    return list[0];
  }

  function medal(rank) {
    if (rank === 1) return "🥇";
    if (rank === 2) return "🥈";
    if (rank === 3) return "🥉";
    return String(rank);
  }

  root.LeapWeeklyRanking = {
    METRICS: METRICS,
    PERIODS: PERIODS,
    EXP_PER_CORRECT: EXP_PER_CORRECT,
    weekStart: weekStart,
    monthStart: monthStart,
    monthKey: monthKey,
    datesBetween: datesBetween,
    resolveRange: resolveRange,
    periodStats: periodStats,
    weeklyStats: weeklyStats,
    monthlyStats: monthlyStats,
    buildRanking: buildRanking,
    topEntry: topEntry,
    medal: medal
  };
})(typeof window !== "undefined" ? window : globalThis);
