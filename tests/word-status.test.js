/* ============================================================
   js/word-status.js（学習状況の判定・集計）の単体テスト（依存なし）
   実行: node tests/word-status.test.js
   ============================================================ */
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert");

const src = fs.readFileSync(path.join(__dirname, "..", "js", "word-status.js"), "utf8");
vm.runInThisContext(src, { filename: "js/word-status.js" });
const WS = globalThis.LeapWordStatus;

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log("ok - " + name);
  } catch (e) {
    console.error("FAIL - " + name);
    throw e;
  }
}

function stat(overrides) {
  return Object.assign({ correct: 0, total: 0 }, overrides || {});
}

test("未学習は unlearned", () => {
  assert.strictEqual(WS.statusOf(undefined), "unlearned");
  assert.strictEqual(WS.statusOf(stat({})), "unlearned");
});

test("正答率50%未満は weak（正解0でも weak）", () => {
  assert.strictEqual(WS.statusOf(stat({ correct: 1, total: 4 })), "weak");
  assert.strictEqual(WS.statusOf(stat({ correct: 0, total: 3 })), "weak");
});

test("正解1回以上・条件未達は learning", () => {
  assert.strictEqual(WS.statusOf(stat({ correct: 1, total: 1 })), "learning");
  assert.strictEqual(WS.statusOf(stat({ correct: 2, total: 2 })), "learning");
});

test("既定は両方向マスター: 片方向だけなら settled（定着）", () => {
  assert.strictEqual(WS.statusOf(stat({ correct: 3, total: 3 })), "settled");
  assert.strictEqual(WS.statusOf(stat({ correct: 9, total: 10 })), "settled");
  assert.strictEqual(WS.statusOf(stat({ correct: 8, total: 10 })), "learning");
});

test("strictMaster:false なら旧基準で mastered", () => {
  assert.strictEqual(WS.statusOf(stat({ correct: 3, total: 3 }), { strictMaster: false }), "mastered");
  assert.strictEqual(WS.statusOf(stat({ correct: 9, total: 10 }), { strictMaster: false }), "mastered");
  assert.strictEqual(WS.statusOf(stat({ correct: 8, total: 10 }), { strictMaster: false }), "learning");
});

test("isSettled は旧マスター（定着）の基準を返す", () => {
  assert.strictEqual(WS.isSettled(stat({ correct: 3, total: 3 })), true);
  assert.strictEqual(WS.isSettled(stat({ correct: 9, total: 10 })), true);
  assert.strictEqual(WS.isSettled(stat({ correct: 2, total: 2 })), false);
  assert.strictEqual(WS.isSettled(stat({ correct: 8, total: 10 })), false);
  assert.strictEqual(WS.isSettled(undefined), false);
});

test("strict: 和英が未プレイなら settled（定着）で止まる", () => {
  const s = stat({ correct: 6, total: 6, byStyle: { normal: { correct: 6, total: 6 } } });
  assert.strictEqual(WS.statusOf(s, { strictMaster: true }), "settled");
  assert.strictEqual(WS.nextStep(s, { strictMaster: true }), "和英（日→英）が未プレイ");
});

test("strict: 両方向の条件を満たすと mastered", () => {
  const s = stat({
    correct: 8, total: 8,
    byStyle: { normal: { correct: 4, total: 4 }, ja_to_en: { correct: 4, total: 4 } }
  });
  assert.strictEqual(WS.statusOf(s, { strictMaster: true }), "mastered");
});

test("strict: 和英の正答率が低いと settled", () => {
  const s = stat({
    correct: 63, total: 66,
    byStyle: { normal: { correct: 60, total: 60 }, ja_to_en: { correct: 3, total: 6 } }
  });
  assert.strictEqual(WS.statusOf(s, { strictMaster: true }), "settled");
});

test("旧データ（byStyle なし）は jaToEnStats を分離し、残りを通常4択とみなす", () => {
  const s = stat({ correct: 5, total: 7, jaToEnStats: { correct: 1, total: 2 } });
  const by = WS.byStyleOf(s);
  assert.deepStrictEqual(by.ja_to_en, { correct: 1, total: 2 });
  assert.deepStrictEqual(by.normal, { correct: 4, total: 5 });
  const dirs = WS.directionStats(s);
  assert.deepStrictEqual(dirs.enToJa, { correct: 4, total: 5 });
});

test("summaryOf は既プレイ分野の単純平均と最弱分野を返す", () => {
  const s = stat({
    correct: 13, total: 14,
    byStyle: {
      normal: { correct: 10, total: 10 },
      context: { correct: 3, total: 4 }
    }
  });
  const sum = WS.summaryOf(s);
  assert.deepStrictEqual(sum.played, ["normal", "context"]);
  assert.strictEqual(sum.avg, 88); // (100 + 75) / 2
  assert.strictEqual(sum.weakest.style, "context");
  assert.deepStrictEqual(sum.unplayed, ["listening", "spelling", "ja_to_en", "chunk"]);
});

test("summaryOf は未プレイのみなら avg=null", () => {
  const sum = WS.summaryOf(stat({}));
  assert.strictEqual(sum.avg, null);
  assert.strictEqual(sum.played.length, 0);
});

test("recordAnswer は旧データを引き継いで分野別に加算する", () => {
  const s = stat({ correct: 5, total: 7, jaToEnStats: { correct: 1, total: 2 } });
  WS.recordAnswer(s, "normal", false);
  const by = WS.byStyleOf(s);
  assert.deepStrictEqual(by.ja_to_en, { correct: 1, total: 2 });
  assert.deepStrictEqual(by.normal, { correct: 4, total: 6 });
});

test("recordAnswer は和英を別分野として加算する（二重計上しない）", () => {
  const s = stat({ correct: 3, total: 3 });
  WS.recordAnswer(s, "ja_to_en", true);
  WS.recordAnswer(s, "ja_to_en", false);
  const by = WS.byStyleOf(s);
  assert.deepStrictEqual(by.ja_to_en, { correct: 1, total: 2 });
  assert.deepStrictEqual(by.normal, { correct: 3, total: 3 });
});

test("recordAnswer は未知のスタイルを normal として扱う", () => {
  const s = stat({ correct: 0, total: 0 });
  WS.recordAnswer(s, "unknown", true);
  assert.deepStrictEqual(WS.byStyleOf(s).normal, { correct: 1, total: 1 });
});

test("lifetimeAnswers は dailyLog / wordStats / totalAnswers の最大を返す", () => {
  assert.strictEqual(WS.lifetimeAnswers({ dailyLog: { "2026-12-01": 30, "2026-12-02": 12 } }), 42);
  assert.strictEqual(WS.lifetimeAnswers({
    dailyLog: { "2026-12-01": 5 },
    wordStats: { 1: { total: 10 }, 2: { total: 4 } }
  }), 14);
  assert.strictEqual(WS.lifetimeAnswers({ dailyLog: { "2026-12-01": 5 }, totalAnswers: 120 }), 120);
  assert.strictEqual(WS.lifetimeAnswers({}), 0);
});

test("countStatuses は5段階の件数を返す", () => {
  const counts = WS.countStatuses({
    1: stat({ correct: 0, total: 0 }),
    2: stat({ correct: 1, total: 4 }),
    3: stat({ correct: 1, total: 1 }),
    4: stat({ correct: 3, total: 3 }),
    5: stat({
      correct: 6, total: 6,
      byStyle: {
        normal: { correct: 3, total: 3 },
        ja_to_en: { correct: 3, total: 3 }
      }
    }),
    6: stat({ correct: 9, total: 10 })
  });
  assert.deepStrictEqual(counts, { unlearned: 1, weak: 1, learning: 1, settled: 2, mastered: 1 });
  assert.deepStrictEqual(WS.countStatuses(undefined), { unlearned: 0, weak: 0, learning: 0, settled: 0, mastered: 0 });
});

console.log("\n" + passed + " tests passed");
