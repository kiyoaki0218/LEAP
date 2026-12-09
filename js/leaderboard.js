/* ============================================================
   全国ランキング用の集計（純粋ロジック / DOM 非依存）
   ------------------------------------------------------------
   ランキングは Supabase の profiles.quick_stats に載せた公開集計だけを使う。
   ここでは「クライアント側で何を公開するか」を決める:
     exp       … 累計EXP
     weekExp   … 今週のEXP（userData.expLog の合計）
     monthExp  … 今月のEXP
     partStats … { "leap:1": { answered, correct }, "kobun:101": {...} }

   順位付けは supabase/migration_leaderboard.sql の get_leaderboard() が行う。
   ============================================================ */
(function (root) {
  "use strict";

  const EXP_PER_CORRECT = 10;

  function num(v) {
    const n = Number(v);
    return isFinite(n) && n > 0 ? n : 0;
  }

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

  // 月曜はじまりの週の開始日
  function weekStart(today) {
    const d = parseDate(today);
    if (!d) return "";
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return dateString(d);
  }

  // 月初
  function monthStart(today) {
    const d = parseDate(today);
    if (!d) return "";
    return dateString(new Date(d.getFullYear(), d.getMonth(), 1));
  }

  // from 〜 to（両端を含む・to を省くと上限なし）のEXP合計
  function sumBetween(expLog, from, to) {
    if (!expLog || typeof expLog !== "object" || !from) return 0;
    let total = 0;
    Object.keys(expLog).forEach((k) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) return;
      if (k < from) return;
      if (to && k > to) return;
      total += num(expLog[k]);
    });
    return total;
  }

  function weekExpOf(expLog, today) { return sumBetween(expLog, weekStart(today), today); }
  function monthExpOf(expLog, today) { return sumBetween(expLog, monthStart(today), today); }

  // EXP は正解1問につき EXP_PER_CORRECT のみ加算される（quests.js と同じ換算）
  function correctFromExp(exp) { return Math.floor(num(exp) / EXP_PER_CORRECT); }

  // 単語ID → {subject, part} の索引（ALL_WORDS から作る）
  function indexWords(words) {
    const map = {};
    (Array.isArray(words) ? words : []).forEach((w) => {
      if (!w || w.id == null) return;
      map[Number(w.id)] = { subject: (w.subject === "kobun" ? "kobun" : "leap"), part: Number(w.part) || 0 };
    });
    return map;
  }

  function partKey(word) {
    if (!word || !word.part) return "";
    return word.subject + ":" + word.part;
  }

  // wordStats を学科・Partごとに集計する（全スタイル合算）
  function partStatsOf(wordStats, wordsById) {
    const out = {};
    const stats = (wordStats && typeof wordStats === "object") ? wordStats : {};
    Object.keys(stats).forEach((id) => {
      const key = partKey(wordsById[Number(id)]);
      if (!key) return;
      const st = stats[id] || {};
      if (!out[key]) out[key] = { answered: 0, correct: 0 };
      out[key].answered += num(st.total);
      out[key].correct += num(st.correct);
    });
    return out;
  }

  // profiles.quick_stats に追加する公開集計
  function quickStatsExtras(data, wordsById, today) {
    const d = (data && typeof data === "object") ? data : {};
    const weekExp = weekExpOf(d.expLog, today);
    const monthExp = monthExpOf(d.expLog, today);
    return {
      exp: num(d.exp),
      weekExp: weekExp,
      monthExp: monthExp,
      weekCorrect: correctFromExp(weekExp),
      monthCorrect: correctFromExp(monthExp),
      partStats: partStatsOf(d.wordStats, wordsById || {})
    };
  }

  const LEAP_PART_FALLBACK = [1, 2, 3, 4, 5];

  // Part絞り込みの選択肢（全体＋LEAPのPart＋古文の章）
  function partScopes(leapParts, kobunParts) {
    const out = [{ key: "", label: "全体（学科を問わない）" }];
    const leaps = Array.isArray(leapParts) && leapParts.length ? leapParts : LEAP_PART_FALLBACK;
    leaps.forEach((p) => {
      const id = Number(typeof p === "object" ? p.id : p);
      if (!id) return;
      const desc = String((typeof p === "object" && (p.desc || p.name)) || "").replace(/^Part\s*\d+\s*/, "");
      out.push({ key: "leap:" + id, label: "LEAP Part " + id + (desc ? " " + desc : "") });
    });
    (Array.isArray(kobunParts) ? kobunParts : []).forEach((p) => {
      const id = Number(p && p.id);
      if (!id) return;
      out.push({ key: "kobun:" + id, label: "古文 " + (p.name || ("第" + id + "章")) });
    });
    return out;
  }

  // メトリックの表示単位
  function unitOf(metric) {
    return metric === "exp" ? " EXP" : "問";
  }

  // 全国ランキングの表示名。
  // 表示名を決めていないユーザーは profiles.display_name に「前称号＋後称号」が入る
  // （cloudDisplayName）。そのまま前称号・後称号を足すと名前が2倍になるため、
  // すでに称号だけが入っている場合はそのまま返す。
  function displayNameOf(row) {
    const r = (row && typeof row === "object") ? row : {};
    const pre = String(r.prefix || "");
    const suf = String(r.suffix || "");
    const raw = String(r.display_name || "");
    if (!raw) return (pre || suf) ? (pre + suf) : "LEAPユーザー";
    if (raw === pre + suf || raw === pre || raw === suf) return raw;
    return pre + raw + suf;
  }

  root.LeapLeaderboard = {
    EXP_PER_CORRECT: EXP_PER_CORRECT,
    weekStart: weekStart,
    monthStart: monthStart,
    weekExpOf: weekExpOf,
    monthExpOf: monthExpOf,
    correctFromExp: correctFromExp,
    indexWords: indexWords,
    partKey: partKey,
    partStatsOf: partStatsOf,
    quickStatsExtras: quickStatsExtras,
    partScopes: partScopes,
    unitOf: unitOf,
    displayNameOf: displayNameOf
  };
})(typeof window !== "undefined" ? window : globalThis);
