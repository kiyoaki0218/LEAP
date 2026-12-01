/* ============================================================
   フレンド内の週間ランキング（EXP / 正解数）の純粋ロジック
   ------------------------------------------------------------
   DOM に触らないので、ブラウザからも Node のテストからも使える。
   週は月曜はじまり。日別の獲得EXP（userData.expLog）を合計し、
   正解数は「1問正解 = 10 EXP」で換算する（EXPは正解時のみ加算）。
   ============================================================ */
(function (root) {
  const METRICS = [
    { key: "exp", label: "EXP", unit: "EXP" },
    { key: "correct", label: "正解数", unit: "問" }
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

  // 1人分の今週の成績。expLog は日別に獲得EXPを積む
  function weeklyStats(data, todayStr) {
    const d = (data && typeof data === "object") ? data : {};
    const start = weekStart(todayStr);
    const end = parseDate(todayStr) ? dateString(parseDate(todayStr)) : "";
    if (!start || !end) return { weekStart: "", exp: 0, correct: 0, days: 0 };
    const dates = datesBetween(start, end);
    const expLog = (d.expLog && typeof d.expLog === "object") ? d.expLog : {};
    let exp = 0;
    dates.forEach((k) => {
      const v = Number(expLog[k]);
      if (isFinite(v) && v > 0) exp += v;
    });
    return {
      weekStart: start,
      exp: exp,
      correct: Math.round(exp / EXP_PER_CORRECT),
      days: dates.length
    };
  }

  // entries: [{ id, name, data, isSelf }] を metric（exp / correct）で並べる。同値は同順位
  function buildRanking(entries, metric, todayStr) {
    const key = (metric === "correct") ? "correct" : "exp";
    const rows = (Array.isArray(entries) ? entries : []).map((e) => {
      const src = (e && typeof e === "object") ? e : {};
      const s = weeklyStats(src.data, todayStr);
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

  function medal(rank) {
    if (rank === 1) return "🥇";
    if (rank === 2) return "🥈";
    if (rank === 3) return "🥉";
    return String(rank);
  }

  root.LeapWeeklyRanking = {
    METRICS: METRICS,
    EXP_PER_CORRECT: EXP_PER_CORRECT,
    weekStart: weekStart,
    datesBetween: datesBetween,
    weeklyStats: weeklyStats,
    buildRanking: buildRanking,
    medal: medal
  };
})(typeof window !== "undefined" ? window : globalThis);
