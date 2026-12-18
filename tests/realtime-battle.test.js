/* ============================================================
   js/realtime-battle.js（B2 リアルタイム対戦の純粋ロジック）のテスト
   実行: node tests/realtime-battle.test.js
   ============================================================ */
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert");

vm.runInThisContext(fs.readFileSync(path.join(__dirname, "..", "js", "realtime-battle.js"), "utf8"), { filename: "js/realtime-battle.js" });
const R = globalThis.LeapRealtimeBattle;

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

function room(over) {
  return Object.assign({
    id: "11111111-2222-3333-4444-555555555555",
    host_id: "u1",
    guest_id: "",
    subject: "leap",
    range_label: "LEAP Part 1",
    question_ids: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    status: "waiting",
    host_score: null,
    host_elapsed: null,
    guest_score: null,
    guest_elapsed: null,
    winner_id: null,
    started_at: "",
    created_at: "2026-12-18T10:00:00Z",
    expires_at: "2099-01-01T00:00:00Z"
  }, over || {});
}

test("normalize は壊れた値を補正する", () => {
  const b = R.normalize({ id: 123, question_ids: ["1", "x", 2], status: "unknown" });
  assert.strictEqual(b.id, "123");
  assert.deepStrictEqual(b.question_ids, [1, 2]);
  assert.strictEqual(b.status, "waiting");
  assert.strictEqual(b.subject, "leap");
  assert.strictEqual(b.host_score, null);
});

test("channelName は battle:<room_id> を返す", () => {
  assert.strictEqual(R.channelName("abc"), "battle:abc");
  assert.strictEqual(R.channelName(""), "");
});

test("parseRoomId はIDと招待URLの両方から取り出せる", () => {
  const id = "11111111-2222-3333-4444-555555555555";
  assert.strictEqual(R.parseRoomId(id), id);
  assert.strictEqual(R.parseRoomId(`https://example.com/?battle=${id}`), id);
  assert.strictEqual(R.parseRoomId(`https://example.com/?foo=1&realtime=${id}`), id);
  assert.strictEqual(R.parseRoomId("not-a-room"), "");
  assert.strictEqual(R.parseRoomId(""), "");
});

test("参加者・ホスト判定と期限切れを正しく扱う", () => {
  const b = room({ guest_id: "u2" });
  assert.strictEqual(R.isParticipant(b, "u1"), true);
  assert.strictEqual(R.isParticipant(b, "u2"), true);
  assert.strictEqual(R.isParticipant(b, "u3"), false);
  assert.strictEqual(R.isHost(b, "u1"), true);
  assert.strictEqual(R.isHost(b, "u2"), false);
  const expired = room({ expires_at: "2020-01-01T00:00:00Z" });
  assert.strictEqual(R.statusOf(expired, Date.parse("2026-12-18T12:00:00Z")), "expired");
  assert.strictEqual(R.statusOf(room(), Date.parse("2026-12-18T12:00:00Z")), "waiting");
});

test("canStart はホストのみ・相手参加済み・ready のときだけ", () => {
  const ready = room({ guest_id: "u2", status: "ready" });
  assert.strictEqual(R.canStart(ready, "u1"), true);
  assert.strictEqual(R.canStart(ready, "u2"), false);
  assert.strictEqual(R.canStart(room(), "u1"), false);
  assert.strictEqual(R.canStart(room({ guest_id: "u2", status: "playing" }), "u1"), false);
});

test("canJoin は待機中の他人だけ・定員満了は不可", () => {
  assert.strictEqual(R.canJoin(room(), "u2"), true);
  assert.strictEqual(R.canJoin(room(), "u1"), false);
  assert.strictEqual(R.canJoin(room({ guest_id: "u2", status: "ready" }), "u2"), true);
  assert.strictEqual(R.canJoin(room({ guest_id: "u2", status: "ready" }), "u3"), false);
  assert.strictEqual(R.canJoin(room({ status: "cancelled" }), "u2"), false);
});

test("canCancel はホストのみ・待機中か準備完了のときだけ", () => {
  assert.strictEqual(R.canCancel(room(), "u1"), true);
  assert.strictEqual(R.canCancel(room({ guest_id: "u2", status: "ready" }), "u1"), true);
  assert.strictEqual(R.canCancel(room({ status: "playing" }), "u1"), false);
  assert.strictEqual(R.canCancel(room(), "u2"), false);
});

test("outcomeFor はホスト・ゲスト両視点の勝敗を返す", () => {
  // ホスト 8/10 30秒、ゲスト 8/10 25秒 → ゲスト勝ち
  const done = room({ guest_id: "u2", status: "completed", host_score: 8, host_elapsed: 30, guest_score: 8, guest_elapsed: 25, winner_id: "u2" });
  const hostView = R.outcomeFor(done, "u1");
  const guestView = R.outcomeFor(done, "u2");
  assert.strictEqual(hostView.result, "lose");
  assert.strictEqual(hostView.myScore, 8);
  assert.strictEqual(hostView.oppScore, 8);
  assert.strictEqual(hostView.myElapsed, 30);
  assert.strictEqual(guestView.result, "win");
  assert.strictEqual(guestView.myElapsed, 25);
  // 引き分け
  const draw = room({ guest_id: "u2", status: "completed", host_score: 7, host_elapsed: 20, guest_score: 7, guest_elapsed: 20, winner_id: null });
  assert.strictEqual(R.outcomeFor(draw, "u1").result, "draw");
  // 対戦中で自分だけ送信済み
  const playing = room({ guest_id: "u2", status: "playing", host_score: 9, host_elapsed: 22 });
  const mid = R.outcomeFor(playing, "u1");
  assert.strictEqual(mid.result, null);
  assert.strictEqual(mid.playedMine, true);
  assert.strictEqual(mid.playedOpp, false);
  // 第三者
  assert.strictEqual(R.outcomeFor(playing, "u3").allowed, false);
});

test("decidedBy は正解数・同点時のタイム差・完全引き分けを区別する", () => {
  const base = { id: "r1", host_id: "h", guest_id: "g", status: "completed" };
  assert.strictEqual(R.decidedBy({ ...base, host_score: 8, guest_score: 7, host_elapsed: 30, guest_elapsed: 20 }), "score");
  assert.strictEqual(R.decidedBy({ ...base, host_score: 8, guest_score: 8, host_elapsed: 25, guest_elapsed: 30 }), "time");
  assert.strictEqual(R.decidedBy({ ...base, host_score: 8, guest_score: 8, host_elapsed: 30, guest_elapsed: 30 }), "draw");
  assert.strictEqual(R.decidedBy({ ...base, status: "playing", host_score: 8, guest_score: 8 }), "");
});

test("statusLabel は状態の日本語ラベルを返す", () => {
  const now = Date.parse("2026-12-18T12:00:00Z");
  assert.strictEqual(R.statusLabel(room(), now), "相手の参加待ち");
  assert.strictEqual(R.statusLabel(room({ guest_id: "u2", status: "ready" }), now), "相手が参加しました");
  assert.strictEqual(R.statusLabel(room({ status: "playing" }), now), "対戦中");
  assert.strictEqual(R.statusLabel(room({ status: "completed" }), now), "対戦終了");
});

console.log(`\n${passed} tests passed`);
if (passed < 9) process.exit(1);
