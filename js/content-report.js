/* ============================================================
   データの誤り報告（単語詳細・本誌ビュー・結果画面から）
   ------------------------------------------------------------
   送信は既存の意見箱 RPC（submit_feedback）をそのまま使う。
     category = bug
     page     = word:<単語ID>   … どの単語か（admin.html の意見一覧に出る）
     subject  = content:<種別>  … 語義 / 例文 / 読み・表記 / その他
   DB の変更は不要（feedback の既存カテゴリと列だけで足りる）。

   本文の組み立てだけを純粋関数として持つ（DOM 非依存・node からテスト可能）。
   ============================================================ */
(function (root) {
  "use strict";

  const TYPES = [
    { id: "meaning", label: "語義が違う" },
    { id: "example", label: "例文が違う" },
    { id: "reading", label: "読み・表記が違う" },
    { id: "other", label: "その他" }
  ];
  const COMMENT_MAX = 500;
  const CATEGORY = "bug";
  const BODY_MAX = 2000;

  function typeOf(id) {
    const found = TYPES.filter((t) => t.id === id)[0];
    return found || TYPES[TYPES.length - 1];
  }

  // 改行・連続空白を1つに畳み、上限で切る（RPC の本文上限より小さく保つ）
  function cleanComment(text) {
    return String(text == null ? "" : text).replace(/\s+/g, " ").trim().slice(0, COMMENT_MAX);
  }

  // ctx = { wordId, label, type, comment } -> { category, page, subject, body, ... }
  function build(ctx) {
    const c = ctx || {};
    const wordId = Number(c.wordId);
    if (!isFinite(wordId) || wordId <= 0) return null;
    const type = typeOf(c.type);
    const label = String(c.label || ("単語 #" + wordId)).replace(/\s+/g, " ").trim().slice(0, 200);
    const comment = cleanComment(c.comment);
    const body = [
      "【データの誤り】" + label,
      "種別: " + type.label,
      "内容: " + (comment || "（コメントなし）")
    ].join("\n");
    return {
      category: CATEGORY,
      page: "word:" + wordId,
      subject: "content:" + type.id,
      body: body.slice(0, BODY_MAX),
      typeId: type.id,
      typeLabel: type.label,
      comment: comment
    };
  }

  root.LeapContentReport = {
    TYPES: TYPES,
    COMMENT_MAX: COMMENT_MAX,
    CATEGORY: CATEGORY,
    BODY_MAX: BODY_MAX,
    typeOf: typeOf,
    build: build
  };
})(typeof window !== "undefined" ? window : globalThis);
