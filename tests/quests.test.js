/* ============================================================
   js/quests.js（デイリー＆ウィークリークエスト）の単体テスト
   実行: node tests/quests.test.js
   ============================================================ */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const src = fs.readFileSync(path.join(__dirname, "..", "js", "quests.js"), "utf8");
vm.runInThisContext(src, { filename: "js/quests.js" });
const Q = globalThis.LeapQuests;

let passed = 0;
const tests = [];
function test(name, fn) { tests.push({ name, fn }); }

const EMPTY_STATE = { dailyDate: "", daily: [], weeklyStart: "", weekly: [] };

// 2026-12-03 は木曜日 → 週の開始は 2026-11-30（月）
test("weekStart: 月曜はじまりの週初めを返す", () => {
  assert.strictEqual(Q.weekStart("2026-12-03"), "2026-11-30");
  assert.strictEqual(Q.weekStart("2026-11-30"), "2026-11-30");
  assert.strictEqual(Q.weekStart("2026-12-06"), "2026-11-30");
  assert.strictEqual(Q.weekStart("2026-12-07"), "2026-12-07");
  assert.strictEqual(Q.weekStart(""), "");
});

test("counters: 今日の解答数・正解数（EXP換算）・完走数を返す", () => {
  const data = {
    dailyLog: { "2026-12-03": 12, "2026-12-02": 5 },
    expLog: { "2026-12-03": 90, "2026-12-02": 40 },
    quizLog: { "2026-12-03": 2 }
  };
  const c = Q.counters(data, "2026-12-03");
  assert.strictEqual(c.daily.answers, 12);
  assert.strictEqual(c.daily.correct, 9); // 90 EXP ÷ 10
  assert.strictEqual(c.daily.quizzes, 2);
});

test("counters: 週は月曜から今日までを合計し、学習した日数を数える", () => {
  const data = {
    dailyLog: {
      "2026-11-29": 99, // 先週の日曜（範囲外）
      "2026-11-30": 20,
      "2026-12-01": 0,
      "2026-12-02": 30,
      "2026-12-03": 10
    },
    expLog: { "2026-11-30": 200, "2026-12-02": 100, "2026-12-03": 50 },
    quizLog: {}
  };
  const c = Q.counters(data, "2026-12-03");
  assert.strictEqual(c.weekly.answers, 60);
  assert.strictEqual(c.weekly.correct, 35); // (200 + 100 + 50) ÷ 10
  assert.strictEqual(c.weekly.days, 3); // 11/30, 12/2, 12/3
});

test("counters: 記録が無い・壊れていても0で返す", () => {
  assert.deepStrictEqual(Q.counters({}, "2026-12-03"), {
    daily: { answers: 0, correct: 0, quizzes: 0 },
    weekly: { answers: 0, correct: 0, days: 0 }
  });
  const broken = Q.counters({ dailyLog: "x", expLog: null, quizLog: 3 }, "2026-12-03");
  assert.strictEqual(broken.weekly.answers, 0);
  assert.strictEqual(broken.daily.answers, 0);
});

test("normalize: 同じ日・同じ週なら達成記録を残す", () => {
  const state = {
    dailyDate: "2026-12-03",
    daily: [{ id: "daily_answers", at: "2026-12-03" }],
    weeklyStart: "2026-11-30",
    weekly: [{ id: "weekly_days", at: "2026-12-01" }]
  };
  const out = Q.normalize(state, "2026-12-03");
  assert.strictEqual(out.daily.length, 1);
  assert.strictEqual(out.weekly.length, 1);
});

test("normalize: 日付が変わるとデイリーだけ、週が変わると両方がリセットされる", () => {
  const state = {
    dailyDate: "2026-12-02",
    daily: [{ id: "daily_answers", at: "2026-12-02" }],
    weeklyStart: "2026-11-30",
    weekly: [{ id: "weekly_days", at: "2026-12-01" }]
  };
  const nextDay = Q.normalize(state, "2026-12-03");
  assert.deepStrictEqual(nextDay.daily, []);
  assert.strictEqual(nextDay.weekly.length, 1);

  const nextWeek = Q.normalize(state, "2026-12-07");
  assert.deepStrictEqual(nextWeek.daily, []);
  assert.deepStrictEqual(nextWeek.weekly, []);
  assert.strictEqual(nextWeek.weeklyStart, "2026-12-07");
});

test("evaluate: 未達成のクエストは付与しない", () => {
  const data = { dailyLog: { "2026-12-03": 19 }, expLog: { "2026-12-03": 0 }, quizLog: {} };
  const out = Q.evaluate(EMPTY_STATE, data, "2026-12-03");
  assert.strictEqual(out.rewards.length, 0);
  assert.strictEqual(out.coins, 0);
  assert.strictEqual(out.allDailyDone, false);
  assert.strictEqual(out.daily.find(r => r.id === "daily_answers").progress, 19);
});

test("evaluate: 達成したクエストだけコインを付与し、状態に記録する", () => {
  const data = { dailyLog: { "2026-12-03": 20 }, expLog: { "2026-12-03": 150 }, quizLog: { "2026-12-03": 1 } };
  const out = Q.evaluate(EMPTY_STATE, data, "2026-12-03");
  assert.deepStrictEqual(out.rewards.map(r => r.id).sort(), ["daily_answers", "daily_correct", "daily_quiz"]);
  assert.strictEqual(out.coins, 100); // 30 + 40 + 30
  assert.strictEqual(out.allDailyDone, true);
  assert.strictEqual(out.state.daily.length, 3);
  assert.strictEqual(out.state.dailyDate, "2026-12-03");
});

test("evaluate: 同じ状態をもう一度評価しても二重付与しない", () => {
  const data = { dailyLog: { "2026-12-03": 25 }, expLog: { "2026-12-03": 200 }, quizLog: { "2026-12-03": 2 } };
  const first = Q.evaluate(EMPTY_STATE, data, "2026-12-03");
  const second = Q.evaluate(first.state, data, "2026-12-03");
  assert.strictEqual(first.rewards.length, 3);
  assert.strictEqual(second.rewards.length, 0);
  assert.strictEqual(second.coins, 0);
  assert.strictEqual(second.allDailyDone, true);
});

test("evaluate: 週間クエストは週の合計で判定し、週が変われば再挑戦できる", () => {
  const data = {
    dailyLog: { "2026-11-30": 40, "2026-12-01": 40, "2026-12-02": 20 },
    expLog: { "2026-11-30": 400, "2026-12-01": 300, "2026-12-02": 0 },
    quizLog: {}
  };
  const out = Q.evaluate(EMPTY_STATE, data, "2026-12-02");
  const weekly = out.weekly;
  assert.strictEqual(weekly.find(r => r.id === "weekly_answers").claimed, true);
  assert.strictEqual(weekly.find(r => r.id === "weekly_correct").claimed, true); // 70問
  // 3日 < 4日 なので「4日学習する」は未達
  assert.strictEqual(weekly.find(r => r.id === "weekly_days").done, false);
  assert.strictEqual(weekly.find(r => r.id === "weekly_days").claimed, false);
});

test("evaluate: 保存状態が壊れていても落ちない", () => {
  const out = Q.evaluate({ daily: "x", weekly: 3 }, { dailyLog: { "2026-12-03": 20 } }, "2026-12-03");
  assert.strictEqual(out.state.daily.length, 1);
  assert.strictEqual(out.daily.length, 3);
  const noDate = Q.evaluate(null, {}, "");
  assert.strictEqual(noDate.coins, 0);
  assert.strictEqual(noDate.allDailyDone, false);
});

test("counters: correctLog を優先し、対戦報酬のEXPを正解数に含めない", () => {
  const data = {
    dailyLog: { "2026-12-03": 30 },
    expLog: { "2026-12-03": 150 },
    correctLog: { "2026-12-03": 5 },
    quizLog: { "2026-12-03": 1 }
  };
  const c = Q.counters(data, "2026-12-03");
  assert.strictEqual(c.daily.correct, 5);
  assert.strictEqual(c.weekly.correct, 5);
});

for (const t of tests) {
  try {
    t.fn();
    passed++;
    console.log(`✅ ${t.name}`);
  } catch (e) {
    console.error(`❌ ${t.name}`);
    console.error(e && e.message ? e.message : e);
    process.exitCode = 1;
  }
}
console.log(`\n${passed} / ${tests.length} passed`);
