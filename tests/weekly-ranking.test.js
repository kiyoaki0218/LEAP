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

// ===== 月間（R6: 月間MVP） =====
test("monthStart: その月の1日を返す", () => {
  assert.strictEqual(W.monthStart("2026-12-01"), "2026-12-01");
  assert.strictEqual(W.monthStart("2026-12-31"), "2026-12-01");
  assert.strictEqual(W.monthStart("2026-01-15"), "2026-01-01");
  assert.strictEqual(W.monthStart(""), "");
});

test("monthKey: 称賛の月キーを返す", () => {
  assert.strictEqual(W.monthKey("2026-12-01"), "2026-12");
  assert.strictEqual(W.monthKey(""), "");
});

test("monthlyStats: 今月ぶんだけ expLog を合計する", () => {
  const data = { expLog: { "2026-11-30": 500, "2026-12-01": 120, "2026-12-02": 80 } };
  const s = W.monthlyStats(data, "2026-12-02");
  assert.strictEqual(s.monthStart, "2026-12-01");
  assert.strictEqual(s.exp, 200);
  assert.strictEqual(s.correct, 20);
  assert.strictEqual(s.days, 2);
});

test("buildRanking: { period: 'month' } で月間の順位を出す", () => {
  const entries = [
    { id: "self", name: "あなた", data: { expLog: { "2026-12-01": 100, "2026-11-20": 900 } }, isSelf: true },
    { id: "a", name: "あさん", data: { expLog: { "2026-12-01": 50, "2026-11-30": 700 } } }
  ];
  const month = W.buildRanking(entries, "exp", { period: "month", today: "2026-12-01" });
  assert.deepStrictEqual(month.map(r => r.id), ["self", "a"]);
  assert.deepStrictEqual(month.map(r => r.value), [100, 50]);
  // 同じデータでも「今週」は 11/30〜12/1 なので a が 750 で1位になる
  const week = W.buildRanking(entries, "exp", "2026-12-01");
  assert.deepStrictEqual(week.map(r => r.id), ["a", "self"]);
  assert.deepStrictEqual(week.map(r => r.value), [750, 100]);
});

test("topEntry: 1位が0ならMVPなし", () => {
  assert.strictEqual(W.topEntry([]), null);
  assert.strictEqual(W.topEntry([{ value: 0, name: "あなた" }]), null);
  const top = W.topEntry([{ value: 120, name: "あさん", rank: 1 }, { value: 30, name: "あなた", rank: 2 }]);
  assert.strictEqual(top.name, "あさん");
});

test("medal: 1〜3位はメダル、4位以降は数字", () => {
  assert.deepStrictEqual([1, 2, 3, 4, 10].map(W.medal), ["🥇", "🥈", "🥉", "4", "10"]);
});

test("weeklyStats: correctLog があれば対戦報酬のEXPを正解数に含めない", () => {
  const data = {
    expLog: { "2026-11-30": 100, "2026-12-01": 300 },
    correctLog: { "2026-12-01": 4 }
  };
  const s = W.weeklyStats(data, "2026-12-01");
  assert.strictEqual(s.exp, 400);
  assert.strictEqual(s.correct, 14); // 11/30 は旧データのため 100÷10=10、12/1 は 4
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
