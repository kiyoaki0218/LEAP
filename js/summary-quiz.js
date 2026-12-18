// ============================================================
// js/summary-quiz.js - LEAP まとめ問題（時間がかかった問題・間違えた問題のプール）
// DOM 非依存の純粋ロジック。保存は呼び出し側から渡された storage に行う。
// ============================================================

(function (global) {
  "use strict";

  const STORAGE_KEY = "LEAP_SUMMARY_QUIZ_V1";
  // これ以上の秒数を「時間がかかった問題」としてまとめ問題に入れる
  const SLOW_MS = 8000;
  // 保存する最大語数（古いものから捨てる）
  const MAX_ENTRIES = 200;

  function isSlow(elapsedMs) {
    return Number(elapsedMs) >= SLOW_MS;
  }

  function shouldAdd(elapsedMs, isCorrect) {
    return !isCorrect || isSlow(elapsedMs);
  }

  function normalize(raw) {
    const out = {};
    if (!raw || typeof raw !== "object") return out;
    Object.keys(raw).forEach((key) => {
      const e = raw[key];
      if (!e || typeof e !== "object") return;
      const id = Number(e.id != null ? e.id : key);
      if (!Number.isFinite(id) || id <= 0) return;
      out[id] = {
        id: id,
        word: String(e.word || ""),
        meaning: String(e.meaning || ""),
        subject: e.subject === "kobun" ? "kobun" : "leap",
        slow: Math.max(0, Number(e.slow) || 0),
        wrong: Math.max(0, Number(e.wrong) || 0),
        lastElapsedMs: Math.max(0, Number(e.lastElapsedMs) || 0),
        lastAt: Math.max(0, Number(e.lastAt) || 0)
      };
    });
    return out;
  }

  function read(storage) {
    try {
      if (!storage || typeof storage.getItem !== "function") return {};
      return normalize(JSON.parse(storage.getItem(STORAGE_KEY) || "{}"));
    } catch (e) {
      return {};
    }
  }

  function write(storage, map) {
    try {
      if (!storage || typeof storage.setItem !== "function") return false;
      const entries = Object.values(map);
      entries.sort((a, b) => (b.lastAt || 0) - (a.lastAt || 0));
      const limited = {};
      entries.slice(0, MAX_ENTRIES).forEach((e) => { limited[e.id] = e; });
      storage.setItem(STORAGE_KEY, JSON.stringify(limited));
      return true;
    } catch (e) {
      return false;
    }
  }

  /**
   * 1問の解答を記録する。時間がかかった（SLOW_MS 以上）か間違えた場合のみ追加。
   * @returns {boolean} 追加・更新したら true
   */
  function record(storage, word, opts) {
    const o = opts || {};
    if (!word) return false;
    const id = Number(word.id);
    if (!Number.isFinite(id) || id <= 0) return false;
    const elapsed = Math.max(0, Number(o.elapsedMs) || 0);
    const correct = !!o.isCorrect;
    if (!shouldAdd(elapsed, correct)) return false;

    const map = read(storage);
    const prev = map[id] || null;
    const subject = o.subject === "kobun" || word.subject === "kobun" ? "kobun" : "leap";
    map[id] = {
      id: id,
      word: String(word.word || (prev && prev.word) || ""),
      meaning: String(word.meaning || (prev && prev.meaning) || ""),
      subject: subject,
      slow: (prev ? prev.slow : 0) + (isSlow(elapsed) ? 1 : 0),
      wrong: (prev ? prev.wrong : 0) + (correct ? 0 : 1),
      lastElapsedMs: elapsed,
      lastAt: Number(o.now) || Date.now()
    };
    write(storage, map);
    return true;
  }

  function remove(storage, id) {
    const numId = Number(id);
    if (!Number.isFinite(numId)) return false;
    const map = read(storage);
    if (!map[numId]) return false;
    delete map[numId];
    write(storage, map);
    return true;
  }

  function clear(storage) {
    try {
      if (storage && typeof storage.removeItem === "function") storage.removeItem(STORAGE_KEY);
      return true;
    } catch (e) {
      return false;
    }
  }

  function clearSubject(storage, subject) {
    const subj = subject === "kobun" ? "kobun" : "leap";
    const map = read(storage);
    Object.keys(map).forEach((id) => {
      if (map[id] && map[id].subject === subj) delete map[id];
    });
    write(storage, map);
    return true;
  }

  function priority(e) {
    return (Number(e.wrong) || 0) * 2 + (Number(e.slow) || 0);
  }

  function list(storage, subject) {
    const subj = subject === "kobun" ? "kobun" : "leap";
    return Object.values(read(storage))
      .filter((e) => e.subject === subj)
      .sort((a, b) => {
        const p = priority(b) - priority(a);
        if (p !== 0) return p;
        return (b.lastAt || 0) - (a.lastAt || 0);
      });
  }

  function count(storage, subject) {
    return list(storage, subject).length;
  }

  function pick(storage, subject, limit) {
    const max = Math.max(1, Number(limit) || 20);
    return list(storage, subject).slice(0, max);
  }

  global.LeapSummaryQuiz = {
    STORAGE_KEY,
    SLOW_MS,
    MAX_ENTRIES,
    isSlow,
    shouldAdd,
    normalize,
    read,
    record,
    remove,
    clear,
    clearSubject,
    priority,
    list,
    count,
    pick
  };
})(typeof window !== "undefined" ? window : globalThis);
