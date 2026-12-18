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

  // 期間内の正解数。correctLog（日別の実際の正解数）を優先し、
  // 旧データで correctLog が無い日だけ expLog ÷ 10 で補う。
  function sumCorrectBetween(correctLog, expLog, from, to) {
    if (!from) return 0;
    const cl = (correctLog && typeof correctLog === "object") ? correctLog : {};
    const el = (expLog && typeof expLog === "object") ? expLog : {};
    const keys = new Set(
      Object.keys(cl).filter(k => /^\d{4}-\d{2}-\d{2}$/.test(k))
        .concat(Object.keys(el).filter(k => /^\d{4}-\d{2}-\d{2}$/.test(k)))
    );
    let total = 0;
    keys.forEach((k) => {
      if (k < from) return;
      if (to && k > to) return;
      if (Object.prototype.hasOwnProperty.call(cl, k)) total += num(cl[k]);
      else total += Math.floor(num(el[k]) / EXP_PER_CORRECT);
    });
    return total;
  }

  function weekCorrectOf(correctLog, expLog, today) {
    return sumCorrectBetween(correctLog, expLog, weekStart(today), today);
  }
  function monthCorrectOf(correctLog, expLog, today) {
    return sumCorrectBetween(correctLog, expLog, monthStart(today), today);
  }

  // ---- シーズン制・階級（R4） ----
  // シーズンは暦の四半期（1〜3月 / 4〜6月 / 7〜9月 / 10〜12月）
  function seasonInfo(today) {
    const d = parseDate(today);
    if (!d) return null;
    const year = d.getFullYear();
    const q = Math.floor(d.getMonth() / 3) + 1;
    const startMonth = (q - 1) * 3;
    const start = new Date(year, startMonth, 1);
    const nextStart = new Date(year, startMonth + 3, 1);
    const end = new Date(nextStart.getTime() - 86400000);
    return {
      key: year + "-Q" + q,
      name: year + " Q" + q,
      start: dateString(start),
      end: dateString(end),
      nextStart: dateString(nextStart)
    };
  }

  // 直前のシーズン（先月末を渡して求める）
  function prevSeasonInfo(today) {
    const cur = seasonInfo(today);
    if (!cur) return null;
    const start = parseDate(cur.start);
    start.setDate(start.getDate() - 1);
    return seasonInfo(dateString(start));
  }

  function seasonExpOf(expLog, today) {
    const s = seasonInfo(today);
    if (!s) return 0;
    return sumBetween(expLog, s.start, today);
  }

  function prevSeasonExpOf(expLog, today) {
    const p = prevSeasonInfo(today);
    if (!p) return 0;
    return sumBetween(expLog, p.start, p.end);
  }

  // 階級（週間EXPの上位%で決定）。上位ほど先頭。記号と称号IDはサーバーSQLと同じ定義。
  const SEASON_TIERS = [
    { key: "master", name: "マスター", icon: "👑", ratio: 0.01, prefixId: "pre_season_master", badgeClass: "bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200" },
    { key: "platinum", name: "プラチナ", icon: "💎", ratio: 0.05, prefixId: "pre_season_platinum", badgeClass: "bg-sky-50 text-sky-700 border-sky-200" },
    { key: "gold", name: "ゴールド", icon: "🥇", ratio: 0.15, prefixId: "pre_season_gold", badgeClass: "bg-amber-50 text-amber-700 border-amber-200" },
    { key: "silver", name: "シルバー", icon: "🥈", ratio: 0.35, prefixId: "", badgeClass: "bg-slate-100 text-slate-600 border-slate-200" },
    { key: "bronze", name: "ブロンズ", icon: "🥉", ratio: 1, prefixId: "", badgeClass: "bg-orange-50 text-orange-700 border-orange-200" }
  ];

  function tierByKey(key) {
    for (let i = 0; i < SEASON_TIERS.length; i += 1) {
      if (SEASON_TIERS[i].key === key) return SEASON_TIERS[i];
    }
    return SEASON_TIERS[SEASON_TIERS.length - 1];
  }

  // 参加者 n 人のうち rank 位（1始まり）の階級。上位1%以内は最小1人を保証する。
  function tierFor(rank, participants) {
    const n = num(participants);
    const r = num(rank);
    if (!n || !r) return tierByKey("bronze");
    for (let i = 0; i < SEASON_TIERS.length; i += 1) {
      const t = SEASON_TIERS[i];
      const cutoff = Math.max(1, Math.ceil(n * t.ratio));
      if (r <= cutoff) return t;
    }
    return tierByKey("bronze");
  }

  // 上位何%か（小数1位まで）
  function percentileOf(rank, participants) {
    const n = num(participants);
    const r = num(rank);
    if (!n || !r) return null;
    return Math.ceil((r / n) * 1000) / 10;
  }

  // シーズン終了時の限定称号（ゴールド以上に配布）
  function seasonAwardPrefixId(tierKey) {
    const t = tierByKey(tierKey);
    return t.ratio <= 0.15 ? t.prefixId : "";
  }

  // 旧データの移行用（EXP ÷ 10）。対戦報酬のEXPは正解数に含めないため、
  // 正解数の集計には sumCorrectBetween / weekCorrectOf / monthCorrectOf を使う。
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
    const season = seasonInfo(today);
    const prevSeason = prevSeasonInfo(today);
    return {
      exp: num(d.exp),
      weekExp: weekExp,
      monthExp: monthExp,
      weekCorrect: weekCorrectOf(d.correctLog, d.expLog, today),
      monthCorrect: monthCorrectOf(d.correctLog, d.expLog, today),
      seasonKey: season ? season.key : "",
      seasonExp: seasonExpOf(d.expLog, today),
      prevSeasonKey: prevSeason ? prevSeason.key : "",
      prevSeasonExp: prevSeasonExpOf(d.expLog, today),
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
    sumCorrectBetween: sumCorrectBetween,
    weekCorrectOf: weekCorrectOf,
    monthCorrectOf: monthCorrectOf,
    seasonInfo: seasonInfo,
    prevSeasonInfo: prevSeasonInfo,
    seasonExpOf: seasonExpOf,
    prevSeasonExpOf: prevSeasonExpOf,
    SEASON_TIERS: SEASON_TIERS,
    tierByKey: tierByKey,
    tierFor: tierFor,
    percentileOf: percentileOf,
    seasonAwardPrefixId: seasonAwardPrefixId,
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
