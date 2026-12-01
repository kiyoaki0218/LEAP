/* ============================================================
   js/sm2.js（忘却曲線 SM-2）の単体テスト（依存なし）
   実行: node tests/sm2.test.js
   ============================================================ */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const src = fs.readFileSync(path.join(__dirname, "..", "js", "sm2.js"), "utf8");
vm.runInThisContext(src, { filename: "js/sm2.js" });
const S = globalThis.LeapSM2;

let passed = 0;
const tests = [];
function test(name, fn) { tests.push({ name, fn }); }

// 1) 回答時間から想起の質を決める
test("qualityFromAnswer: 正解は 1.5秒未満=5 / 3秒未満=4 / それ以上=3", () => {
  assert.strictEqual(S.qualityFromAnswer(true, 0), 5);
  assert.strictEqual(S.qualityFromAnswer(true, 1499), 5);
  assert.strictEqual(S.qualityFromAnswer(true, 1500), 4);
  assert.strictEqual(S.qualityFromAnswer(true, 2999), 4);
  assert.strictEqual(S.qualityFromAnswer(true, 3000), 3);
  assert.strictEqual(S.qualityFromAnswer(true, 60000), 3);
});

test("qualityFromAnswer: 誤答は常に0、時間不明も正解扱いで3", () => {
  assert.strictEqual(S.qualityFromAnswer(false, 100), 0);
  assert.strictEqual(S.qualityFromAnswer(false, undefined), 0);
  assert.strictEqual(S.qualityFromAnswer(true, undefined), 3);
  assert.strictEqual(S.qualityFromAnswer(true, -5), 3);
});

// 2) EF の更新式と下限
test("efAfter: SM-2 の式どおりに増減する", () => {
  assert.strictEqual(S.efAfter(2.5, 5), 2.6);
  assert.strictEqual(S.efAfter(2.5, 4), 2.5);
  assert.strictEqual(S.efAfter(2.5, 3), 2.36);
  assert.strictEqual(S.efAfter(2.5, 0), 1.7);
});

test("efAfter: 下限1.3を割らない", () => {
  let ef = 2.5;
  for (let i = 0; i < 10; i++) ef = S.efAfter(ef, 0);
  assert.strictEqual(ef, 1.3);
  assert.strictEqual(S.efAfter(0.2, 5), 1.4);
});

// 3) 間隔 I1=1, I2=3, In=round(I(n-1)×EF)
test("review: 正解を重ねると間隔が 1 → 3 → 8 → 20 日と伸びる", () => {
  let st = { ef: 2.5, interval: 0, repetitions: 0 };
  st = S.review(st, 4);
  assert.deepStrictEqual([st.interval, st.repetitions], [1, 1]);
  st = S.review(st, 4);
  assert.deepStrictEqual([st.interval, st.repetitions], [3, 2]);
  st = S.review(st, 4);
  assert.deepStrictEqual([st.interval, st.repetitions], [8, 3]);
  st = S.review(st, 4);
  assert.deepStrictEqual([st.interval, st.repetitions], [20, 4]);
  assert.strictEqual(st.ef, 2.5);
});

test("review: 正解が速いほど（q=5）間隔の伸びも大きい", () => {
  let st = { ef: 2.5, interval: 0, repetitions: 0 };
  st = S.review(st, 5);
  st = S.review(st, 5);
  st = S.review(st, 5);
  assert.strictEqual(st.interval, 8); // round(3 * 2.7) = 8
  assert.strictEqual(st.ef, 2.8);
});

test("review: 誤答（q<3）は間隔1日・連続正解0に戻し、EFを下げる", () => {
  const before = { ef: 2.5, interval: 8, repetitions: 3 };
  const after = S.review(before, 0);
  assert.strictEqual(after.interval, 1);
  assert.strictEqual(after.repetitions, 0);
  assert.strictEqual(after.ef, 1.7);
  // 引数は変更しない
  assert.deepStrictEqual(before, { ef: 2.5, interval: 8, repetitions: 3 });
});

test("review: 間隔は必ず1日以上（EFが下限でも伸びる）", () => {
  let st = { ef: 1.3, interval: 3, repetitions: 2 };
  st = S.review(st, 3);
  assert.ok(st.interval >= 1);
  assert.strictEqual(st.interval, 4); // round(3 * 1.3) = 4
});

// 4) 卒業判定（旧ステージ4クリア相当）
test("isGraduated: 次回間隔が20日以上で定着とみなす", () => {
  assert.strictEqual(S.isGraduated({ ef: 2.5, interval: 14, repetitions: 3 }), false);
  assert.strictEqual(S.isGraduated({ ef: 2.5, interval: 20, repetitions: 4 }), true);
  assert.strictEqual(S.isGraduated({ ef: 2.5, interval: 35, repetitions: 4 }), true);
  assert.strictEqual(S.isGraduated(null), false);
});

// 5) 旧データ（stage）からの移行
test("fromStage: 旧ステージ1〜4を間隔と連続正解数に読み替える", () => {
  assert.deepStrictEqual(S.fromStage(1), { ef: 2.5, interval: 1, repetitions: 0 });
  assert.deepStrictEqual(S.fromStage(2), { ef: 2.5, interval: 3, repetitions: 1 });
  assert.deepStrictEqual(S.fromStage(4), { ef: 2.5, interval: 14, repetitions: 3 });
  assert.deepStrictEqual(S.fromStage(99), { ef: 2.5, interval: 14, repetitions: 3 });
  assert.deepStrictEqual(S.fromStage(0), { ef: 2.5, interval: 1, repetitions: 0 });
});

test("fromStage(4) のあと正解1回で卒業する（旧仕様と同じ回数）", () => {
  const next = S.review(S.fromStage(4), 4);
  assert.strictEqual(next.repetitions, 4);
  assert.strictEqual(next.interval, 35);
  assert.strictEqual(S.isGraduated(next), true);
});

// 6) 壊れた保存値でも落ちない
test("normalize: 壊れた値は初期状態に寄せる", () => {
  assert.deepStrictEqual(S.normalize(null), { ef: 2.5, interval: 0, repetitions: 0, lastReviewed: "" });
  assert.deepStrictEqual(S.normalize({ ef: -1, interval: "x", repetitions: -3 }), { ef: 2.5, interval: 0, repetitions: 0, lastReviewed: "" });
  assert.strictEqual(S.normalize({ ef: 1.1 }).ef, 1.3);
  assert.strictEqual(S.normalize({ ef: "2.0", interval: "7", repetitions: "2", lastReviewed: "2026-12-01" }).interval, 7);
  assert.strictEqual(S.normalize({ lastReviewed: "2026-12-01" }).lastReviewed, "2026-12-01");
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
