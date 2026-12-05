/* ============================================================
   js/content-report.js（データの誤り報告の本文組み立て）の単体テスト
   実行: node tests/content-report.test.js
   ============================================================ */
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert");

const src = fs.readFileSync(path.join(__dirname, "..", "js", "content-report.js"), "utf8");
vm.runInThisContext(src, { filename: "js/content-report.js" });
const R = globalThis.LeapContentReport;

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

test("build は category / page / subject を意見箱の形式で返す", () => {
  const p = R.build({ wordId: 10294, label: "古文 No.294 くやし（5章 入試攻略語）", type: "example" });
  assert.strictEqual(p.category, "bug");
  assert.strictEqual(p.page, "word:10294");
  assert.strictEqual(p.subject, "content:example");
  assert.strictEqual(p.typeLabel, "例文が違う");
  assert.ok(p.body.indexOf("【データの誤り】古文 No.294 くやし") === 0);
  assert.ok(p.body.indexOf("種別: 例文が違う") >= 0);
  assert.ok(p.body.indexOf("内容: （コメントなし）") >= 0);
});

test("build はコメントの改行・連続空白を1つに畳む", () => {
  const p = R.build({ wordId: 1, type: "meaning", comment: "  語義が  違う\nと思います。 " });
  assert.strictEqual(p.comment, "語義が 違う と思います。");
  assert.ok(p.body.indexOf("内容: 語義が 違う と思います。") >= 0);
});

test("build はコメントを500文字で切る", () => {
  const p = R.build({ wordId: 1, type: "other", comment: "あ".repeat(900) });
  assert.strictEqual(p.comment.length, R.COMMENT_MAX);
  assert.ok(p.body.length <= R.BODY_MAX);
});

test("未知の種別は「その他」に寄せる", () => {
  assert.strictEqual(R.typeOf("unknown").id, "other");
  assert.strictEqual(R.build({ wordId: 2, type: "nope" }).subject, "content:other");
});

test("単語IDが無効なら null（送信しない）", () => {
  assert.strictEqual(R.build({}), null);
  assert.strictEqual(R.build({ wordId: 0 }), null);
  assert.strictEqual(R.build({ wordId: "abc" }), null);
});

test("label が無いときは ID から作る", () => {
  const p = R.build({ wordId: 42, type: "meaning" });
  assert.ok(p.body.indexOf("単語 #42") >= 0);
});

console.log("\n" + passed + " tests passed");
