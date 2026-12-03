/* ============================================================
   js/kobun-reading.js（古文の読み上げ用・現代仮名遣い変換）の単体テスト
   実行: node tests/kobun-reading.test.js
   ============================================================ */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const src = fs.readFileSync(path.join(__dirname, "..", "js", "kobun-reading.js"), "utf8");
vm.runInThisContext(src, { filename: "js/kobun-reading.js" });
const R = globalThis.LeapKobunReading;
const modern = R.toModernKana;

let passed = 0;
const tests = [];
function test(name, fn) { tests.push({ name, fn }); }

test("stripAnnotations: 【漢字】・（補足）・〜 を落とす", () => {
  assert.strictEqual(R.stripAnnotations("うつろふ【移ろふ】"), "うつろふ");
  assert.strictEqual(R.stripAnnotations("たまふ（尊敬）【賜ふ・給ふ】"), "たまふ");
  assert.strictEqual(R.stripAnnotations("え〜打消"), "え、打消");
  assert.strictEqual(R.stripAnnotations(null), "");
});

test("字種: ゐ・ゑ・を・ぢ・づ を現代仮名に直す", () => {
  assert.strictEqual(modern("ゐる"), "いる");
  assert.strictEqual(modern("をかし"), "おかし");
  assert.strictEqual(modern("くちをし"), "くちおし");
  assert.strictEqual(modern("めづ"), "めず");
  assert.strictEqual(modern("あぢきなし"), "あじきなし");
});

test("語中のハ行: は→わ / ひ→い / ふ→う / へ→え / ほ→お", () => {
  assert.strictEqual(modern("あはれなり"), "あわれなり");
  assert.strictEqual(modern("いふ"), "いう");
  assert.strictEqual(modern("なほ"), "なお");
  assert.strictEqual(modern("おほす"), "おおす");
  assert.strictEqual(modern("うへ"), "うえ");
  assert.strictEqual(modern("こころばへ"), "こころばえ");
});

test("語頭のハ行は変えない（はべり・ふるさと・ひま）", () => {
  assert.strictEqual(modern("はべり"), "はべり");
  assert.strictEqual(modern("ふるさと"), "ふるさと");
  assert.strictEqual(modern("ひま"), "ひま");
  assert.strictEqual(modern("ひがこと"), "ひがこと");
});

test("語尾の「ふ」は単純に「う」（ならふ→ならう）", () => {
  assert.strictEqual(modern("ならふ"), "ならう");
  assert.strictEqual(modern("おこなふ"), "おこなう");
  assert.strictEqual(modern("とぶらふ"), "とぶらう");
  assert.strictEqual(modern("まどふ"), "まどう");
  assert.strictEqual(modern("のたまはす"), "のたまわす");
  assert.strictEqual(modern("うけたまはる"), "うけたまわる");
});

test("長音（う）: まうす→もうす / やう→よう / あふ→あう", () => {
  assert.strictEqual(modern("まうす"), "もうす");
  assert.strictEqual(modern("やうやう"), "ようよう");
  assert.strictEqual(modern("きやう"), "きょう");
  assert.strictEqual(modern("しやう"), "しょう");
  assert.strictEqual(modern("ぎやうがう"), "ぎょうごう");
  assert.strictEqual(modern("さうざうし"), "そうぞうし");
  assert.strictEqual(modern("あふ"), "あう");
});

test("長音（ふ）: けふ→きょう / せう→しょう / てふ→ちょう", () => {
  assert.strictEqual(modern("けふ"), "きょう");
  assert.strictEqual(modern("せうそこ"), "しょうそこ");
  assert.strictEqual(modern("てふ"), "ちょう");
  assert.strictEqual(modern("にほふ"), "におう");
  assert.strictEqual(modern("うつろふ"), "うつろう");
});

test("促音化: 思ひて→思って（漢字交じりでも動く）", () => {
  assert.strictEqual(modern("思ひて"), "思って");
  assert.strictEqual(modern("いひたる"), "いったる");
  assert.strictEqual(modern("思ひ出づ"), "思ひ出ず");
});

test("例外の語は OVERRIDES で読む", () => {
  assert.strictEqual(R.wordSpeechText({ word: "つかうまつる【仕うまつる】" }), "つかうまつる");
  assert.strictEqual(R.wordSpeechText({ word: "あらまほし" }), "あらまほし");
  assert.strictEqual(R.wordSpeechText({ word: "いうなり【優なり】" }), "ゆうなり");
  assert.strictEqual(R.wordSpeechText({ word: "なでふ・なんでふ" }), "などお・なんじょう");
  assert.strictEqual(R.wordSpeechText({ word: "いかがせむ・いかがはせむ" }), "いかがせん・いかがわせん");
});

test("wordSpeechText: データの reading を優先し、注記は読まない", () => {
  assert.strictEqual(R.wordSpeechText({ word: "あはれなり", reading: "あはれなり" }), "あわれなり");
  assert.strictEqual(R.wordSpeechText({ word: "あはれ", reading: "あわれ" }), "あわれ");
  assert.strictEqual(R.wordSpeechText({ word: "うつろふ【移ろふ】" }), "うつろう");
  assert.strictEqual(R.wordSpeechText({ word: "すむ【住む】" }), "すむ");
  assert.strictEqual(R.wordSpeechText({ word: "はべり【侍り】" }), "はべり");
  assert.strictEqual(R.wordSpeechText({ word: "まゐる【参る】" }), "まいる");
  assert.strictEqual(R.wordSpeechText(null), "");
});

test("例文: 文全体のかなを現代仮名遣いにする", () => {
  assert.strictEqual(modern("あはれなりけることかな"), "あわれなりけることかな");
  assert.strictEqual(modern("なほ、やうやうあけゆく"), "なお、ようようあけゆく");
  assert.strictEqual(modern(""), "");
  assert.strictEqual(modern(null), "");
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
