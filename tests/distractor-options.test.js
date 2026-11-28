/* ============================================================
   js/quiz-engine.js のダミー選択肢生成の単体テスト（依存なし）
   実行: node tests/distractor-options.test.js
   ------------------------------------------------------------
   回帰防止: 出題数を「全問」にすると blocked（セット内の他の正解）で
   候補が尽き、4択が作れずクイズを開始できない不具合。
   ============================================================ */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const src = fs.readFileSync(path.join(__dirname, "..", "js", "quiz-engine.js"), "utf8");

function slice(startMark, endMark) {
  const start = src.indexOf(startMark);
  const end = src.indexOf(endMark, start + 1);
  assert.ok(start >= 0 && end > start, `マーカーが見つかりません: ${startMark}`);
  return src.slice(start, end);
}

const distractorSrc = slice(
  "// ===== インテリジェントなダミー選択肢 =====",
  "// ===== 共有クイズコア"
);
const questionSrc = slice(
  "// 1問分の問題・選択肢を組み立てる。",
  "// コンボ数に応じた1問分の獲得コイン"
);

const sandbox = {
  ALL_WORDS: [],
  userData: { weakWords: {} },
  // 品詞はテスト用に「3語ごとに別品詞」にして同品詞優先ロジックを通す
  inferPos: (w) => `pos${(Number(w && w.id) || 0) % 3}`,
  shuffleArray: (arr) => arr.slice(),
  Math,
  Set,
  Number,
  String,
  Array,
  Object,
  isFinite
};
vm.createContext(sandbox);
vm.runInContext(`${distractorSrc}\n${questionSrc}`, sandbox, { filename: "js/quiz-engine.js" });

const pickDistractorWords = sandbox.pickDistractorWords;
const buildQuizQuestions = sandbox.buildQuizQuestions;
const buildQuizQuestion = sandbox.buildQuizQuestion;

function makeWords(count) {
  return Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    word: `word${i + 1}`,
    meaning: `意味${i + 1}`,
    pos: `pos${(i + 1) % 3}`
  }));
}

function assertFourOptions(question, label) {
  assert.strictEqual(question.options.length, 4, `${label}: 選択肢が4つではない`);
  const texts = question.options.map(o => o.text);
  assert.strictEqual(new Set(texts).size, 4, `${label}: 選択肢が重複している (${texts.join(" / ")})`);
  const correct = question.options.filter(o => o.isCorrect);
  assert.strictEqual(correct.length, 1, `${label}: 正解が1つではない`);
  assert.ok(texts.includes(correct[0].text), `${label}: 正解が選択肢に含まれていない`);
}

// 1) 全問出題: セット = プール全体でも必ず4択になる
{
  const all = makeWords(50);
  sandbox.ALL_WORDS = all;
  const questions = buildQuizQuestions(all, 0);
  assert.strictEqual(questions.length, 50, "全問出題: 問題数がプールの語数と一致しない");
  questions.forEach((q, i) => assertFourOptions(q, `全問 #${i + 1}`));
}

// 2) プールより多い出題数でも壊れない（全問と同じ経路）
{
  const all = makeWords(20);
  sandbox.ALL_WORDS = all;
  const questions = buildQuizQuestions(all, 999);
  assert.strictEqual(questions.length, 20, "出題数過多: 問題数がプールの語数になっていない");
  questions.forEach((q, i) => assertFourOptions(q, `出題数過多 #${i + 1}`));
}

// 3) 極端に小さい範囲（2語だけ）でも全データから補充して4択にする
{
  const all = makeWords(30);
  sandbox.ALL_WORDS = all;
  const questions = buildQuizQuestions(all.slice(0, 2), 0);
  assert.strictEqual(questions.length, 2, "2語範囲: 問題数が2ではない");
  questions.forEach((q, i) => assertFourOptions(q, `2語範囲 #${i + 1}`));
}

// 4) 一部だけ出題するときは従来どおり「セット内の他の正解」をダミーに使わない
{
  const all = makeWords(200);
  sandbox.ALL_WORDS = all;
  const questions = buildQuizQuestions(all, 10);
  const selectedMeanings = new Set(questions.map(q => q.word.meaning));
  assert.strictEqual(questions.length, 10, "一部出題: 問題数が10ではない");
  questions.forEach((q, i) => {
    assertFourOptions(q, `一部出題 #${i + 1}`);
    q.options.filter(o => !o.isCorrect).forEach(o => {
      assert.ok(
        !selectedMeanings.has(o.text),
        `一部出題 #${i + 1}: セット内の正解「${o.text}」がダミーに使われている`
      );
    });
  });
}

// 5) 単語モード（例文クイズ）でも全問出題で4択になる
{
  const all = makeWords(20);
  sandbox.ALL_WORDS = all;
  const blockedWords = new Set(all.map(w => w.word));
  const q = buildQuizQuestion(all[0], "word", new Set(), blockedWords, all);
  assertFourOptions(q, "単語モード全問");
}

// 6) 古文の ID 空間（10001〜）に英単語のダミーを混ぜない
{
  const leaps = makeWords(10);
  const kobun = Array.from({ length: 10 }, (_, i) => ({
    id: 10001 + i,
    word: `古語${i + 1}`,
    meaning: `古義${i + 1}`,
    pos: `pos${(i + 1) % 3}`
  }));
  sandbox.ALL_WORDS = [...leaps, ...kobun];
  const picked = pickDistractorWords(kobun[0], "meaning", new Set([kobun[0].meaning]), new Set(kobun.map(w => w.meaning)), 3, kobun);
  assert.strictEqual(picked.length, 3, "古文: ダミーが3つ選ばれていない");
  picked.forEach(w => assert.ok(w.id >= 10000, `古文: ID空間の違う語が混ざった (id=${w.id})`));
}

console.log("distractor-options: すべてのテストに合格しました");
