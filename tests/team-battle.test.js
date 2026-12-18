/* ============================================================
   js/team-battle.js の単体テスト（依存なし）
   実行: node tests/team-battle.test.js
   ============================================================ */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

vm.runInThisContext(fs.readFileSync(path.join(__dirname, "..", "js", "team-battle.js"), "utf8"), { filename: "js/team-battle.js" });
const T = globalThis.LeapTeamBattle;

let passed = 0;
const tests = [];
function test(name, fn) { tests.push({ name, fn }); }

test("validateName: 空は不可・前後空白を除いて24文字まで", () => {
  assert.ok(T.validateName("   "));
  assert.strictEqual(T.validateName("  朝の英単語部  "), "");
  assert.strictEqual(T.normalizeName("a".repeat(40)).length, 24);
});

test("normalizeTeam: メンバーと合計スコアを整える", () => {
  const team = T.normalizeTeam({
    id: "t1", name: "朝組", invite_code: "abc123", owner_id: "u1",
    members: [
      { user_id: "u1", display_name: "あきら", week_exp: 120 },
      { user_id: "u2", prefix: "銀の", suffix: "学者", week_exp: 80 }
    ]
  });
  assert.strictEqual(team.invite_code, "ABC123");
  assert.strictEqual(team.members.length, 2);
  assert.strictEqual(team.members[1].display_name, "銀の学者");
  assert.strictEqual(team.total_week_exp, 200);
  assert.strictEqual(T.openSlots(team).length, 1);
});

test("normalizeMember: 表示名が称号と同じなら二重にしない", () => {
  const m = T.normalizeMember({ display_name: "銀の学者", prefix: "銀の", suffix: "学者", weekExp: 50 });
  assert.strictEqual(m.display_name, "銀の学者");
  assert.strictEqual(m.week_exp, 50);
});

test("rankTeams: 合計EXP→正解数→人数→名前で順位付けし、同値は同順位", () => {
  const rows = T.rankTeams([
    { id: "a", name: "A", total_week_exp: 100, total_week_correct: 10, member_count: 2 },
    { id: "b", name: "B", total_week_exp: 300, total_week_correct: 30, member_count: 3 },
    { id: "c", name: "C", total_week_exp: 100, total_week_correct: 10, member_count: 2 }
  ]);
  assert.deepStrictEqual(rows.map(r => r.id), ["b", "a", "c"]);
  assert.strictEqual(rows[0].rank, 1);
  assert.strictEqual(rows[1].rank, 2);
  assert.strictEqual(rows[2].rank, 2);
});

test("myTeam / canJoin / isMember", () => {
  const teams = [
    { id: "t1", name: "A", members: [{ user_id: "u1" }] },
    { id: "t2", name: "B", is_my_team: true, members: [{ user_id: "u2" }] }
  ];
  assert.strictEqual(T.myTeam(teams, "u1").id, "t1");
  assert.strictEqual(T.isMember({ owner_id: "u9", members: [] }, "u9"), true);
  assert.strictEqual(T.canJoin({ members: [{ user_id: "u1" }, { user_id: "u2" }] }, "u3"), true);
  assert.strictEqual(T.canJoin({ members: [{ user_id: "u1" }, { user_id: "u2" }, { user_id: "u3" }] }, "u4"), false);
  assert.strictEqual(T.canJoin({ members: [{ user_id: "u1" }] }, "u1"), false);
});

test("normalizeInviteCode: 小文字・ハイフンを整える", () => {
  assert.strictEqual(T.normalizeInviteCode(" ab-c12 3 "), "ABC123");
});

for (const t of tests) {
  try { t.fn(); console.log("ok - " + t.name); passed += 1; }
  catch (e) { console.error("FAIL - " + t.name); process.exitCode = 1; throw e; }
}
console.log(`\n${passed} tests passed`);
