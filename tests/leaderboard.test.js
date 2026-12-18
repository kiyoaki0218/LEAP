/* ============================================================
   js/leaderboard.js（全国ランキング用の公開集計）の単体テスト
   実行: node tests/leaderboard.test.js
   ============================================================ */
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert");

vm.runInThisContext(fs.readFileSync(path.join(__dirname, "..", "js", "leaderboard.js"), "utf8"), { filename: "js/leaderboard.js" });
const L = globalThis.LeapLeaderboard;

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

test("weekStart は月曜はじまり", () => {
  assert.strictEqual(L.weekStart("2026-12-05"), "2026-11-30"); // 土曜 → 月曜
  assert.strictEqual(L.weekStart("2026-11-30"), "2026-11-30");
  assert.strictEqual(L.weekStart(""), "");
});

test("monthStart は月初", () => {
  assert.strictEqual(L.monthStart("2026-12-05"), "2026-12-01");
  assert.strictEqual(L.monthStart("bad"), "");
});

test("weekExpOf / monthExpOf は期間内のEXPだけを合計する", () => {
  const log = {
    "2026-11-01": 100,
    "2026-11-30": 50,
    "2026-12-01": 20,
    "2026-12-05": 30,
    "2026-12-06": 999
  };
  assert.strictEqual(L.weekExpOf(log, "2026-12-05"), 100); // 11-30 + 12-01 + 12-05（未来は数えない）
  assert.strictEqual(L.monthExpOf(log, "2026-12-05"), 50); // 12-01 + 12-05
  assert.strictEqual(L.weekExpOf(null, "2026-12-05"), 0);
});

test("partStatsOf は学科・Partごとに正誤を集計する", () => {
  const words = L.indexWords([
    { id: 1, part: 1, subject: "leap" },
    { id: 2, part: 1, subject: "leap" },
    { id: 101, part: 2, subject: "leap" },
    { id: 10001, part: 101, subject: "kobun" }
  ]);
  const stats = L.partStatsOf({
    1: { correct: 3, total: 5 },
    2: { correct: 4, total: 4 },
    101: { correct: 1, total: 2 },
    10001: { correct: 2, total: 6 },
    9999: { correct: 9, total: 9 } // 索引に無いIDは無視
  }, words);
  assert.deepStrictEqual(stats["leap:1"], { answered: 9, correct: 7 });
  assert.deepStrictEqual(stats["leap:2"], { answered: 2, correct: 1 });
  assert.deepStrictEqual(stats["kobun:101"], { answered: 6, correct: 2 });
  assert.strictEqual(Object.keys(stats).length, 3);
});

test("correctFromExp はEXPを正解数に換算する", () => {
  assert.strictEqual(L.correctFromExp(100), 10);
  assert.strictEqual(L.correctFromExp(95), 9);
  assert.strictEqual(L.correctFromExp(null), 0);
});

test("quickStatsExtras は公開してよい集計だけを返す", () => {
  const words = L.indexWords([{ id: 1, part: 1, subject: "leap" }]);
  const extras = L.quickStatsExtras({
    exp: 1234,
    expLog: { "2026-12-05": 100 },
    wordStats: { 1: { correct: 2, total: 3 } }
  }, words, "2026-12-05");
  assert.strictEqual(extras.exp, 1234);
  assert.strictEqual(extras.weekExp, 100);
  assert.strictEqual(extras.monthExp, 100);
  assert.strictEqual(extras.weekCorrect, 10); // 100 EXP ÷ 10
  assert.strictEqual(extras.monthCorrect, 10);
  assert.deepStrictEqual(extras.partStats["leap:1"], { answered: 3, correct: 2 });
  assert.deepStrictEqual(
    Object.keys(extras).sort(),
    ["exp", "monthCorrect", "monthExp", "partStats", "prevSeasonExp", "prevSeasonKey", "seasonExp", "seasonKey", "weekCorrect", "weekExp"]
  );
  assert.strictEqual(extras.seasonKey, "2026-Q4");
  assert.strictEqual(extras.seasonExp, 100);
  assert.strictEqual(extras.prevSeasonKey, "2026-Q3");
});

test("quickStatsExtras は correctLog の正解数を使い、EXP換算にしない", () => {
  const extras = L.quickStatsExtras({
    exp: 999,
    expLog: { "2026-12-05": 300 },
    correctLog: { "2026-12-05": 7 },
    wordStats: {}
  }, {}, "2026-12-05");
  assert.strictEqual(extras.weekCorrect, 7);
  assert.strictEqual(extras.monthCorrect, 7);
});

test("seasonInfo / prevSeasonInfo は暦の四半期を返す", () => {
  const s = L.seasonInfo("2026-12-18");
  assert.strictEqual(s.key, "2026-Q4");
  assert.strictEqual(s.start, "2026-10-01");
  assert.strictEqual(s.end, "2026-12-31");
  assert.strictEqual(s.nextStart, "2027-01-01");
  const p = L.prevSeasonInfo("2026-12-18");
  assert.strictEqual(p.key, "2026-Q3");
  assert.strictEqual(p.start, "2026-07-01");
  assert.strictEqual(p.end, "2026-09-30");
  assert.strictEqual(L.seasonInfo("bad"), null);
});

test("seasonExpOf / prevSeasonExpOf は四半期のEXPだけを合計する", () => {
  const log = {
    "2026-06-30": 999,
    "2026-07-01": 50,
    "2026-09-30": 70,
    "2026-10-01": 30,
    "2026-12-18": 20
  };
  assert.strictEqual(L.seasonExpOf(log, "2026-12-18"), 50);
  assert.strictEqual(L.prevSeasonExpOf(log, "2026-12-18"), 120);
});

test("tierFor は週間EXP上位%で階級を決め、上位1人を保証する", () => {
  assert.strictEqual(L.tierFor(1, 100).key, "master");
  assert.strictEqual(L.tierFor(2, 100).key, "platinum");
  assert.strictEqual(L.tierFor(6, 100).key, "gold");
  assert.strictEqual(L.tierFor(16, 100).key, "silver");
  assert.strictEqual(L.tierFor(36, 100).key, "bronze");
  assert.strictEqual(L.tierFor(1, 3).key, "master");
  assert.strictEqual(L.tierFor(2, 3).key, "silver");
  assert.strictEqual(L.tierFor(3, 3).key, "bronze"); // 参加3人: 1位=master, 2位=silver, 3位=bronze
  assert.strictEqual(L.tierFor(null, 10).key, "bronze");
  assert.strictEqual(L.tierFor(1, 0).key, "bronze");
  assert.strictEqual(L.seasonAwardPrefixId("master"), "pre_season_master");
  assert.strictEqual(L.seasonAwardPrefixId("platinum"), "pre_season_platinum");
  assert.strictEqual(L.seasonAwardPrefixId("gold"), "pre_season_gold");
  assert.strictEqual(L.seasonAwardPrefixId("silver"), "");
  assert.strictEqual(L.seasonAwardPrefixId("bronze"), "");
});

test("partScopes は全体＋LEAP＋古文の選択肢を返す", () => {
  const scopes = L.partScopes(
    [{ id: 1, desc: "重要・基礎単語" }],
    [{ id: 101, name: "1章 読解必修語" }]
  );
  assert.deepStrictEqual(scopes.map((s) => s.key), ["", "leap:1", "kobun:101"]);
  assert.ok(scopes[1].label.indexOf("Part") >= 0);
  // 引数なしのときは LEAP Part 1〜5 のフォールバック
  assert.strictEqual(L.partScopes().length, 6);
});

test("displayNameOf は称号つきの表示名を二重にしない", () => {
  // 表示名未設定のユーザーは display_name に称号がそのまま入る
  assert.strictEqual(
    L.displayNameOf({ prefix: "京都の", suffix: "京大志望", display_name: "京都の京大志望" }),
    "京都の京大志望"
  );
  // 自分の表示名を決めているユーザーは前称号＋表示名＋後称号
  assert.strictEqual(
    L.displayNameOf({ prefix: "京都の", suffix: "京大志望", display_name: "Masatensai" }),
    "京都のMasatensai京大志望"
  );
  // 表示名が空でも称号だけで表示する
  assert.strictEqual(L.displayNameOf({ prefix: "眠れる", suffix: "戦士", display_name: "" }), "眠れる戦士");
  assert.strictEqual(L.displayNameOf({}), "LEAPユーザー");
  assert.strictEqual(L.displayNameOf(null), "LEAPユーザー");
});

console.log("\n" + passed + " tests passed");
