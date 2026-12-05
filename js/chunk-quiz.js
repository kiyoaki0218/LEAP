/* ============================================================
   チャンク特化クイズ（コロケーション穴埋め）の生成ロジック
   ------------------------------------------------------------
   元データ: 各単語の notes[] にある「頻出：…」コラム
     例) 頻出：agree with ～ / that SV「(人、人の意見)に賛成する」
   ここでは「英語パターン＋日本語訳」を取り出し、空欄にする語を決めて
   1問分のチャンク（pre / answer / post / ja / type）にする。

   ・DOM 非依存（ブラウザと Node のテスト・生成スクリプトから使う）
   ・データ本体は chunks_data.js（LEAP_CHUNK_DATA）
   ============================================================ */
(function (root) {
  "use strict";

  // 空欄候補にする前置詞・不変化詞（紛らわしい4択を作りやすいもの）
  const PREPS = [
    "with", "to", "from", "of", "on", "in", "for", "at", "as", "about",
    "into", "against", "by", "over", "up", "out", "off", "down", "away",
    "through", "without", "upon", "within", "among", "between", "across",
    "along", "behind", "beyond", "despite", "except", "inside", "outside",
    "toward", "towards"
  ];

  // 空欄にしない語（冠詞・所有格など）
  const STOP = [
    "a", "an", "the", "one's", "one", "ones", "its", "his", "her", "their",
    "our", "your", "my", "some", "any", "this", "these", "those", "it", "them",
    "s", "sb", "sth", "sv", "svo", "svc", "o", "c"
  ];

  const MAX_PER_WORD = 4;
  const BODY_MAX = 4;

  function isStop(token) {
    const t = String(token || "").toLowerCase().replace(/[^a-z']/g, "");
    return !t || STOP.indexOf(t) >= 0;
  }

  function tokensOf(pattern) {
    return String(pattern || "").replace(/～/g, "~").split(/\s+/).filter(Boolean);
  }

  // 「」（）［］〈〉の外側だけで「、」「 / 」を区切る
  function splitTopLevel(text) {
    const parts = [];
    const OPEN = "「『（(［[〈《";
    const CLOSE = "」』）)］]〉》";
    let buf = "";
    let depth = 0;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (OPEN.indexOf(ch) >= 0) depth++;
      else if (CLOSE.indexOf(ch) >= 0) depth = Math.max(0, depth - 1);
      if (depth === 0 && ch === "、") { parts.push(buf); buf = ""; continue; }
      if (depth === 0 && ch === " " && text[i + 1] === "/" && text[i + 2] === " ") {
        parts.push(buf); buf = ""; i += 2; continue;
      }
      buf += ch;
    }
    parts.push(buf);
    return parts.map((s) => s.trim()).filter(Boolean);
  }

  // 各トークンが括弧の内側かどうか（内側の前置詞より外側を優先する）
  function depthsOf(pattern) {
    const out = [];
    let depth = 0;
    let cur = "";
    const OPEN = "(（[［";
    const CLOSE = ")）]］";
    for (let i = 0; i < pattern.length; i++) {
      const ch = pattern[i];
      if (ch === " ") {
        if (cur) { out.push(depth); cur = ""; }
        continue;
      }
      if (OPEN.indexOf(ch) >= 0) { if (cur) { out.push(depth); cur = ""; } depth++; continue; }
      if (CLOSE.indexOf(ch) >= 0) { if (cur) { out.push(depth); cur = ""; } depth = Math.max(0, depth - 1); continue; }
      cur += ch;
    }
    if (cur) out.push(depth);
    return out;
  }

  // 1つの「頻出：…」コラムから、空欄クイズにできるパターンだけを取り出す
  function parseNote(text, word) {
    const out = [];
    let body = String(text == null ? "" : text).trim();
    const at = body.indexOf("頻出");
    if (at < 0) return out;
    body = body.slice(at).replace(/^頻出[:：]?\s*/, "");
    const head = String(word || "").toLowerCase();
    const stem = head.length > 4 ? head.slice(0, 4) : head;

    // 「agree with ～ / that SV「訳」」のように、訳が次の区画に付くパターンを救う。
    // 例: 「agree with ～」＋「that SV「(人、人の意見)に賛成する」」
    const pairs = [];
    let pending = "";
    splitTopLevel(body).forEach((seg) => {
      const m = seg.match(/^(.*?)[「『](.*?)[」』]/);
      if (!m) {
        const looksPattern = /[A-Za-z]/.test(seg) && !/[^\x20-\x7E～]/.test(seg) && !/[：:]/.test(seg);
        pending = looksPattern ? seg : "";
        return;
      }
      const headText = String(m[1] || "").trim();
      const continuation = /^(that|if|whether|to|do|doing|done|be|one's|sb|sth)\b/i.test(headText);
      if (pending && continuation && !/[：:]/.test(headText)) {
        pairs.push({ pattern: pending, ja: m[2] });
      }
      pending = "";
      pairs.push({ pattern: headText, ja: m[2] });
    });

    pairs.forEach((pair) => {
      const pattern = String(pair.pattern || "")
        .replace(/^[①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮\s]+/, "")
        .replace(/[、,。]\s*$/, "")
        .trim();
      if (!/[A-Za-z]/.test(pattern)) return;
      // 英文として読める文字だけ（全角チルダは許可）
      if (/[^\x20-\x7E～]/.test(pattern)) return;
      if (head && stem && pattern.toLowerCase().indexOf(stem) < 0) return;

      const tokens = tokensOf(pattern);
      if (tokens.length < 2) return;
      const depths = depthsOf(pattern);

      // 1) 前置詞・不変化詞を空欄にする（括弧の外側を優先）
      let blank = -1;
      let type = "prep";
      const prepAt = (i) => depths[i] === 0
        && /^[A-Za-z][A-Za-z']*$/.test(tokens[i])
        && PREPS.indexOf(tokens[i].toLowerCase()) >= 0;
      for (let i = 1; i < tokens.length; i++) {
        if (prepAt(i)) { blank = i; break; }
      }

      // 2) 前置詞がなければ、動詞・名詞の組み合わせを空欄にする
      if (blank < 0) {
        const headFirst = String(tokens[0]).toLowerCase().indexOf(stem) === 0;
        const isMeta = (t) => /^[A-Z]{1,3}$/.test(t);
        const usable = (i) => depths[i] === 0 && /^[A-Za-z][A-Za-z'’]*$/.test(tokens[i])
          && !isStop(tokens[i]) && !isMeta(tokens[i]);
        if (headFirst) {
          for (let i = tokens.length - 1; i >= 1; i--) {
            if (usable(i)) { blank = i; type = "noun"; break; }
          }
        } else if (usable(0) && !prepAt(0)) {
          blank = 0;
          type = "verb";
        }
      }
      if (blank < 0) return;

      const answer = tokens[blank];
      const pre = tokens.slice(0, blank).join(" ").replace(/~/g, "～");
      const post = tokens.slice(blank + 1).join(" ").replace(/~/g, "～");
      const ja = String(pair.ja || "").split("(*")[0].trim();
      if (!answer || !ja) return;
      out.push({
        en: tokens.join(" ").replace(/~/g, "～"),
        pre: pre,
        answer: answer,
        post: post,
        ja: ja,
        type: type
      });
    });
    return out;
  }

  // 詳細データ（LEAP_WORD_DETAILS）から chunks_data.js の配列を作る
  function buildAll(details) {
    const list = [];
    const seen = {};
    Object.keys(details || {}).forEach((key) => {
      const d = details[key];
      if (!d) return;
      const wordId = Number(d.id || key);
      if (!isFinite(wordId) || wordId <= 0) return;
      const word = String(d.word || "");
      if (!word) return;
      const notes = (Array.isArray(d.notes) ? d.notes : []).filter((t) => String(t).indexOf("頻出") >= 0);
      let count = 0;
      notes.forEach((note) => {
        parseNote(note, word).forEach((c) => {
          if (count >= MAX_PER_WORD) return;
          const k = wordId + "|" + c.en.toLowerCase();
          if (seen[k]) return;
          seen[k] = true;
          count++;
          list.push({
            wordId: wordId,
            word: word,
            part: Number(d.part) || 0,
            ...c
          });
        });
      });
    });
    list.sort((a, b) => (a.wordId - b.wordId) || String(a.en).localeCompare(String(b.en)));
    return list.map((c, i) => Object.assign({ id: i + 1 }, c));
  }

  function indexByWord(list) {
    const map = {};
    (Array.isArray(list) ? list : []).forEach((c) => {
      if (!c) return;
      const k = Number(c.wordId);
      if (!isFinite(k)) return;
      if (!map[k]) map[k] = [];
      map[k].push(c);
    });
    return map;
  }

  // 語ごとの出題チャンクは固定（「つづきから」でも同じ問題に戻れるように）
  function pick(chunks) {
    if (!Array.isArray(chunks) || !chunks.length) return null;
    const prep = chunks.filter((c) => c.type === "prep")[0];
    return prep || chunks[0];
  }

  // 正解＋ダミー3つ（同じ種類のチャンク → 全体 → 前置詞プールの順で補充）
  function buildOptions(chunk, pool, need) {
    if (!chunk || !chunk.answer) return [];
    const count = Math.max(1, Math.min(3, Number(need) || 3));
    const answer = String(chunk.answer);
    const seen = [answer.toLowerCase()];
    const same = [];
    const other = [];
    (Array.isArray(pool) ? pool : []).forEach((c) => {
      if (!c || !c.answer || c.id === chunk.id) return;
      const v = String(c.answer);
      if (seen.indexOf(v.toLowerCase()) >= 0) return;
      seen.push(v.toLowerCase());
      (c.type === chunk.type ? same : other).push(v);
    });
    const chosen = [];
    const take = (arr) => {
      for (let i = 0; i < arr.length && chosen.length < count; i++) {
        if (chosen.indexOf(arr[i]) < 0) chosen.push(arr[i]);
      }
    };
    take(same);
    take(other);
    if (chosen.length < count) {
      take(PREPS.filter((p) => p !== answer.toLowerCase()).map((p) => p));
    }
    return [{ text: answer, isCorrect: true }].concat(
      chosen.slice(0, count).map((text) => ({ text: text, isCorrect: false }))
    );
  }

  root.LeapChunkQuiz = {
    PREPS: PREPS,
    MAX_PER_WORD: MAX_PER_WORD,
    BODY_MAX: BODY_MAX,
    parseNote: parseNote,
    buildAll: buildAll,
    indexByWord: indexByWord,
    pick: pick,
    buildOptions: buildOptions
  };
})(typeof window !== "undefined" ? window : globalThis);
