/* ============================================================
   js/weekly-ranking.js（フレンド内週間ランキング）の単体テスト
   実行: node tests/weekly-ranking.test.js
   ============================================================ */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const src = fs.readFileSync(path.join(__dirname, "..", "js", "weekly-ranking.js"), "utf8");
vm.runInThisContext(src, { filename: "js/weekly-ranking.js" });
const W = globalThis.LeapWeeklyRanking;

let passed = 0;
const tests = [];
function test(name, fn) { tests.push({ name, fn }); }

// 2026-12-01 は火曜日 → 週の開始は 2026-11-30（月）
test("weekStart: 月曜はじまりの週初めを返す", () => {
  assert.strictEqual(W.weekStart("2026-12-01"), "2026-11-30");
  assert.strictEqual(W.weekStart("2026-11-30"), "2026-11-30");
  assert.strictEqual(W.weekStart("2026-12-06"), "2026-11-30"); // 日曜は同じ週
  assert.strictEqual(W.weekStart("2026-12-07"), "2026-12-07"); // 月曜は新しい週
  assert.strictEqual(W.weekStart(""), "");
  assert.strictEqual(W.weekStart("hello"), "");
});

test("datesBetween: 両端を含む日付を返す", () => {
  assert.deepStrictEqual(W.datesBetween("2026-11-30", "2026-12-02"), ["2026-11-30", "2026-12-01", "2026-12-02"]);
  assert.deepStrictEqual(W.datesBetween("2026-12-02", "2026-11-30"), []);
});

test("weeklyStats: 今週ぶんだけ expLog を合計し、正解数をEXPから換算する", () => {
  const data = {
    expLog: {
      "2026-11-29": 300, // 先週 → 数えない
      "2026-11-30": 100,
      "2026-12-01": 250
    }
  };
  const s = W.weeklyStats(data, "2026-12-01");
  assert.strictEqual(s.weekStart, "2026-11-30");
  assert.strictEqual(s.exp, 350);
  assert.strictEqual(s.correct, 35);
  assert.strictEqual(s.days, 2);
});

test("weeklyStats: expLog がない・壊れていても0で返す", () => {
  assert.deepStrictEqual(W.weeklyStats(null, "2026-12-01"), { weekStart: "2026-11-30", exp: 0, correct: 0, days: 2 });
  assert.strictEqual(W.weeklyStats({ expLog: "x" }, "2026-12-01").exp, 0);
  assert.strictEqual(W.weeklyStats({ expLog: { "2026-12-01": -50 } }, "2026-12-01").exp, 0);
});

test("buildRanking: EXPの多い順に並べ、同値は同順位にする", () => {
  const entries = [
    { id: "self", name: "あなた", data: { expLog: { "2026-12-01": 50 } }, isSelf: true },
    { id: "a", name: "あさん", data: { expLog: { "2026-12-01": 200 } } },
    { id: "b", name: "いさん", data: { expLog: { "2026-11-30": 120, "2026-12-01": 50 } } },
    { id: "c", name: "うさん", data: { expLog: { "2026-12-01": 200 } } }
  ];
  const rows = W.buildRanking(entries, "exp", "2026-12-01");
  assert.deepStrictEqual(rows.map(r => r.id), ["a", "c", "b", "self"]);
  assert.deepStrictEqual(rows.map(r => r.rank), [1, 1, 3, 4]);
  assert.strictEqual(rows[3].isSelf, true);
});

test("buildRanking: 正解数でも同じ順位になる", () => {
  const entries = [
    { id: "self", name: "あなた", data: { expLog: { "2026-12-01": 50 } }, isSelf: true },
    { id: "a", name: "あさん", data: { expLog: { "2026-12-01": 200 } } }
  ];
  const rows = W.buildRanking(entries, "correct", "2026-12-01");
  assert.deepStrictEqual(rows.map(r => r.value), [20, 5]);
});

test("buildRanking: 今週0件でも並べられ、壊れた入力でも落ちない", () => {
  const rows = W.buildRanking(null, "exp", "2026-12-01");
  assert.deepStrictEqual(rows, []);
  const single = W.buildRanking([{ id: "self", name: "あなた", data: {} }], "exp", "2026-12-01");
  assert.strictEqual(single[0].rank, 1);
  assert.strictEqual(single[0].value, 0);
});

test("medal: 1〜3位はメダル、4位以降は数字", () => {
  assert.deepStrictEqual([1, 2, 3, 4, 10].map(W.medal), ["🥇", "🥈", "🥉", "4", "10"]);
});

for (const t of tests) {
  try {
    t.fn();
    passed += 1;
    console.log(`  ok   ${t.name}`);
  } catch (e) {
    console.error(`  FAIL ${t.name}\n       ${e.message}`);
    process.exitCode = 1;
  }
}
console.log(`\n${passed}/${tests.length} passed`);
