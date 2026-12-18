/* ============================================================
   js/friend-goals.js（共同目標）の単体テスト（依存なし）
   実行: node tests/friend-goals.test.js
   ============================================================ */
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert");

vm.runInThisContext(fs.readFileSync(path.join(__dirname, "..", "js", "friend-goals.js"), "utf8"), { filename: "js/friend-goals.js" });
const G = globalThis.LeapFriendGoals;

let passed = 0;
function test(name, fn) {
  try { fn(); passed += 1; console.log("ok - " + name); }
  catch (e) { console.error("FAIL - " + name); throw e; }
}

test("buildCreatePayload は7日後を期限にし、初期進捗0の active を作る", () => {
  const now = Date.parse("2026-12-18T00:00:00Z");
  const p = G.buildCreatePayload("u1", "u2", "questions", 100, now);
  assert.strictEqual(p.creator_id, "u1");
  assert.strictEqual(p.partner_id, "u2");
  assert.strictEqual(p.target_type, "questions");
  assert.strictEqual(p.target_value, 100);
  assert.strictEqual(p.progress_creator, 0);
  assert.strictEqual(p.status, "active");
  assert.strictEqual(p.expires_at, "2026-12-25T00:00:00.000Z");
});

test("questions / correct は2人の進捗を合算する", () => {
  const g = G.normalize({ target_type: "questions", target_value: 100, progress_creator: 30, progress_partner: 25 });
  assert.strictEqual(G.progressTotal(g), 55);
  assert.strictEqual(G.summarize(g).remaining, 45);
  assert.strictEqual(G.summarize(g).pct, 55);
});

test("streak は大きい方の連続日数を使う", () => {
  const g = G.normalize({ target_type: "streak", target_value: 7, progress_creator: 5, progress_partner: 2 });
  assert.strictEqual(G.progressTotal(g), 5);
});

test("目標到達で completed、期限切れは expired", () => {
  const done = G.normalize({ target_type: "correct", target_value: 10, progress_creator: 7, progress_partner: 3, expires_at: "2026-12-25T00:00:00Z" });
  assert.strictEqual(G.statusOf(done, Date.parse("2026-12-26T00:00:00Z")), "completed");
  assert.strictEqual(G.isCompleted(done), true);
  const old = G.normalize({ target_type: "questions", target_value: 100, progress_creator: 1, status: "active", expires_at: "2026-12-25T00:00:00Z" });
  assert.strictEqual(G.statusOf(old, Date.parse("2026-12-26T00:00:00Z")), "expired");
  assert.strictEqual(G.statusOf(old, Date.parse("2026-12-24T00:00:00Z")), "active");
});

test("applyProgress は questions を加算し、streak は最大値を採用する", () => {
  const q = G.normalize({ creator_id: "u1", partner_id: "u2", target_type: "questions", target_value: 100, progress_creator: 3, progress_partner: 4 });
  const r1 = G.applyProgress(q, "u1", 2);
  assert.strictEqual(r1.goal.progress_creator, 5);
  assert.deepStrictEqual(r1.patch, { progress_creator: 5 });
  const r2 = G.applyProgress(q, "u2", 1);
  assert.strictEqual(r2.goal.progress_partner, 5);
  const s = G.normalize({ creator_id: "u1", partner_id: "u2", target_type: "streak", target_value: 7, progress_creator: 5 });
  const r3 = G.applyProgress(s, "u1", 3);
  assert.strictEqual(r3.goal.progress_creator, 5);
  const r4 = G.applyProgress(s, "u1", 8);
  assert.strictEqual(r4.goal.progress_creator, 8);
});

test("壊れた入力でも落ちない", () => {
  const g = G.normalize(null);
  assert.strictEqual(g.target_type, "questions");
  assert.strictEqual(g.target_value, 1);
  assert.strictEqual(G.summarize(undefined).completed, false);
});

console.log("\n" + passed + " tests passed");
