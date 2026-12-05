/* ============================================================
   chunks_data.js の生成スクリプト
   ------------------------------------------------------------
   使い方: node patches/build_chunk_data.js
   入力: examples_data.js（LEAP_WORD_DETAILS[].notes の「頻出：…」）
   出力: chunks_data.js（const LEAP_CHUNK_DATA = [...]）
   何度実行しても同じ結果になる（単語ID＋英文で重複排除）。
   ============================================================ */
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");

require(path.join(root, "js", "chunk-quiz.js"));
const LeapChunkQuiz = globalThis.LeapChunkQuiz;

const ctx = {};
vm.createContext(ctx);
vm.runInContext(read("examples_data.js") + "\n;globalThis.__DETAILS = LEAP_WORD_DETAILS;", ctx);
const details = ctx.__DETAILS;

const chunks = LeapChunkQuiz.buildAll(details);
if (!chunks.length) {
  console.error("チャンクを生成できませんでした");
  process.exit(1);
}

const lines = chunks.map((c) => "  " + JSON.stringify(c) + ",");
const out = [
  "/* ============================================================",
  "   頻出コラムから生成したチャンク（コロケーション）データ",
  "   ------------------------------------------------------------",
  "   生成: node patches/build_chunk_data.js（手で編集しない）",
  "   LEAP_CHUNK_DATA = [{ id, wordId, word, part, en, pre, answer, post, ja, type }]",
  "     en     … パターン全体（英文）",
  "     pre/post … 空欄（answer）の前後。問題文は pre + ' ___ ' + post",
  "     ja     … パターンの日本語訳",
  "     type   … prep（前置詞）/ verb / noun（空欄の種類）",
  "   ============================================================ */",
  "",
  "const LEAP_CHUNK_DATA = [",
  ...lines,
  "];",
  "",
  "if (typeof module !== \"undefined\" && module.exports) module.exports = LEAP_CHUNK_DATA;",
  ""
].join("\n");

fs.writeFileSync(path.join(root, "chunks_data.js"), out, "utf8");

const types = chunks.reduce((acc, c) => { acc[c.type] = (acc[c.type] || 0) + 1; return acc; }, {});
const words = new Set(chunks.map((c) => c.wordId)).size;
console.log("chunks:", chunks.length, "words:", words, "types:", JSON.stringify(types));
