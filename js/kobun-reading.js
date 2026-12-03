/* ============================================================
   古文の読み上げ用テキスト（歴史的仮名遣い → 現代仮名遣い）
   ------------------------------------------------------------
   TTS は書かれた文字をそのまま読むため、「あはれなり」を
   「あはれなり（aharenari）」と読んでしまう。読み上げるときだけ
   現代仮名遣いへ変換して「あわれなり」と読ませる。

   DOM に触らない純粋ロジック（ブラウザ / Node のテスト共通）。
   変換は読み上げ専用で、画面の表示・保存データは変えない。
   ============================================================ */
(function (root) {
  // 読み上げから外す注記（【漢字】・（補足）・〜 など）
  function stripAnnotations(text) {
    return String(text == null ? "" : text)
      .replace(/【[^】]*】/g, "")
      .replace(/[（(][^）)]*[）)]/g, "")
      .replace(/[〜~]/g, "、")
      .replace(/\s+/g, " ")
      .trim();
  }

  // 語中・語尾のハ行 → ワ行（あはれ→あわれ / いふ→いう / なほ→なお）
  const HA_ROW = { "は": "わ", "ひ": "い", "ふ": "う", "へ": "え", "ほ": "お" };
  // ア段＋う → オ段＋う（まうす→もうす / やう→よう / あふ→おう）
  const A_ROW_TO_O = {
    "あ": "お", "か": "こ", "が": "ご", "さ": "そ", "ざ": "ぞ",
    "た": "と", "だ": "ど", "な": "の", "ば": "ぼ", "ぱ": "ぽ",
    "ま": "も", "や": "よ", "ら": "ろ", "わ": "お"
  };

  function isKana(ch) {
    return ch >= "ぁ" && ch <= "ゟ";
  }

  // 連続するかな部分だけを変換する（漢字はそのまま読ませる）
  function convertKanaRun(run) {
    let s = run;
    // 1) 字種の置き換え（ゐ→い / を→お / ぢ→じ / づ→ず）
    s = s.replace(/ゐ/g, "い").replace(/ゑ/g, "え").replace(/を/g, "お")
      .replace(/ぢ/g, "じ").replace(/づ/g, "ず");

    // 2) 促音化（思ひて→思って / いひたる→いったる）
    s = s.replace(/ひ(?=(た|て|と)(る|れ|り|し)?$)/g, "っ");

    // 3) 長音（もとから「う」のもの）。もとの「う」だけを伸ばす（まうす→もうす / やう→よう）
    //    き・ぎ などの後は拗長音（きやう→きょう / ぎやう→ぎょう）
    s = s.replace(/([きぎしじちにひびぴみり])やう/g, "$1ょう");
    //    単独の「やう」は「よう」（やうやう→ようよう）
    s = s.replace(/やう/g, "よう")
      .replace(/けう/g, "きょう")
      .replace(/せう/g, "しょう")
      .replace(/てう/g, "ちょう")
      .replace(/えう/g, "よう")
      .replace(/([あかがさざただなばぱまやらわ])う/g, (m, c) => A_ROW_TO_O[c] + "う");

    // 4) 長音（「ふ」のもの）。「ふ→う」より先に処理する（けふ→きょう）
    s = s.replace(/([きぎしじちにひびぴみり])やふ/g, "$1ょう")
      .replace(/やふ/g, "よう")
      .replace(/けふ/g, "きょう")
      .replace(/せふ/g, "しょう")
      .replace(/てふ/g, "ちょう")
      .replace(/えふ/g, "よう");

    // 5) 語中のハ行 → ワ行。語頭はそのまま（はべり / ふるさと / ひま）。
    //    ここで残った「〜ふ」は語尾の「ふ」として単純に「う」（ならふ→ならう）
    let out = "";
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (i > 0 && HA_ROW[ch] && isKana(s[i - 1])) out += HA_ROW[ch];
      else out += ch;
    }
    return out;
  }

  // 読み上げ用のテキスト（かな部分だけ現代仮名遣いへ）
  function toModernKana(text) {
    const src = stripAnnotations(text);
    if (!src) return "";
    return src
      .split(/([ぁ-ゟ]+)/)
      .map((part) => (part && isKana(part[0]) ? convertKanaRun(part) : part))
      .join("");
  }

  // 自動変換で読みが崩れる語（データの見出し語 → 読み上げ用の表記）
  const OVERRIDES = {
    // 「ふ」の後の長音化は語によって変わる
    "なでふ・なんでふ": "などお・なんじょう",
    "いかがせむ・いかがはせむ": "いかがせん・いかがわせん",
    "いうなり": "ゆうなり",
    // ア段＋うでも伸ばさない語
    "つかうまつる": "つかうまつる",
    // 語中の「ほ」を「お」にしない語（まほし など）
    "あらまほし": "あらまほし"
  };

  // 1語分の読み上げテキスト。データに現代仮名の reading があれば優先する
  function wordSpeechText(word) {
    if (!word) return "";
    const w = (typeof word === "string") ? { word: word } : word;
    const reading = stripAnnotations(w.reading || "");
    const head = stripAnnotations(w.word || "");
    if (head && OVERRIDES[head]) return OVERRIDES[head];
    if (reading && reading !== head && reading !== w.word) return toModernKana(reading);
    return toModernKana(head);
  }

  root.LeapKobunReading = {
    stripAnnotations: stripAnnotations,
    toModernKana: toModernKana,
    wordSpeechText: wordSpeechText,
    OVERRIDES: OVERRIDES
  };
})(typeof window !== "undefined" ? window : globalThis);
