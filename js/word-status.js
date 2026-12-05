/* ============================================================
   学習状況の判定・集計（純粋ロジック / DOM 非依存）
   ------------------------------------------------------------
   辞典・学習記録・ロードマップ・フレンド比較が同じ定義を使うための土台。
   ブラウザからも Node のテスト（tests/word-status.test.js）からも呼べる。

   語ごとの記録（userData.wordStats[id]）:
     { correct, total, jaToEnStats?, byStyle? }
       correct/total … 全スタイル合算（従来どおり・後方互換）
       jaToEnStats   … 和英4択の別枠（従来の記録）
       byStyle       … { normal|context|listening|spelling|ja_to_en: { correct, total } }

   旧データ（byStyle が無い）は「和英だけ jaToEnStats で分離し、残りは通常4択」とみなす。
   ============================================================ */
(function (root) {
  const STYLES = ["normal", "context", "listening", "spelling", "ja_to_en", "chunk"];
  const STYLE_LABELS = {
    normal: "通常4択（英→日）",
    context: "例文",
    listening: "リスニング",
    spelling: "スペル",
    ja_to_en: "和英（日→英）",
    chunk: "チャンク（語法）"
  };
  const STYLE_SHORT = {
    normal: "通常",
    context: "例文",
    listening: "音声",
    spelling: "スペル",
    ja_to_en: "和英",
    chunk: "チャンク"
  };

  // 旧マスター相当（この条件を満たすと「定着」以上）
  const SETTLED_MIN_CORRECT = 3;
  const SETTLED_MIN_PCT = 90;
  // マスターは「英→日・日→英の両方」で条件を満たすことが必要（計画書 R6）。
  // 片方向だけの旧マスターは「定着（settled）」として残る。
  const STRICT_MASTER = true;

  function num(v) {
    const n = Number(v);
    return isFinite(n) && n > 0 ? n : 0;
  }

  function pct(correct, total) {
    return total > 0 ? Math.round((correct / total) * 100) : 0;
  }

  function emptyStyles() {
    const out = {};
    STYLES.forEach((s) => { out[s] = { correct: 0, total: 0 }; });
    return out;
  }

  // 分野（出題スタイル）別の内訳。旧データもここで正規化する
  function byStyleOf(stat) {
    const out = emptyStyles();
    if (!stat || typeof stat !== "object") return out;
    if (stat.byStyle && typeof stat.byStyle === "object") {
      STYLES.forEach((s) => {
        const v = stat.byStyle[s];
        if (v && typeof v === "object") out[s] = { correct: num(v.correct), total: num(v.total) };
      });
      // byStyle には和英の記録も含まれる（jaToEnStats との二重計上はしない）
      return out;
    }
    const totalAll = num(stat.total);
    const correctAll = num(stat.correct);
    const ja = (stat.jaToEnStats && typeof stat.jaToEnStats === "object") ? stat.jaToEnStats : null;
    const jaTotal = ja ? Math.min(num(ja.total), totalAll) : 0;
    const jaCorrect = ja ? Math.min(num(ja.correct), correctAll) : 0;
    out.ja_to_en = { correct: jaCorrect, total: jaTotal };
    out.normal = { correct: Math.max(0, correctAll - jaCorrect), total: Math.max(0, totalAll - jaTotal) };
    return out;
  }

  // 英→日 / 日→英 の2方向
  function directionStats(stat) {
    const by = byStyleOf(stat);
    const enToJa = { correct: 0, total: 0 };
    // チャンクは英単語の綴りを問わない語法問題なので、英→日/日→英のどちらにも数えない
    ["normal", "context", "listening", "spelling"].forEach((s) => {
      enToJa.correct += by[s].correct;
      enToJa.total += by[s].total;
    });
    return { enToJa: enToJa, jaToEn: { correct: by.ja_to_en.correct, total: by.ja_to_en.total } };
  }

  // 分野別サマリ（辞典一覧の代表値・単語詳細の内訳）
  function summaryOf(stat) {
    const by = byStyleOf(stat);
    const played = STYLES.filter((s) => by[s].total > 0);
    let total = 0;
    let correct = 0;
    STYLES.forEach((s) => { total += by[s].total; correct += by[s].correct; });
    if (!played.length) {
      return { played: [], unplayed: STYLES.slice(), avg: null, weakest: null, byStyle: by, total: 0, correct: 0 };
    }
    let sum = 0;
    let weakest = null;
    played.forEach((s) => {
      const p = pct(by[s].correct, by[s].total);
      sum += p;
      if (!weakest || p < weakest.pct) {
        weakest = { style: s, label: STYLE_LABELS[s], short: STYLE_SHORT[s], pct: p };
      }
    });
    return {
      played: played,
      unplayed: STYLES.filter((s) => by[s].total === 0),
      avg: Math.round(sum / played.length),
      weakest: weakest,
      byStyle: by,
      total: total,
      correct: correct
    };
  }

  // 5段階: unlearned / weak / learning / settled / mastered
  function statusOf(stat, opts) {
    const o = opts || {};
    const strict = (o.strictMaster != null) ? !!o.strictMaster : STRICT_MASTER;
    const total = num(stat && stat.total);
    if (!total) return "unlearned";
    const correct = num(stat.correct);
    const p = pct(correct, total);
    if (p < 50) return "weak";
    if (!(correct >= SETTLED_MIN_CORRECT && p >= SETTLED_MIN_PCT)) {
      return correct >= 1 ? "learning" : "weak";
    }
    if (!strict) return "mastered";
    const dirs = directionStats(stat);
    const en = dirs.enToJa;
    const ja = dirs.jaToEn;
    const both = en.correct >= SETTLED_MIN_CORRECT && pct(en.correct, en.total) >= SETTLED_MIN_PCT
      && ja.correct >= SETTLED_MIN_CORRECT && pct(ja.correct, ja.total) >= SETTLED_MIN_PCT;
    return both ? "mastered" : "settled";
  }

  // 旧マスター（＝定着）の基準を満たすか。
  // ロードマップの「残り語数」や Part 別の進捗はこの基準で数える（従来と同じ数え方）。
  function isSettled(stat) {
    const total = num(stat && stat.total);
    if (!total) return false;
    return num(stat.correct) >= SETTLED_MIN_CORRECT
      && pct(num(stat.correct), total) >= SETTLED_MIN_PCT;
  }

  // 語ごとの状態の件数（実績の「両方向マスター」などが使う）
  function countStatuses(wordStats, opts) {
    const out = { unlearned: 0, weak: 0, learning: 0, settled: 0, mastered: 0 };
    const stats = (wordStats && typeof wordStats === "object") ? wordStats : {};
    Object.keys(stats).forEach((id) => {
      const s = statusOf(stats[id], opts);
      if (out[s] != null) out[s] += 1;
    });
    return out;
  }

  // マスターまであと何が足りないか（1行サマリ用）
  function nextStep(stat, opts) {
    const o = opts || {};
    const strict = (o.strictMaster != null) ? !!o.strictMaster : STRICT_MASTER;
    const total = num(stat && stat.total);
    if (!total) return "はじめて解く";
    const correct = num(stat.correct);
    const p = pct(correct, total);
    if (correct < SETTLED_MIN_CORRECT) return "あと" + (SETTLED_MIN_CORRECT - correct) + "回正解";
    if (p < SETTLED_MIN_PCT) return "正答率 " + p + "%（90%以上で定着）";
    if (!strict) return "マスター済み";
    const dirs = directionStats(stat);
    const en = dirs.enToJa;
    const ja = dirs.jaToEn;
    if (!ja.total) return "和英（日→英）が未プレイ";
    if (ja.correct < SETTLED_MIN_CORRECT) return "和英 あと" + (SETTLED_MIN_CORRECT - ja.correct) + "回正解";
    if (pct(ja.correct, ja.total) < SETTLED_MIN_PCT) return "和英 " + pct(ja.correct, ja.total) + "%";
    if (pct(en.correct, en.total) < SETTLED_MIN_PCT) return "英→日 " + pct(en.correct, en.total) + "%";
    if (en.correct < SETTLED_MIN_CORRECT) return "英→日 あと" + (SETTLED_MIN_CORRECT - en.correct) + "回正解";
    return "マスター済み";
  }

  // 解答を1件記録する（byStyle の加算と、旧データの引き継ぎ）。
  // byStyle が無い語はいまの合算値から内訳を作ってから加算する
  // （過去の内訳は復元できないため、和英は jaToEnStats、残りは通常4択として寄せる）。
  // total / correct（全スタイル合算）の加算は呼び出し側の既存処理に任せる。
  function recordAnswer(stat, style, isCorrect) {
    const s = (stat && typeof stat === "object") ? stat : {};
    if (!s.byStyle || typeof s.byStyle !== "object") s.byStyle = byStyleOf(s);
    const key = STYLES.indexOf(style) >= 0 ? style : "normal";
    const cur = (s.byStyle[key] && typeof s.byStyle[key] === "object")
      ? s.byStyle[key]
      : (s.byStyle[key] = { correct: 0, total: 0 });
    cur.total = num(cur.total) + 1;
    if (isCorrect) cur.correct = num(cur.correct) + 1;
    return s.byStyle;
  }

  // 累計解答（のべ）。画面ごとに別計算しないための唯一の定義
  function lifetimeAnswers(userData) {
    const u = userData || {};
    let logSum = 0;
    const log = (u.dailyLog && typeof u.dailyLog === "object") ? u.dailyLog : {};
    Object.keys(log).forEach((k) => { logSum += num(log[k]); });
    let statSum = 0;
    const stats = (u.wordStats && typeof u.wordStats === "object") ? u.wordStats : {};
    Object.keys(stats).forEach((id) => { statSum += num(stats[id] && stats[id].total); });
    return Math.max(logSum, statSum, num(u.totalAnswers));
  }

  root.LeapWordStatus = {
    STYLES: STYLES,
    STYLE_LABELS: STYLE_LABELS,
    STYLE_SHORT: STYLE_SHORT,
    SETTLED_MIN_CORRECT: SETTLED_MIN_CORRECT,
    SETTLED_MIN_PCT: SETTLED_MIN_PCT,
    STRICT_MASTER: STRICT_MASTER,
    pct: pct,
    byStyleOf: byStyleOf,
    directionStats: directionStats,
    summaryOf: summaryOf,
    statusOf: statusOf,
    isSettled: isSettled,
    countStatuses: countStatuses,
    nextStep: nextStep,
    recordAnswer: recordAnswer,
    lifetimeAnswers: lifetimeAnswers
  };
})(typeof window !== "undefined" ? window : globalThis);
