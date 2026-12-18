/* ============================================================
   js/mock-worker.js の単体テスト（依存なし）
   実行: node tests/mock-worker.test.js
   ============================================================ */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

let posted = null;
const sandbox = {
  console,
  Math,
  Number,
  Array,
  Object,
  String,
  Error,
  self: {
    postMessage(msg) { posted = msg; }
  },
  importScripts(file) {
    const target = path.join(__dirname, "..", "js", path.basename(file));
    vm.runInContext(fs.readFileSync(target, "utf8"), context, { filename: target });
  }
};
const context = vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", "mock-worker.js"), "utf8"), context, { filename: "js/mock-worker.js" });

const worker = sandbox.self;

worker.onmessage({ data: null });
assert.strictEqual(posted, null);

worker.onmessage({ data: { type: "CALCULATE_ABILITY", requestId: "r1", items: [{ b: -1, correct: true }, { b: -1, correct: true }] } });
assert.strictEqual(posted.type, "ABILITY_RESULT");
assert.strictEqual(posted.requestId, "r1");
assert.strictEqual(posted.ok, true);
assert.strictEqual(posted.total, 2);
assert.ok(posted.deviation > 20 && posted.deviation <= 80);
assert.ok(posted.se > 0);

posted = null;
worker.onmessage({ data: { type: "OTHER", requestId: "r2" } });
assert.strictEqual(posted, null);

console.log("3 tests passed");
