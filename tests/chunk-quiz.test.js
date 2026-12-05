/* ============================================================
   js/chunk-quiz.js（チャンク特化クイズの生成ロジック）の単体テスト
   実行: node tests/chunk-quiz.test.js
   ============================================================ */
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert");

const root = path.join(__dirname, "..");
vm.runInThisContext(fs.readFileSync(path.join(root, "js/chunk-quiz.js"), "utf8"), { filename: "js/chunk-quiz.js" });
const C = globalThis.LeapChunkQuiz;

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

test("前置詞のコロケーションを空欄にする", () => {
  const list = C.parseNote("頻出：agree with ～「(人、人の意見)に賛成する」", "agree");
  assert.strictEqual(list.length, 1);
  assert.strictEqual(list[0].type, "prep");
  assert.strictEqual(list[0].answer, "with");
  assert.strictEqual(list[0].pre, "agree");
  assert.strictEqual(list[0].ja, "(人、人の意見)に賛成する");
});

test("「～ / that SV「訳」」の訳を前のパターンに結びつける", () => {
  const list = C.parseNote(
    "頻出：agree with ～ / that SV「(人、人の意見)に賛成する」、agree to ～ / that SV「(計画、提案)に同意する」",
    "agree"
  );
  const withs = list.filter((c) => c.answer === "with");
  const tos = list.filter((c) => c.answer === "to");
  assert.strictEqual(withs.length, 1);
  assert.strictEqual(withs[0].ja, "(人、人の意見)に賛成する");
  assert.strictEqual(tos.length, 1);
  assert.strictEqual(tos[0].ja, "(計画、提案)に同意する");
});

test("括弧の内側の前置詞より外側を優先する", () => {
  const list = C.parseNote("頻出：be grateful (to A) for B「Bのことで(Aに)感謝している」", "grateful");
  assert.strictEqual(list[0].answer, "for");
});

test("前置詞がなければ動詞・名詞の組み合わせを空欄にする", () => {
  const noun = C.parseNote("頻出：gain weight「体重が増える」", "gain")[0];
  assert.strictEqual(noun.type, "noun");
  assert.strictEqual(noun.answer, "weight");

  const verb = C.parseNote("頻出：make an effort「努力する」", "effort")[0];
  assert.strictEqual(verb.type, "verb");
  assert.strictEqual(verb.answer, "make");
});

test("見出し語を含まないパターン・和文混じりは出題しない", () => {
  assert.deepStrictEqual(C.parseNote("頻出：that SV「～ということ」", "agree"), []);
  assert.deepStrictEqual(C.parseNote("反対：disagree「意見が合わない」", "agree"), []);
});

test("buildAll は実データから十分な数のチャンクを作る", () => {
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(
    fs.readFileSync(path.join(root, "examples_data.js"), "utf8") + "\n;globalThis.__D = LEAP_WORD_DETAILS;",
    ctx
  );
  const list = C.buildAll(ctx.__D);
  assert.ok(list.length >= 500, "チャンク数が少なすぎる: " + list.length);
  const words = new Set(list.map((c) => c.wordId)).size;
  assert.ok(words >= 350, "対象語が少なすぎる: " + words);
  assert.ok(list.every((c) => c.id > 0 && c.wordId > 0 && c.answer && c.ja));
  assert.ok(list.every((c) => ["prep", "verb", "noun"].indexOf(c.type) >= 0));
});

test("indexByWord / pick は語ごとに1問を決める", () => {
  const list = [
    { id: 1, wordId: 7, type: "noun", answer: "weight" },
    { id: 2, wordId: 7, type: "prep", answer: "on" }
  ];
  const map = C.indexByWord(list);
  assert.strictEqual(map[7].length, 2);
  assert.strictEqual(C.pick(map[7]).answer, "on"); // 前置詞タイプを優先
  assert.strictEqual(C.pick([]), null);
});

test("buildOptions は正解1つ＋ダミー3つを重複なしで返す", () => {
  const pool = [
    { id: 1, type: "prep", answer: "with" },
    { id: 2, type: "prep", answer: "to" },
    { id: 3, type: "prep", answer: "for" },
    { id: 4, type: "noun", answer: "weight" }
  ];
  const opts = C.buildOptions(pool[0], pool, 3);
  assert.strictEqual(opts.length, 4);
  assert.strictEqual(opts.filter((o) => o.isCorrect).length, 1);
  assert.strictEqual(opts[0].text, "with");
  assert.strictEqual(opts[0].isCorrect, true);
  const texts = opts.map((o) => o.text.toLowerCase());
  assert.strictEqual(new Set(texts).size, texts.length);
});

console.log("\n" + passed + " tests passed");
