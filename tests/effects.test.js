/* ============================================================
   js/effects.js の単体テスト（依存なし）
   実行: node tests/effects.test.js
   ------------------------------------------------------------
   対象: 演出アニメーションの ON/OFF 判定（OS設定との連動・保存値の優先）と
         コンボ効果音の音程計算、演出 OFF 時に紙吹雪を出さないこと。
   ============================================================ */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const src = fs.readFileSync(path.join(__dirname, "..", "js", "effects.js"), "utf8");

// document / localStorage / matchMedia を差し替え可能にした sandbox を作る
function makeSandbox(options) {
  const opts = options || {};
  const store = Object.assign({}, opts.store || {});
  const reduced = !!opts.reducedMotion;
  const appended = [];
  const sandbox = {
    Math,
    Number,
    String,
    Array,
    Object,
    Date,
    JSON,
    localStorage: {
      getItem: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); }
    },
    window: {
      matchMedia: () => ({ matches: reduced }),
      devicePixelRatio: 1,
      performance: { now: () => 0 },
      innerWidth: 360,
      innerHeight: 640
    },
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
    document: {
      readyState: "complete",
      hidden: !!opts.hidden,
      documentElement: { classList: { toggle: () => {} } },
      getElementById: () => null,
      addEventListener: () => {},
      body: {
        appendChild: (el) => { appended.push(el); }
      },
      createElement: () => ({
        setAttribute: () => {},
        style: {},
        clientWidth: 360,
        clientHeight: 640,
        getContext: () => (opts.noContext ? null : {
          scale: () => {}, clearRect: () => {}, save: () => {}, restore: () => {},
          translate: () => {}, rotate: () => {}, fillRect: () => {},
          beginPath: () => {}, arc: () => {}, fill: () => {}
        }),
        remove: () => {}
      })
    }
  };
  sandbox.globalThis = sandbox;
  sandbox.store = store;
  sandbox.appended = appended;
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox, { filename: "js/effects.js" });
  return sandbox;
}

// 1) 未設定: OSの「視差効果を減らす」に従う
assert.strictEqual(makeSandbox({ reducedMotion: true }).isMotionEnabled(), false, "OS設定が縮小なら OFF になるべき");
assert.strictEqual(makeSandbox({ reducedMotion: false }).isMotionEnabled(), true, "OS設定が通常なら ON になるべき");

// 2) 保存値は OS 設定より優先される
assert.strictEqual(makeSandbox({ reducedMotion: true, store: { LEAP_MOTION_V1: "1" } }).isMotionEnabled(), true, "保存値 ON が OS 設定に負けている");
assert.strictEqual(makeSandbox({ reducedMotion: false, store: { LEAP_MOTION_V1: "0" } }).isMotionEnabled(), false, "保存値 OFF が OS 設定に負けている");

// 3) トグルで保存値が反転する
{
  const box = makeSandbox({ reducedMotion: false });
  box.toggleMotionEffects();
  assert.strictEqual(box.store.LEAP_MOTION_V1, "0", "トグルで OFF が保存されていない");
  box.toggleMotionEffects();
  assert.strictEqual(box.store.LEAP_MOTION_V1, "1", "トグルで ON が保存されていない");
}

// 4) コンボ効果音: 半音ずつ上がり、12コンボで頭打ち
{
  const box = makeSandbox({});
  const base = 880;
  assert.strictEqual(box.comboFeedbackFrequency(0, base), base, "コンボ0は基準音であるべき");
  const second = box.comboFeedbackFrequency(1, base);
  assert.ok(Math.abs(second - base * Math.pow(2, 1 / 12)) < 1e-9, "1コンボで半音上がっていない");
  assert.ok(box.comboFeedbackFrequency(5, base) > box.comboFeedbackFrequency(4, base), "コンボで音程が上がっていない");
  assert.strictEqual(box.comboFeedbackFrequency(12, base), box.comboFeedbackFrequency(40, base), "12コンボより上で音程が上がり続けている");
  assert.ok(box.comboFeedbackFrequency(12, base) > box.comboFeedbackFrequency(0, base), "12コンボが基準音より高くない");
  assert.ok(box.comboFeedbackFrequency(-3, base) === base, "負のコンボで基準音から変わっている");
  assert.strictEqual(box.comboFeedbackFrequency(3, 0), 880 * Math.pow(2, 3 / 12), "基準音が不正なとき既定値になっていない");
}

// 5) 演出 OFF なら紙吹雪を出さない
{
  const box = makeSandbox({ store: { LEAP_MOTION_V1: "0" } });
  assert.strictEqual(box.launchConfetti({ count: 10 }), false, "演出 OFF なのに紙吹雪を出している");
  assert.strictEqual(box.appended.length, 0, "演出 OFF なのに canvas を追加している");
}

// 6) 演出 ON なら紙吹雪を出し、canvas を後片付けする
{
  const box = makeSandbox({});
  assert.strictEqual(box.launchConfetti({ count: 10, duration: 400 }), true, "演出 ON で紙吹雪が出ていない");
  assert.strictEqual(box.appended.length, 1, "canvas が1枚追加されていない");
}

// 7) タブ非表示・canvas 非対応では何もしない
assert.strictEqual(makeSandbox({ hidden: true }).launchConfetti({ count: 10 }), false, "タブ非表示で紙吹雪を出している");
assert.strictEqual(makeSandbox({ noContext: true }).launchConfetti({ count: 10 }), false, "canvas 非対応で false を返していない");

console.log("effects: すべてのテストに合格しました");
