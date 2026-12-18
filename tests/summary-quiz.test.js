/* ============================================================
   js/summary-quiz.js（まとめ問題）の単体テスト
   実行: node tests/summary-quiz.test.js
   ============================================================ */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const src = fs.readFileSync(path.join(__dirname, "..", "js", "summary-quiz.js"), "utf8");
vm.runInThisContext(src, { filename: "js/summary-quiz.js" });
const S = globalThis.LeapSummaryQuiz;

let passed = 0;
const tests = [];
function test(name, fn) { tests.push({ name, fn }); }

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  };
}

const w1 = { id: 1, word: "agree", meaning: "賛成する" };
const w2 = { id: 2, word: "oppose", meaning: "反対する" };
const w3 = { id: 10001, word: "おどろく", meaning: "はっと気づく", subject: "kobun" };

test("isSlow: 8秒以上だけ時間がかかった扱い", () => {
  assert.strictEqual(S.isSlow(7999), false);
  assert.strictEqual(S.isSlow(8000), true);
  assert.strictEqual(S.isSlow(12000), true);
});

test("record: 速く正解した問題は追加しない", () => {
  const st = memoryStorage();
  assert.strictEqual(S.record(st, w1, { elapsedMs: 2000, isCorrect: true, now: 1 }), false);
  assert.strictEqual(S.count(st, "leap"), 0);
});

test("record: 時間がかかった正解・不正解を追加し、回数を数える", () => {
  const st = memoryStorage();
  assert.strictEqual(S.record(st, w1, { elapsedMs: 9000, isCorrect: true, now: 10 }), true);
  assert.strictEqual(S.record(st, w1, { elapsedMs: 1000, isCorrect: false, now: 20 }), true);
  const list = S.list(st, "leap");
  assert.strictEqual(list.length, 1);
  assert.strictEqual(list[0].slow, 1);
  assert.strictEqual(list[0].wrong, 1);
  assert.strictEqual(list[0].lastElapsedMs, 1000);
});

test("list / count / pick: ゾーンごとに分け、優先度の高い順に返す", () => {
  const st = memoryStorage();
  S.record(st, w1, { elapsedMs: 9000, isCorrect: true, now: 10 });
  S.record(st, w2, { elapsedMs: 15000, isCorrect: false, now: 20 });
  S.record(st, w3, { elapsedMs: 10000, isCorrect: true, now: 30 });
  assert.strictEqual(S.count(st, "leap"), 2);
  assert.strictEqual(S.count(st, "kobun"), 1);
  const picked = S.pick(st, "leap", 1);
  assert.strictEqual(picked[0].id, 2);
});

test("remove / clear: 個別削除と全消去", () => {
  const st = memoryStorage();
  S.record(st, w1, { elapsedMs: 10000, isCorrect: true, now: 1 });
  S.record(st, w2, { elapsedMs: 10000, isCorrect: true, now: 2 });
  assert.strictEqual(S.remove(st, 1), true);
  assert.strictEqual(S.count(st, "leap"), 1);
  S.clear(st);
  assert.strictEqual(S.count(st, "leap"), 0);
});

test("read / record: 壊れた保存データでも落ちない", () => {
  const st = memoryStorage();
  st.setItem(S.STORAGE_KEY, "{oops");
  assert.strictEqual(S.count(st, "leap"), 0);
  assert.strictEqual(S.record(st, w1, { elapsedMs: 9000, isCorrect: true, now: 5 }), true);
  assert.strictEqual(S.count(st, "leap"), 1);
});

for (const t of tests) {
  try {
    t.fn();
    passed += 1;
    console.log(`  ok   ${t.name}`);
  } catch (e) {
    console.error(`  FAIL ${t.name}: ${e.message}`);
    process.exitCode = 1;
  }
}
console.log(`\n${passed}/${tests.length} passed`);
