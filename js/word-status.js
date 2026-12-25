/* ============================================================
   学習状況の判定・集計（純粋ロジック / DOM 非依存）
   ------------------------------------------------------------
   辞典・学習記録・ロードマップ・フレンド比較が同じ定義を使うための土台。
   ブラウザからも Node のテスト（tests/word-status.test.js）からも呼べる。

   語ごとの記録（userData.wordStats[id]）:
     { correct, total, jaToEnStats?, byStyle?, mastered? }
       correct/total … 全スタイル合算（従来どおり・後方互換）
       jaToEnStats   … 和英4択の別枠（従来の記録）
       byStyle       … { normal|context|listening|spelling|ja_to_en|chunk: { correct, total } }
       mastered      … 旧データから「両方向マスター」を引き継いだ印

   判定:
     ・分野別（出題スタイルごと）: unlearned / weak / learning / settled
       その分野だけの正解数・正答率で判定する（他分野の記録は混ぜない）。
     ・マスター: 単語全体の状態（別枠・重複可）。英→日（通常・文脈・リスニング・スペル）と
       和英（日→英）の両方が「定着」条件を満たしたときだけ mastered。
       分野別の状態（statusOfStyle）はマスターに置き換えず、その分野だけの記録で
       未学習/苦手/学習中/定着を返す。マスターかどうかは isMastered() で別に判定する。

   旧データ（byStyle が無い）:
     和英（jaToEnStats）はそのまま残し、それ以外の分野は未学習から開始する。
     すでに両方向マスターだった単語は mastered を引き継ぐ。
   ============================================================ */
(function (root) {
  const STYLES = ["normal", "context", "listening", "spelling", "ja_to_en", "chunk"];
  // 古文は通常4択と例文の2種類だけ。マスターは両方の定着（例文が無い語は通常4択のみ）
  const KOBUN_STYLES = ["normal", "context"];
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
  const EN_TO_JA_STYLES = ["normal", "context", "listening", "spelling"];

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

  function stylesFor(opts) {
    return (opts && opts.kobun) ? KOBUN_STYLES : STYLES;
  }

  function emptyStyles() {
    const out = {};
    STYLES.forEach((s) => { out[s] = { correct: 0, total: 0 }; });
    return out;
  }

  function isSettledStat(v, correct, total) {
    return correct >= SETTLED_MIN_CORRECT && pct(correct, total) >= SETTLED_MIN_PCT;
  }

  // 旧データ（byStyle なし）が両方向マスターだったか。
  // 旧形式は「全合算 − 和英 = 英→日」とみなせる。
  function legacyMastered(stat) {
    if (!stat || typeof stat !== "object") return false;
    if (stat.byStyle && typeof stat.byStyle === "object") return false;
    if (stat.mastered === true) return true;
    const totalAll = num(stat.total);
    const correctAll = num(stat.correct);
    if (!totalAll) return false;
    const ja = (stat.jaToEnStats && typeof stat.jaToEnStats === "object") ? stat.jaToEnStats : null;
    const jaTotal = ja ? Math.min(num(ja.total), totalAll) : 0;
    const jaCorrect = ja ? Math.min(num(ja.correct), correctAll) : 0;
    const enTotal = Math.max(0, totalAll - jaTotal);
    const enCorrect = Math.max(0, correctAll - jaCorrect);
    if (!jaTotal || !enTotal) return false;
    return isSettledStat(null, enCorrect, enTotal) && isSettledStat(null, jaCorrect, jaTotal);
  }

  // 分野（出題スタイル）別の内訳。旧データは和英だけ残し、他は未学習（0）にする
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
    const ja = (stat.jaToEnStats && typeof stat.jaToEnStats === "object") ? stat.jaToEnStats : null;
    if (ja) out.ja_to_en = { correct: num(ja.correct), total: num(ja.total) };
    return out;
  }

  // 英→日 / 日→英 の2方向
  function directionStats(stat) {
    const by = byStyleOf(stat);
    const enToJa = { correct: 0, total: 0 };
    // チャンクは英単語の綴りを問わない語法問題なので、英→日/日→英のどちらにも数えない
    EN_TO_JA_STYLES.forEach((s) => {
      enToJa.correct += by[s].correct;
      enToJa.total += by[s].total;
    });
    return { enToJa: enToJa, jaToEn: { correct: by.ja_to_en.correct, total: by.ja_to_en.total } };
  }

  function aggregateOf(stat, opts) {
    const by = byStyleOf(stat);
    let total = 0;
    let correct = 0;
    stylesFor(opts).forEach((s) => { total += by[s].total; correct += by[s].correct; });
    return { correct: correct, total: total };
  }

  // 分野別サマリ（辞典一覧の代表値・単語詳細の内訳）
  function summaryOf(stat, opts) {
    const styles = stylesFor(opts);
    const by = byStyleOf(stat);
    const played = styles.filter((s) => by[s].total > 0);
    let total = 0;
    let correct = 0;
    styles.forEach((s) => { total += by[s].total; correct += by[s].correct; });
    if (!played.length) {
      return { played: [], unplayed: styles.slice(), avg: null, weakest: null, byStyle: by, total: 0, correct: 0 };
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
      unplayed: styles.filter((s) => by[s].total === 0),
      avg: Math.round(sum / played.length),
      weakest: weakest,
      byStyle: by,
      total: total,
      correct: correct
    };
  }

  // 単語全体の状態（5段階）。マスターはここだけで判定する
  function statusOf(stat, opts) {
    const o = opts || {};
    const strict = (o.strictMaster != null) ? !!o.strictMaster : STRICT_MASTER;
    if (!stat || typeof stat !== "object") return "unlearned";
    if (stat.mastered === true || legacyMastered(stat)) return "mastered";
    const agg = aggregateOf(stat, o);
    if (!agg.total) return "unlearned";
    if (o.kobun && strict) {
      const by = byStyleOf(stat);
      const normalOk = isSettledStat(null, by.normal.correct, by.normal.total);
      const needContext = o.hasContext !== false;
      const contextOk = !needContext || isSettledStat(null, by.context.correct, by.context.total);
      if (normalOk && contextOk) return "mastered";
      const pk = pct(agg.correct, agg.total);
      if (pk < 50) return "weak";
      if (isSettledStat(null, agg.correct, agg.total)) return "settled";
      return agg.correct >= 1 ? "learning" : "weak";
    }
    const p = pct(agg.correct, agg.total);
    if (p < 50) return "weak";
    if (!isSettledStat(null, agg.correct, agg.total)) {
      return agg.correct >= 1 ? "learning" : "weak";
    }
    if (!strict) return "mastered";
    const dirs = directionStats(stat);
    const en = dirs.enToJa;
    const ja = dirs.jaToEn;
    const both = isSettledStat(null, en.correct, en.total) && isSettledStat(null, ja.correct, ja.total);
    return both ? "mastered" : "settled";
  }

  // 単語全体のマスター判定（別枠・分野別の状態とは重複してよい）
  function isMastered(stat, opts) {
    if (!stat || typeof stat !== "object") return false;
    if (stat.mastered === true || legacyMastered(stat)) return true;
    return statusOf(stat, opts) === "mastered";
  }

  // 分野（出題スタイル）別の状態。その分野だけの記録で判定し、マスターで置き換えない
  function statusOfStyle(stat, style) {
    if (!stat || typeof stat !== "object") return "unlearned";
    if (!STYLES.includes(style)) return statusOf(stat);
    const v = byStyleOf(stat)[style];
    if (!v || !v.total) return "unlearned";
    const p = pct(v.correct, v.total);
    if (p < 50) return "weak";
    if (isSettledStat(null, v.correct, v.total)) return "settled";
    return v.correct >= 1 ? "learning" : "weak";
  }

  // 定着条件を満たす最小の記録に引き上げる（既存の回数は減らさない）
  function settledAtLeast(v) {
    const total = num(v && v.total);
    const correct = num(v && v.correct);
    if (isSettledStat(null, correct, total)) return null;
    const newTotal = Math.max(total, SETTLED_MIN_CORRECT);
    const needCorrect = Math.max(
      SETTLED_MIN_CORRECT,
      Math.ceil(newTotal * SETTLED_MIN_PCT / 100)
    );
    return { correct: Math.min(newTotal, Math.max(correct, needCorrect)), total: newTotal };
  }

  // 一度限りの移行: この時点でマスターの単語は、英→日（normal）と和英（ja_to_en）に
  // 定着タグを付ける（旧データで英→日の記録が 0 に見えるのを防ぐ）。
  // 移行済みの印を語ごとに残すので、移行後に間違えても再び定着には戻さない。
  function ensureMasteredStyles(stat, opts) {
    const o = opts || {};
    if (!stat || typeof stat !== "object") return false;
    if (stat.styleMasterMigrated === true) return false;
    const mastered = isMastered(stat, o);
    const legacy = legacyMastered(stat);
    if (!stat.byStyle || typeof stat.byStyle !== "object") {
      stat.byStyle = byStyleOf(stat);
    }
    if (legacy || stat.mastered === true) stat.mastered = true;
    if (mastered) {
      const tags = o.kobun
        ? (o.hasContext === false ? ["normal"] : ["normal", "context"])
        : ["normal", "ja_to_en"];
      tags.forEach((style) => {
        const cur = (stat.byStyle[style] && typeof stat.byStyle[style] === "object")
          ? stat.byStyle[style]
          : { correct: 0, total: 0 };
        const fixed = settledAtLeast(cur);
        stat.byStyle[style] = fixed || { correct: num(cur.correct), total: num(cur.total) };
      });
    }
    stat.styleMasterMigrated = true;
    return true;
  }

  // 旧マスター（＝定着）の基準を満たすか。
  // ロードマップの「残り語数」や Part 別の進捗はこの基準で数える。
  function isSettled(stat) {
    if (!stat || typeof stat !== "object") return false;
    if (legacyMastered(stat)) return true;
    const st = statusOf(stat);
    if (st === "mastered" || st === "settled") return true;
    return false;
  }

  // 語ごとの状態の件数（実績の「両方向マスター」などが使う）
  function countStatuses(wordStats, opts) {
    const out = { unlearned: 0, weak: 0, learning: 0, settled: 0, mastered: 0 };
    const stats = (wordStats && typeof wordStats === "object") ? wordStats : {};
    Object.keys(stats).forEach((id) => {
      const per = (typeof opts === "function") ? opts(id) : opts;
      const s = statusOf(stats[id], per);
      if (out[s] != null) out[s] += 1;
    });
    return out;
  }

  // マスターまであと何が足りないか（1行サマリ用）
  function nextStep(stat, opts) {
    const o = opts || {};
    const strict = (o.strictMaster != null) ? !!o.strictMaster : STRICT_MASTER;
    if (!stat || typeof stat !== "object") return "はじめて解く";
    if (legacyMastered(stat)) return "マスター済み";
    const agg = aggregateOf(stat, o);
    if (!agg.total) return "はじめて解く";
    if (strict && o.kobun) {
      const by = byStyleOf(stat);
      const stepFor = (label, v) => {
        if (!v || !v.total) return label + "が未プレイ";
        if (v.correct < SETTLED_MIN_CORRECT) return label + " あと" + (SETTLED_MIN_CORRECT - v.correct) + "回正解";
        if (pct(v.correct, v.total) < SETTLED_MIN_PCT) return label + " 正答率 " + pct(v.correct, v.total) + "%（90%以上で定着）";
        return "";
      };
      const nStep = stepFor("通常4択", by.normal);
      if (nStep) return nStep;
      if (o.hasContext !== false) {
        const cStep = stepFor("例文", by.context);
        if (cStep) return cStep;
      }
      return "マスター済み";
    }
    if (agg.correct < SETTLED_MIN_CORRECT) return "あと" + (SETTLED_MIN_CORRECT - agg.correct) + "回正解";
    if (pct(agg.correct, agg.total) < SETTLED_MIN_PCT) return "正答率 " + pct(agg.correct, agg.total) + "%（90%以上で定着）";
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

  // 解答を1件記録する（byStyle の加算と、旧データの移行）。
  // 旧データは和英だけ引き継ぎ、他分野は0から始める。旧マスターは mastered を保存する。
  // total / correct（全スタイル合算）の加算は呼び出し側の既存処理に任せる。
  function recordAnswer(stat, style, isCorrect, opts) {
    const s = (stat && typeof stat === "object") ? stat : {};
    if (!s.byStyle || typeof s.byStyle !== "object") {
      if (legacyMastered(s)) s.mastered = true;
      s.byStyle = byStyleOf(s);
    }
    ensureMasteredStyles(s, opts);
    const key = STYLES.indexOf(style) >= 0 ? style : "normal";
    const cur = (s.byStyle[key] && typeof s.byStyle[key] === "object")
      ? s.byStyle[key]
      : (s.byStyle[key] = { correct: 0, total: 0 });
    cur.total = num(cur.total) + 1;
    if (isCorrect) cur.correct = num(cur.correct) + 1;
    return s.byStyle;
  }

  // 累計正解数。EXP（対戦報酬を含む）から換算せず、実際の正解記録だけを数える
  // totalCorrect が無い旧データは wordStats の correct 合計から移行する
  function lifetimeCorrect(userData) {
    const u = userData || {};
    let statCorrect = 0;
    const stats = (u.wordStats && typeof u.wordStats === "object") ? u.wordStats : {};
    Object.keys(stats).forEach((id) => { statCorrect += num(stats[id] && stats[id].correct); });
    return Math.max(num(u.totalCorrect), statCorrect);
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
    KOBUN_STYLES: KOBUN_STYLES,
    stylesFor: stylesFor,
    STYLE_LABELS: STYLE_LABELS,
    STYLE_SHORT: STYLE_SHORT,
    EN_TO_JA_STYLES: EN_TO_JA_STYLES,
    SETTLED_MIN_CORRECT: SETTLED_MIN_CORRECT,
    SETTLED_MIN_PCT: SETTLED_MIN_PCT,
    STRICT_MASTER: STRICT_MASTER,
    pct: pct,
    legacyMastered: legacyMastered,
    byStyleOf: byStyleOf,
    aggregateOf: aggregateOf,
    directionStats: directionStats,
    summaryOf: summaryOf,
    statusOf: statusOf,
    isMastered: isMastered,
    statusOfStyle: statusOfStyle,
    ensureMasteredStyles: ensureMasteredStyles,
    isSettled: isSettled,
    countStatuses: countStatuses,
    nextStep: nextStep,
    recordAnswer: recordAnswer,
    lifetimeAnswers: lifetimeAnswers,
    lifetimeCorrect: lifetimeCorrect
  };
})(typeof window !== "undefined" ? window : globalThis);
