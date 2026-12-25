/* ============================================================
   examples_data.js / words_data.js のデータ検査テスト（依存なし）
   実行: node tests/examples-data.test.js
   - 単語詳細の word が words_data.js と一致するか
   - 例文の必須項目（en / ja / plain / prompt）が空でないか
   - 空欄（hasBlank / answer / prompt / 【…】）が整合しているか
   - 未変換の対象語括弧 [ … ] が残っていないか
   - LEAP_EXAMPLE_DATA の訳抜け・未変換括弧がないか
   ============================================================ */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.join(__dirname, "..");
const ctx = {};
vm.createContext(ctx);
vm.runInContext(
  fs.readFileSync(path.join(root, "words_data.js"), "utf8") + ";this.WORDS = LEAP_WORDS_DATA;",
  ctx,
  { filename: "words_data.js" }
);
vm.runInContext(
  fs.readFileSync(path.join(root, "examples_data.js"), "utf8") +
    ";this.DETAILS = LEAP_WORD_DETAILS;this.EXAMPLES = LEAP_EXAMPLE_DATA;",
  ctx,
  { filename: "examples_data.js" }
);

const WORDS = ctx.WORDS || [];
const DETAILS = ctx.DETAILS || {};
const EXAMPLES = ctx.EXAMPLES || {};
const BLANK = "[ ____ ]";

// 対象語の活用形（build_leap_data.js の looksLikeTarget と同じ判定）
const IRREGULAR_FORMS = {
  freeze: ["froze", "frozen"],
  sell: ["sold"],
  wear: ["wore", "worn"],
  weep: ["wept"],
  wake: ["woke", "woken"],
  sweep: ["swept"],
  shrink: ["shrank", "shrunk", "shrunken"],
  medium: ["media"],
  criterion: ["criteria"],
  millennium: ["millennia"]
};

function norm(s) {
  return String(s || "").toLowerCase().replace(/[^a-z -]/g, " ").replace(/\s+/g, " ").trim();
}

function singleMatch(t, w) {
  if (!t || !w) return false;
  if (t === w || t.startsWith(w) || w.startsWith(t)) return true;
  if (w.length >= 3 && w.endsWith("y")) {
    const stem = w.slice(0, -1) + "i";
    if (t.startsWith(stem) && /^(?:es|ed|er|est|ly)(?:\s|$)/.test(t.slice(stem.length))) return true;
  }
  if (w.length >= 3 && w.endsWith("e")) {
    const stem = w.slice(0, -1);
    if (t === stem + "ing" || t === stem + "ed" || t.startsWith(stem + "ing ") || t.startsWith(stem + "ed ")) return true;
  }
  if ((IRREGULAR_FORMS[w] || []).includes(t)) return true;
  return t.length >= 3 && w.length >= 3 && (t.includes(w) || w.includes(t));
}

function looksLikeTarget(token, word) {
  const t = norm(token);
  const w = norm(word);
  const tFirst = t.split(" ")[0];
  const wFirst = w.split(" ")[0];
  return singleMatch(t, w) || singleMatch(tFirst, wFirst) || singleMatch(t, wFirst) || singleMatch(tFirst, w);
}

// [× ...] は誤答注記、非 ASCII を含む括弧は発音記号なので対象外
function isIgnoredBracket(inner) {
  return inner.startsWith("×") || /[^\x00-\x7F]/.test(inner);
}

function findTargetBrackets(text, word) {
  const hits = [];
  for (const m of String(text || "").matchAll(/\[([^\]]+)\]/g)) {
    const inner = m[1];
    if (isIgnoredBracket(inner)) continue;
    if (looksLikeTarget(inner, word)) hits.push(m[0]);
  }
  return hits;
}

let passed = 0;
const tests = [];
function test(name, fn) { tests.push({ name, fn }); }

test("単語詳細の word が words_data.js と一致する", () => {
  const byId = new Map(WORDS.map((w) => [String(w.id), w.word]));
  const bad = [];
  for (const id of Object.keys(DETAILS)) {
    const expected = byId.get(String(id));
    if (expected !== undefined && DETAILS[id].word !== expected) {
      bad.push(`${id}: details="${DETAILS[id].word}" / words="${expected}"`);
    }
  }
  assert.deepStrictEqual(bad, []);
});

test("単語詳細の全例文に en / ja / plain / prompt があり、空欄が整合する", () => {
  const bad = [];
  let count = 0;
  for (const id of Object.keys(DETAILS)) {
    const d = DETAILS[id];
    (d.examples || []).forEach((ex, i) => {
      count += 1;
      const label = `${id}#${i}(${d.word})`;
      const en = String(ex.en || "");
      const ja = String(ex.ja || "");
      const plain = String(ex.plain || "");
      const prompt = String(ex.prompt || "");
      const answer = String(ex.answer || "");

      if (!en.trim()) bad.push(`${label}: en が空`);
      if (!ja.trim()) bad.push(`${label}: ja が空`);
      if (!plain.trim()) bad.push(`${label}: plain が空`);
      if (!prompt.trim()) bad.push(`${label}: prompt が空`);
      if (!en.trim() || !ja.trim() || !plain.trim() || !prompt.trim()) return;

      if (plain !== en.replace(/【/g, "").replace(/】/g, "")) bad.push(`${label}: plain が en と一致しない`);
      if (prompt !== en.replace(/【[^】]+】/g, BLANK)) bad.push(`${label}: prompt が en の空欄化と一致しない`);
      if ((en.match(/【/g) || []).length !== (en.match(/】/g) || []).length) bad.push(`${label}: 【】が閉じていない`);
      if (/[【】]/.test(plain) || /[【】]/.test(prompt)) bad.push(`${label}: plain / prompt に 【】が残る`);

      if (ex.hasBlank) {
        if (!answer.trim()) bad.push(`${label}: answer が空`);
        if (!en.includes(`【${answer}】`)) bad.push(`${label}: en に 【${answer}】 が無い`);
        if (!prompt.includes(BLANK)) bad.push(`${label}: prompt に空欄が無い`);
      } else if (answer || prompt.includes(BLANK)) {
        bad.push(`${label}: hasBlank=false なのに answer か空欄がある`);
      }

      for (const hit of findTargetBrackets(en, d.word)) bad.push(`${label}: 未変換の括弧 ${hit} (en)`);
      for (const hit of findTargetBrackets(plain, d.word)) bad.push(`${label}: 未変換の括弧 ${hit} (plain)`);
      if (en.includes("【【") || plain.includes("】】")) bad.push(`${label}: 二重の括弧`);
    });
  }
  assert.ok(count > 0, "例文が 0 件");
  assert.deepStrictEqual(bad, []);
});

test("LEAP_EXAMPLE_DATA に訳抜け・未変換の対象語括弧がない", () => {
  const bad = [];
  let count = 0;
  for (const id of Object.keys(EXAMPLES)) {
    const ex = EXAMPLES[id] || {};
    const d = DETAILS[id] || {};
    const label = `${id}(${d.word || ""})`;
    count += 1;
    const en = String(ex.en || "");
    if (!en.trim()) bad.push(`${label}: en が空`);
    if (!String(ex.ja || "").trim()) bad.push(`${label}: ja が空`);
    if (/[【】]/.test(en)) bad.push(`${label}: en に 【】が残る`);
    for (const hit of findTargetBrackets(en, d.word)) bad.push(`${label}: 未変換の括弧 ${hit}`);
  }
  assert.ok(count > 0, "LEAP_EXAMPLE_DATA が 0 件");
  assert.deepStrictEqual(bad, []);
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
