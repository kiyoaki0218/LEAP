/* ============================================================
   js/word-status.js（学習状況の判定・集計）の単体テスト（依存なし）
   実行: node tests/word-status.test.js
   ============================================================ */
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert");

const src = fs.readFileSync(path.join(__dirname, "..", "js", "word-status.js"), "utf8");
vm.runInThisContext(src, { filename: "js/word-status.js" });
const WS = globalThis.LeapWordStatus;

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

function stat(overrides) {
  return Object.assign({ correct: 0, total: 0 }, overrides || {});
}

test("未学習は unlearned", () => {
  assert.strictEqual(WS.statusOf(undefined), "unlearned");
  assert.strictEqual(WS.statusOf(stat({})), "unlearned");
  assert.strictEqual(WS.statusOfStyle(undefined, "normal"), "unlearned");
  assert.strictEqual(WS.statusOfStyle(stat({}), "listening"), "unlearned");
});

test("分野別: 通常4択だけ解いていてもリスニングは unlearned", () => {
  const s = stat({
    correct: 3, total: 3,
    byStyle: { normal: { correct: 3, total: 3 } }
  });
  assert.strictEqual(WS.statusOfStyle(s, "normal"), "settled");
  assert.strictEqual(WS.statusOfStyle(s, "listening"), "unlearned");
  assert.strictEqual(WS.statusOfStyle(s, "context"), "unlearned");
});

test("分野別: 正答率50%未満は weak（正解0でも weak）、条件未達は learning", () => {
  const s = stat({
    correct: 2, total: 5,
    byStyle: {
      normal: { correct: 1, total: 4 },
      listening: { correct: 1, total: 1 }
    }
  });
  assert.strictEqual(WS.statusOfStyle(s, "normal"), "weak");
  assert.strictEqual(WS.statusOfStyle(s, "listening"), "learning");
});

test("分野別: 正解3回以上・正答率90%以上は settled", () => {
  const s = stat({
    correct: 9, total: 10,
    byStyle: { normal: { correct: 9, total: 10 }, spelling: { correct: 8, total: 10 } }
  });
  assert.strictEqual(WS.statusOfStyle(s, "normal"), "settled");
  assert.strictEqual(WS.statusOfStyle(s, "spelling"), "learning");
});

test("単語全体: 片方向だけなら settled（定着）で止まる", () => {
  const s = stat({ correct: 6, total: 6, byStyle: { normal: { correct: 6, total: 6 } } });
  assert.strictEqual(WS.statusOf(s, { strictMaster: true }), "settled");
  assert.strictEqual(WS.nextStep(s, { strictMaster: true }), "和英（日→英）が未プレイ");
});

test("マスター: 英→日と和英の両方が条件を満たすと mastered（分野別は別枠）", () => {
  const s = stat({
    correct: 8, total: 8,
    byStyle: { normal: { correct: 4, total: 4 }, ja_to_en: { correct: 4, total: 4 } }
  });
  assert.strictEqual(WS.statusOf(s, { strictMaster: true }), "mastered");
  assert.strictEqual(WS.isMastered(s, { strictMaster: true }), true);
  // マスターでも分野別の状態はその分野の記録だけで判定する（未プレイは未学習）
  assert.strictEqual(WS.statusOfStyle(s, "normal"), "settled");
  assert.strictEqual(WS.statusOfStyle(s, "ja_to_en"), "settled");
  assert.strictEqual(WS.statusOfStyle(s, "listening"), "unlearned");
});

test("マスターでも、リスニングの記録が弱ければリスニングは weak のまま", () => {
  const s = stat({
    correct: 33, total: 34,
    byStyle: {
      normal: { correct: 30, total: 30 },
      ja_to_en: { correct: 3, total: 3 },
      listening: { correct: 0, total: 1 }
    }
  });
  assert.strictEqual(WS.isMastered(s), true);
  assert.strictEqual(WS.statusOfStyle(s, "normal"), "settled");
  assert.strictEqual(WS.statusOfStyle(s, "listening"), "weak");
});

test("マスター: 和英の正答率が低いと settled", () => {
  const s = stat({
    correct: 63, total: 66,
    byStyle: { normal: { correct: 60, total: 60 }, ja_to_en: { correct: 3, total: 6 } }
  });
  assert.strictEqual(WS.statusOf(s, { strictMaster: true }), "settled");
});

test("strictMaster:false なら旧基準で mastered", () => {
  const s = stat({ correct: 3, total: 3, byStyle: { normal: { correct: 3, total: 3 } } });
  assert.strictEqual(WS.statusOf(s, { strictMaster: false }), "mastered");
});

test("旧データ: 和英だけ残し、それ以外の分野は未学習から開始する", () => {
  const s = stat({ correct: 5, total: 7, jaToEnStats: { correct: 1, total: 2 } });
  const by = WS.byStyleOf(s);
  assert.deepStrictEqual(by.ja_to_en, { correct: 1, total: 2 });
  assert.deepStrictEqual(by.normal, { correct: 0, total: 0 });
  assert.strictEqual(WS.statusOfStyle(s, "normal"), "unlearned");
  assert.strictEqual(WS.statusOfStyle(s, "listening"), "unlearned");
  assert.strictEqual(WS.statusOfStyle(s, "ja_to_en"), "learning");
  assert.strictEqual(WS.statusOf(s), "learning");
});

test("旧データ: 両方向マスターだった単語は mastered を引き継ぐ（分野別は未学習）", () => {
  const s = stat({ correct: 6, total: 6, jaToEnStats: { correct: 3, total: 3 } });
  assert.strictEqual(WS.legacyMastered(s), true);
  assert.strictEqual(WS.statusOf(s), "mastered");
  assert.strictEqual(WS.isMastered(s), true);
  assert.strictEqual(WS.statusOfStyle(s, "ja_to_en"), "settled");
  assert.strictEqual(WS.statusOfStyle(s, "listening"), "unlearned");
  // 旧データで片方向だけならマスターではない
  const one = stat({ correct: 6, total: 6 });
  assert.strictEqual(WS.legacyMastered(one), false);
  assert.strictEqual(WS.statusOf(one), "unlearned");
});

test("ensureMasteredStyles: 旧マスター語の英→日と和英に定着タグを付ける", () => {
  const s = stat({ correct: 6, total: 6, jaToEnStats: { correct: 3, total: 3 } });
  assert.strictEqual(WS.ensureMasteredStyles(s), true);
  assert.strictEqual(s.mastered, true);
  assert.strictEqual(WS.isMastered(s), true);
  assert.strictEqual(WS.statusOfStyle(s, "normal"), "settled");
  assert.strictEqual(WS.statusOfStyle(s, "ja_to_en"), "settled");
  assert.strictEqual(WS.statusOfStyle(s, "listening"), "unlearned");
  assert.deepStrictEqual(s.byStyle.normal, { correct: 3, total: 3 });
  assert.deepStrictEqual(s.byStyle.ja_to_en, { correct: 3, total: 3 });
  assert.strictEqual(s.styleMasterMigrated, true);
});

test("ensureMasteredStyles: リスニングだけで作ったマスターも英→日/和英に定着タグを付ける", () => {
  const s = stat({
    correct: 8, total: 8,
    byStyle: {
      listening: { correct: 4, total: 4 },
      ja_to_en: { correct: 4, total: 4 }
    }
  });
  assert.strictEqual(WS.isMastered(s), true);
  WS.ensureMasteredStyles(s);
  assert.strictEqual(WS.statusOfStyle(s, "normal"), "settled");
  assert.strictEqual(WS.statusOfStyle(s, "ja_to_en"), "settled");
  assert.strictEqual(WS.statusOfStyle(s, "listening"), "settled");
  assert.deepStrictEqual(s.byStyle.normal, { correct: 3, total: 3 });
  assert.deepStrictEqual(s.byStyle.ja_to_en, { correct: 4, total: 4 });
});

test("ensureMasteredStyles: 既存の定着記録は減らさず、移行後は再適用しない", () => {
  const s = stat({
    correct: 13, total: 14, mastered: true,
    byStyle: {
      normal: { correct: 10, total: 10 },
      ja_to_en: { correct: 3, total: 4 }
    }
  });
  WS.ensureMasteredStyles(s);
  assert.deepStrictEqual(s.byStyle.normal, { correct: 10, total: 10 });
  assert.deepStrictEqual(s.byStyle.ja_to_en, { correct: 4, total: 4 });
  // 一度移行した後に間違えて定着条件を外れても、再読み込みで戻さない
  s.byStyle.normal = { correct: 3, total: 4 };
  assert.strictEqual(WS.ensureMasteredStyles(s), false);
  assert.strictEqual(WS.statusOfStyle(s, "normal"), "learning");
});

test("ensureMasteredStyles: マスターでない語には定着タグを付けず、移行済みにする", () => {
  const s = stat({ correct: 0, total: 2, byStyle: { normal: { correct: 0, total: 2 } } });
  WS.ensureMasteredStyles(s);
  assert.strictEqual(WS.statusOfStyle(s, "normal"), "weak");
  assert.strictEqual(WS.statusOfStyle(s, "ja_to_en"), "unlearned");
  assert.strictEqual(s.styleMasterMigrated, true);
});

test("summaryOf は分野別の平均と最弱分野を返す", () => {
  const s = stat({
    correct: 13, total: 14,
    byStyle: {
      normal: { correct: 10, total: 10 },
      context: { correct: 3, total: 4 }
    }
  });
  const sum = WS.summaryOf(s);
  assert.deepStrictEqual(sum.played, ["normal", "context"]);
  assert.strictEqual(sum.avg, 88);
  assert.strictEqual(sum.weakest.style, "context");
  assert.deepStrictEqual(sum.unplayed, ["listening", "spelling", "ja_to_en", "chunk"]);
});

test("summaryOf は未プレイのみなら avg=null", () => {
  const sum = WS.summaryOf(stat({}));
  assert.strictEqual(sum.avg, null);
  assert.strictEqual(sum.played.length, 0);
});

test("recordAnswer は旧データの和英を残し、通常4択は0から加算する", () => {
  const s = stat({ correct: 5, total: 7, jaToEnStats: { correct: 1, total: 2 } });
  WS.recordAnswer(s, "normal", false);
  const by = WS.byStyleOf(s);
  assert.deepStrictEqual(by.ja_to_en, { correct: 1, total: 2 });
  assert.deepStrictEqual(by.normal, { correct: 0, total: 1 });
});

test("recordAnswer は旧マスターの印を保存し、分野別には加算する", () => {
  const s = stat({ correct: 6, total: 6, jaToEnStats: { correct: 3, total: 3 } });
  WS.recordAnswer(s, "listening", true);
  assert.strictEqual(s.mastered, true);
  assert.strictEqual(WS.isMastered(s), true);
  assert.strictEqual(WS.statusOfStyle(s, "listening"), "learning");
  assert.deepStrictEqual(WS.byStyleOf(s).ja_to_en, { correct: 3, total: 3 });
});

test("recordAnswer は和英を別分野として加算する（二重計上しない）", () => {
  const s = stat({ correct: 3, total: 3, byStyle: { normal: { correct: 3, total: 3 } } });
  WS.recordAnswer(s, "ja_to_en", true);
  WS.recordAnswer(s, "ja_to_en", false);
  const by = WS.byStyleOf(s);
  assert.deepStrictEqual(by.ja_to_en, { correct: 1, total: 2 });
  assert.deepStrictEqual(by.normal, { correct: 3, total: 3 });
});

test("recordAnswer は未知のスタイルを normal として扱う", () => {
  const s = stat({ correct: 0, total: 0 });
  WS.recordAnswer(s, "unknown", true);
  assert.deepStrictEqual(WS.byStyleOf(s).normal, { correct: 1, total: 1 });
});

test("lifetimeAnswers は dailyLog / wordStats / totalAnswers の最大を返す", () => {
  assert.strictEqual(WS.lifetimeAnswers({ dailyLog: { "2026-12-01": 30, "2026-12-02": 12 } }), 42);
  assert.strictEqual(WS.lifetimeAnswers({
    dailyLog: { "2026-12-01": 5 },
    wordStats: { 1: { total: 10 }, 2: { total: 4 } }
  }), 14);
  assert.strictEqual(WS.lifetimeAnswers({ dailyLog: { "2026-12-01": 5 }, totalAnswers: 120 }), 120);
  assert.strictEqual(WS.lifetimeAnswers({}), 0);
});

test("lifetimeCorrect は EXP を使わず、totalCorrect と wordStats の正解合計の最大を返す", () => {
  assert.strictEqual(WS.lifetimeCorrect({}), 0);
  assert.strictEqual(WS.lifetimeCorrect({ exp: 9990, totalCorrect: 3 }), 3);
  assert.strictEqual(WS.lifetimeCorrect({ exp: 9990, wordStats: { 1: { correct: 2 }, 2: { correct: 4 } } }), 6);
  assert.strictEqual(WS.lifetimeCorrect({ totalCorrect: 8, wordStats: { 1: { correct: 2 } } }), 8);
});

test("countStatuses は5段階の件数を返す", () => {
  const counts = WS.countStatuses({
    1: stat({ correct: 0, total: 0 }),
    2: stat({ correct: 1, total: 4, byStyle: { normal: { correct: 1, total: 4 } } }),
    3: stat({ correct: 1, total: 1, byStyle: { normal: { correct: 1, total: 1 } } }),
    4: stat({ correct: 3, total: 3, byStyle: { normal: { correct: 3, total: 3 } } }),
    5: stat({
      correct: 6, total: 6,
      byStyle: {
        normal: { correct: 3, total: 3 },
        ja_to_en: { correct: 3, total: 3 }
      }
    }),
    6: stat({ correct: 9, total: 10, byStyle: { normal: { correct: 9, total: 10 } } })
  });
  assert.deepStrictEqual(counts, { unlearned: 1, weak: 1, learning: 1, settled: 2, mastered: 1 });
  assert.deepStrictEqual(WS.countStatuses(undefined), { unlearned: 0, weak: 0, learning: 0, settled: 0, mastered: 0 });
});

console.log("\n" + passed + " tests passed");
