/* ============================================================
   忘却曲線（SuperMemo-2）の純粋ロジック
   ------------------------------------------------------------
   DOM に触らないので、ブラウザからも Node のテストからも使える。
   1語ぶんの状態 { ef, interval, repetitions, lastReviewed } を持ち、
   呼び出し側が userData.sm2Data["<id>"] に保存する。

   間隔: I1=1日, I2=3日, In = round(I(n-1) × EF)
   質  : 正解 1.5秒未満=5 / 3秒未満=4 / それ以上=3、誤答=0
   ============================================================ */
(function (root) {
  const INITIAL_EF = 2.5;
  const MIN_EF = 1.3;
  // 次回間隔がこの日数以上になったら「定着」とみなして苦手リストから卒業する
  // （旧実装の「ステージ4をクリア」に相当する目安）
  const GRADUATE_INTERVAL_DAYS = 20;
  // 旧ステージ（1:翌日 / 2:+3日 / 3:+7日 / 4:+14日）からの移行用
  const LEGACY_STAGE_INTERVALS = { 1: 1, 2: 3, 3: 7, 4: 14 };

  function clampQuality(value) {
    const q = Math.round(Number(value));
    if (!Number.isFinite(q)) return 0;
    return Math.max(0, Math.min(5, q));
  }

  // 回答までの時間から想起の質（Quality 0〜5）を決める
  function qualityFromAnswer(isCorrect, elapsedMs) {
    if (!isCorrect) return 0;
    const ms = Number(elapsedMs);
    if (!Number.isFinite(ms) || ms < 0) return 3;
    if (ms < 1500) return 5;
    if (ms < 3000) return 4;
    return 3;
  }

  // 保存値の型をそろえる（壊れた値・未設定は初期状態に寄せる）
  function normalize(state) {
    const s = (state && typeof state === "object") ? state : {};
    const ef = Number(s.ef);
    const interval = Math.floor(Number(s.interval));
    const repetitions = Math.floor(Number(s.repetitions));
    return {
      ef: (Number.isFinite(ef) && ef > 0) ? Math.max(MIN_EF, ef) : INITIAL_EF,
      interval: (Number.isFinite(interval) && interval > 0) ? interval : 0,
      repetitions: (Number.isFinite(repetitions) && repetitions > 0) ? repetitions : 0,
      lastReviewed: String(s.lastReviewed || "")
    };
  }

  // EF' = EF + (0.1 − (5−q) × (0.08 + (5−q) × 0.02))。下限 1.3。
  function efAfter(ef, quality) {
    const q = clampQuality(quality);
    const prev = Math.max(MIN_EF, Number(ef) || INITIAL_EF);
    const next = prev + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02));
    return Math.max(MIN_EF, Math.round(next * 100) / 100);
  }

  // 1回分の復習を反映した新しい状態を返す（引数は変更しない）
  function review(state, quality) {
    const prev = normalize(state);
    const q = clampQuality(quality);
    const ef = efAfter(prev.ef, q);
    if (q < 3) {
      // 思い出せなかった → 間隔を1日に戻し、連続正解をリセット
      return { ef: ef, interval: 1, repetitions: 0 };
    }
    const repetitions = prev.repetitions + 1;
    let interval;
    if (repetitions === 1) interval = 1;
    else if (repetitions === 2) interval = 3;
    else interval = Math.max(1, Math.round(prev.interval * ef));
    return { ef: ef, interval: interval, repetitions: repetitions };
  }

  function isGraduated(state) {
    return normalize(state).interval >= GRADUATE_INTERVAL_DAYS;
  }

  // 旧データ（stage のみ）から SM-2 状態を作る
  function fromStage(stage) {
    const s = Math.max(1, Math.min(4, Math.round(Number(stage) || 1)));
    return {
      ef: INITIAL_EF,
      interval: LEGACY_STAGE_INTERVALS[s],
      repetitions: s - 1
    };
  }

  root.LeapSM2 = {
    INITIAL_EF: INITIAL_EF,
    MIN_EF: MIN_EF,
    GRADUATE_INTERVAL_DAYS: GRADUATE_INTERVAL_DAYS,
    LEGACY_STAGE_INTERVALS: LEGACY_STAGE_INTERVALS,
    qualityFromAnswer: qualityFromAnswer,
    normalize: normalize,
    efAfter: efAfter,
    review: review,
    isGraduated: isGraduated,
    fromStage: fromStage
  };
})(typeof window !== "undefined" ? window : globalThis);
