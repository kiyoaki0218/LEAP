/* ============================================================
   js/mock-worker.js - 模試の能力値推定（3PL/EAP）を別スレッドで実行
   ------------------------------------------------------------
   メイン → Worker: { type: "CALCULATE_ABILITY", requestId, items: [{ b, correct }] }
   Worker → メイン: { type: "ABILITY_RESULT", requestId, ok, ...estimate }
   Worker 非対応・エラー時は js/mock-exam.js が LeapMockScore.estimateAbility に戻る。
   ============================================================ */
importScripts("./mock-score.js");

self.onmessage = function (e) {
  const data = (e && e.data) || {};
  if (data.type !== "CALCULATE_ABILITY") return;
  try {
    if (typeof LeapMockScore === "undefined" || !LeapMockScore.estimateAbility) {
      throw new Error("LeapMockScore is not loaded");
    }
    const est = LeapMockScore.estimateAbility(Array.isArray(data.items) ? data.items : []);
    self.postMessage(Object.assign({ type: "ABILITY_RESULT", requestId: data.requestId, ok: true }, est));
  } catch (err) {
    self.postMessage({
      type: "ABILITY_RESULT",
      requestId: data.requestId,
      ok: false,
      error: String((err && err.message) || err)
    });
  }
};
