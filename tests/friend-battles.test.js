/* ============================================================
   js/friend-battles.js（非同期1対1対戦）の単体テスト（依存なし）
   実行: node tests/friend-battles.test.js
   ============================================================ */
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert");

vm.runInThisContext(fs.readFileSync(path.join(__dirname, "..", "js", "friend-battles.js"), "utf8"), { filename: "js/friend-battles.js" });
const B = globalThis.LeapFriendBattles;

let passed = 0;
function test(name, fn) {
  try { fn(); passed += 1; console.log("ok - " + name); }
  catch (e) { console.error("FAIL - " + name); throw e; }
}

function row(overrides) {
  return Object.assign({
    id: "b1",
    challenger_id: "u1",
    opponent_id: "u2",
    subject: "leap",
    range_label: "Part 1",
    question_ids: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    status: "pending",
    challenger_score: null,
    challenger_elapsed: null,
    opponent_score: null,
    opponent_elapsed: null,
    winner_id: null,
    expires_at: "2026-12-25T00:00:00Z"
  }, overrides || {});
}

test("buildCreatePayload は7日期限・pending・問題IDを保持する", () => {
  const now = Date.parse("2026-12-18T00:00:00Z");
  const p = B.buildCreatePayload("u1", "u2", "leap", "Part 1", [1, 2, 3], now);
  assert.strictEqual(p.challenger_id, "u1");
  assert.strictEqual(p.opponent_id, "u2");
  assert.strictEqual(p.status, "pending");
  assert.strictEqual(p.expires_at, "2026-12-25T00:00:00.000Z");
  assert.deepStrictEqual(p.question_ids, [1, 2, 3]);
});

test("pickQuestionIds は重複なしで指定数を選ぶ", () => {
  const pool = Array.from({ length: 20 }, (_, i) => ({ id: i + 1 }));
  let seed = 0.1;
  const rnd = () => { seed = (seed * 9301 + 49297) % 233280 / 233280; return seed; };
  const ids = B.pickQuestionIds(pool, 10, rnd);
  assert.strictEqual(ids.length, 10);
  assert.strictEqual(new Set(ids).size, 10);
  ids.forEach(id => assert.ok(id >= 1 && id <= 20));
});

test("decideWinner は正解数優先、同点は短い時間、同じなら引き分け", () => {
  assert.strictEqual(B.decideWinner(8, 50, 7, 20, "u1", "u2"), "u1");
  assert.strictEqual(B.decideWinner(7, 50, 8, 20, "u1", "u2"), "u2");
  assert.strictEqual(B.decideWinner(8, 20, 8, 50, "u1", "u2"), "u1");
  assert.strictEqual(B.decideWinner(8, 50, 8, 20, "u1", "u2"), "u2");
  assert.strictEqual(B.decideWinner(8, 30, 8, 30, "u1", "u2"), null);
});

test("outcomeFor は挑戦者・相手それぞれの勝敗を返す", () => {
  const done = row({ status: "completed", challenger_score: 8, opponent_score: 6, winner_id: "u1", challenger_elapsed: 40, opponent_elapsed: 35 });
  const o1 = B.outcomeFor(done, "u1");
  assert.strictEqual(o1.result, "win");
  assert.strictEqual(o1.myScore, 8);
  assert.strictEqual(o1.oppScore, 6);
  assert.strictEqual(o1.myElapsed, 40);
  assert.strictEqual(o1.oppElapsed, 35);
  const fromOpp = B.outcomeFor(done, "u2");
  assert.strictEqual(fromOpp.myElapsed, 35);
  assert.strictEqual(fromOpp.oppElapsed, 40);
  const o2 = B.outcomeFor(done, "u3");
  assert.strictEqual(o2.role, "");
  const draw = row({ status: "completed", challenger_score: 8, opponent_score: 8, challenger_elapsed: 30, opponent_elapsed: 30, winner_id: null });
  assert.strictEqual(B.outcomeFor(draw, "u2").result, "draw");
});

test("期限切れ・キャンセル・完了の状態を正しく扱う", () => {
  const now = Date.parse("2026-12-26T00:00:00Z");
  assert.strictEqual(B.statusOf(row(), now), "expired");
  assert.strictEqual(B.statusOf(row({ status: "declined" }), now), "declined");
  assert.strictEqual(B.statusOf(row({ status: "completed", winner_id: "u1" }), now), "completed");
});

test("canPlay / canDecline は自分の未プレイと権限を判定する", () => {
  assert.strictEqual(B.canPlay(row(), "u2"), true);
  assert.strictEqual(B.canPlay(row({ challenger_score: 8 }), "u2"), true);
  assert.strictEqual(B.canPlay(row({ challenger_score: 8 }), "u1"), false);
  assert.strictEqual(B.canPlay(row(), "u3"), false);
  assert.strictEqual(B.canDecline(row(), "u2"), true);
  assert.strictEqual(B.canDecline(row({ challenger_score: 8 }), "u2"), true);
  assert.strictEqual(B.canDecline(row(), "u1"), false);
});

test("報酬: 確定後に勝者・引き分けの両者が対象、敗者と未確定は0、受取済みは対象外", () => {
  const win = row({ status: "completed", challenger_score: 8, opponent_score: 6, challenger_elapsed: 30, opponent_elapsed: 25, winner_id: "u1" });
  assert.deepStrictEqual(B.rewardFor(win, "u1"), { eligible: true, coins: 100, exp: 50, reason: "win" });
  assert.deepStrictEqual(B.rewardFor(win, "u2"), { eligible: false, coins: 0, exp: 0, reason: "lose" });
  const draw = row({ status: "completed", challenger_score: 8, opponent_score: 8, challenger_elapsed: 30, opponent_elapsed: 30, winner_id: null });
  assert.deepStrictEqual(B.rewardFor(draw, "u1"), { eligible: true, coins: 50, exp: 25, reason: "draw" });
  assert.deepStrictEqual(B.rewardFor(draw, "u2"), { eligible: true, coins: 50, exp: 25, reason: "draw" });
  const pending = row({ challenger_score: 8 });
  assert.strictEqual(B.rewardFor(pending, "u2").eligible, false);
  const claimed = row({ status: "completed", challenger_score: 8, opponent_score: 6, winner_id: "u1", rewarded_challenger: true });
  assert.strictEqual(B.rewardFor(claimed, "u1").eligible, false);
  assert.strictEqual(B.rewardFor(win, "u3").eligible, false);
});

test("headToHead: 2人の確定対戦だけを集計して勝率と現在の連勝を返す", () => {
  const list = [
    row({ id: "b1", status: "completed", winner_id: "u1", challenger_score: 8, opponent_score: 5, challenger_at: "2026-12-01T10:00:00Z", opponent_at: "2026-12-01T11:00:00Z" }),
    row({ id: "b2", status: "completed", winner_id: "u2", challenger_score: 4, opponent_score: 7, challenger_at: "2026-12-02T10:00:00Z", opponent_at: "2026-12-02T11:00:00Z" }),
    row({ id: "b3", status: "completed", winner_id: "u1", challenger_score: 8, opponent_score: 8, challenger_elapsed: 20, opponent_elapsed: 30, challenger_at: "2026-12-03T10:00:00Z", opponent_at: "2026-12-03T11:00:00Z" }),
    row({ id: "b4", status: "completed", winner_id: "u1", challenger_score: 9, opponent_score: 2, challenger_at: "2026-12-04T10:00:00Z", opponent_at: "2026-12-04T11:00:00Z" }),
    row({ id: "b5", status: "pending" }),
    row({ id: "b6", challenger_id: "u1", opponent_id: "u3", status: "completed", winner_id: "u1", challenger_score: 9, opponent_score: 1, challenger_at: "2026-12-05T10:00:00Z" }),
    row({ id: "b7", status: "completed", winner_id: null, challenger_score: 5, opponent_score: 5, challenger_elapsed: 30, opponent_elapsed: 30, challenger_at: "2026-12-06T10:00:00Z", opponent_at: "2026-12-06T11:00:00Z" })
  ];
  const h = B.headToHead(list, "u1", "u2");
  assert.strictEqual(h.total, 5);
  assert.strictEqual(h.wins, 3);
  assert.strictEqual(h.losses, 1);
  assert.strictEqual(h.draws, 1);
  assert.strictEqual(h.winRate, 75);
  assert.strictEqual(h.currentStreak, 0);
  assert.strictEqual(h.streakType, "");
  assert.strictEqual(h.lastResult, "draw");
  const h3 = B.headToHead([list[0], list[1], list[2], list[3]], "u1", "u2");
  assert.strictEqual(h3.currentStreak, 2);
  assert.strictEqual(h3.streakType, "win");
  assert.strictEqual(h3.lastResult, "win");
  // 引き分けは連勝をリセットする
  const h2 = B.headToHead([list[0], list[6]], "u1", "u2");
  assert.strictEqual(h2.currentStreak, 0);
  assert.strictEqual(B.headToHead(list, "u1", "u1").total, 0);
});

test("weeklyLeague: 今週の確定対戦だけを勝点（勝3/分1/負0）で集計して順位付けする", () => {
  const now = Date.parse("2026-12-18T12:00:00");
  const inWeek = (iso) => new Date(iso).toISOString();
  const list = [
    // 今週: u1 vs u2 → u1勝ち
    row({ id: "w1", status: "completed", winner_id: "u1", challenger_score: 8, opponent_score: 5, challenger_at: inWeek("2026-12-15T10:00:00"), opponent_at: inWeek("2026-12-15T11:00:00") }),
    // 今週: u2 vs u1 → 引き分け（u1 challenger, u2 opponent）
    row({ id: "w2", status: "completed", winner_id: null, challenger_score: 5, opponent_score: 5, challenger_elapsed: 30, opponent_elapsed: 30, challenger_at: inWeek("2026-12-16T10:00:00"), opponent_at: inWeek("2026-12-16T11:00:00") }),
    // 今週: u2 vs u3 → u2勝ち
    row({ id: "w3", challenger_id: "u2", opponent_id: "u3", status: "completed", winner_id: "u2", challenger_score: 9, opponent_score: 4, challenger_at: inWeek("2026-12-17T10:00:00"), opponent_at: inWeek("2026-12-17T11:00:00") }),
    // 先週: 集計しない
    row({ id: "old", status: "completed", winner_id: "u3", challenger_id: "u3", opponent_id: "u1", challenger_score: 9, opponent_score: 1, challenger_at: inWeek("2026-12-10T10:00:00"), opponent_at: inWeek("2026-12-10T11:00:00") }),
    row({ id: "pend", status: "accepted" })
  ];
  const players = [
    { id: "u1", name: "あなた", isSelf: true },
    { id: "u2", name: "Bさん" },
    { id: "u3", name: "Cさん" }
  ];
  const league = B.weeklyLeague(list, players, now);
  assert.strictEqual(league.battles, 3);
  const rows = league.rows;
  // u2: 1勝1分=4点, u1: 1勝1分=4点（勝数同数→引き分け同数→自己優先で u1 が上）, u3: 0点
  assert.strictEqual(rows[0].id, "u1");
  assert.strictEqual(rows[0].points, 4);
  assert.strictEqual(rows[0].wins, 1);
  assert.strictEqual(rows[0].draws, 1);
  assert.strictEqual(rows[1].id, "u2");
  assert.strictEqual(rows[1].points, 4);
  assert.strictEqual(rows[1].wins, 1);
  assert.strictEqual(rows[1].draws, 1);
  assert.strictEqual(rows[1].losses, 1);
  assert.strictEqual(rows[2].id, "u3");
  assert.strictEqual(rows[2].points, 0);
  assert.strictEqual(rows[2].losses, 1);
});

test("壊れた入力でも落ちない", () => {
  const b = B.normalize(null);
  assert.strictEqual(b.subject, "leap");
  assert.strictEqual(b.status, "pending");
  assert.strictEqual(b.question_ids.length, 0);
  assert.strictEqual(B.outcomeFor(undefined, "u1").result, "pending");
});

console.log("\n" + passed + " tests passed");
