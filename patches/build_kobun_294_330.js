/* 古文単語 No.294〜330 のデータ生成（追記専用）
   入力: 古文単語データ/294_312.txt, 313_330.txt
   出力: kobun/kobun_words_data.js へ新しい語を追記
         kobun/kobun_details_data.js へ新しい詳細を追記

   ・既存 No.1〜293 の内容（手直し済みの解説を含む）は読み込んでそのまま書き戻す。
   ・No.294〜330 は txt から生成し、OCR 崩れが判明している例文だけ OVERRIDES で修正する。
   ・何度実行しても同じ結果になる（既存の 294〜330 は置き換え）。

   実行: node patches/build_kobun_294_330.js
*/

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..");
const SRC_DIR = path.join(ROOT, "古文単語データ");
const WORDS_FILE = path.join(ROOT, "kobun", "kobun_words_data.js");
const DETAILS_FILE = path.join(ROOT, "kobun", "kobun_details_data.js");

const FROM_NUM = 294;
const TO_NUM = 330;
const CIRCLED = "①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳";

function loadConst(file, names) {
  const src = fs.readFileSync(file, "utf8");
  const ctx = { console };
  vm.createContext(ctx);
  const tail = names.map((n) => `;globalThis.${n} = typeof ${n} !== "undefined" ? ${n} : undefined;`).join("");
  vm.runInContext(src + tail, ctx, { filename: file });
  const out = {};
  names.forEach((n) => { out[n] = ctx[n]; });
  return out;
}

function parseSenses(raw) {
  const text = String(raw || "").trim();
  if (!text) return [];
  const parts = text.split(new RegExp("(?=[" + CIRCLED + "])")).map((s) => s.trim()).filter(Boolean);
  return parts.map((part) => {
    const m = part.match(new RegExp("^([" + CIRCLED + "])\\s*([\\s\\S]*)$"));
    const mark = m ? m[1] : "";
    let body = (m ? m[2] : part).trim();
    const important = /【[^】]*】/.test(body);
    body = body.replace(/【/g, "").replace(/】/g, "").trim();
    return { mark, text: body, important };
  }).filter((s) => s.text);
}

function parseHeader(raw, num) {
  let head = String(raw || "").replace(/^見出し\s*：/, "").trim();
  const freqMatch = head.match(/［重要度：([★☆]+)］/);
  const stars = freqMatch ? (freqMatch[1].match(/★/g) || []).length : 1;
  head = head.replace(/［重要度：[^］]*］/g, "").trim();

  let kanji = "";
  const kanjiMatch = head.match(/《(.+?)》/);
  if (kanjiMatch) {
    kanji = kanjiMatch[1].trim();
    head = head.replace(kanjiMatch[0], "").trim();
  }

  let form = "";
  const formMatch = head.match(/（(.+?)）\s*$/);
  if (formMatch) {
    form = formMatch[1].trim();
    head = head.replace(formMatch[0], "").trim();
  }

  return { num, word: head, kanji, form, frequency: Math.min(3, Math.max(1, stars || 1)) };
}

// 「形容詞・シク活用」→ pos=形容詞 / form=シク活用。「名詞」→ 両方名詞
function splitPosForm(form) {
  const f = String(form || "").trim();
  if (!f) return { pos: "", form: "" };
  const parts = f.split("・").map((s) => s.trim()).filter(Boolean);
  if (parts.length >= 2) return { pos: parts[0], form: parts.slice(1).join("・") };
  return { pos: f, form: f };
}

function parseExampleSentence(line) {
  let body = String(line || "").trim();
  let source = "";
  const m = body.match(/（([^（）]+)）\s*$/);
  if (m) {
    source = m[1].trim();
    body = body.slice(0, m.index).trim();
  }
  return { sentence: body, source };
}

function parseEntry(num, block) {
  const lines = String(block || "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  const entry = {
    num, word: "", kanji: "", form: "", pos: "", frequency: 1, core: "",
    senses: [], notes: [], examples: []
  };
  let mode = "";
  let current = null;

  const pushText = (key, text) => {
    if (!text) return;
    entry[key] = entry[key] ? entry[key] + " " + text : text;
  };

  lines.forEach((line) => {
    let m;
    if ((m = line.match(/^見出し\s*：(.*)$/))) {
      Object.assign(entry, parseHeader(m[0], num));
      mode = "";
      return;
    }
    if ((m = line.match(/^訳語\s*：(.*)$/))) {
      entry.senses = parseSenses(m[1]);
      mode = "senses";
      return;
    }
    if ((m = line.match(/^核\s*：(.*)$/))) { pushText("core", m[1].trim()); mode = "core"; return; }
    if ((m = line.match(/^解説\s*：(.*)$/))) { pushText("explanation", m[1].trim()); mode = "explanation"; return; }
    if ((m = line.match(/^入試\s*：(.*)$/))) { pushText("exam", m[1].trim()); mode = "exam"; return; }
    if ((m = line.match(/^関連\s*：(.*)$/))) { pushText("related", m[1].trim()); mode = "related"; return; }
    if ((m = line.match(/^例文\s*：(.*)$/))) { mode = "examples"; current = null; return; }

    if (mode === "examples") {
      const mark = line.match(new RegExp("^([" + CIRCLED + "])（(.+?)）\\s*$"));
      if (mark) {
        const rawTarget = mark[2].trim();
        const senseMark = rawTarget.replace(/^対応訳語\s*[：:]\s*/, "").trim();
        current = {
          mark: mark[1], target: senseMark, sentence: "", plain: "", prompt: "",
          answer: "", ja: "", source: "", note: "",
          quizEligible: (new RegExp("^[" + CIRCLED + "]$")).test(senseMark)
        };
        entry.examples.push(current);
        return;
      }
      if (!current) return;
      if ((m = line.match(/^→\s*(.*)$/))) { current.ja = m[1].trim(); return; }
      if (/^[*※]/.test(line) || /^-\s/.test(line)) {
        const note = line.replace(/^[*※]\s*|^-\s*/, "").trim();
        current.note = current.note ? current.note + " " + note : note;
        return;
      }
      if (!current.sentence) {
        const s = parseExampleSentence(line);
        current.sentence = s.sentence;
        current.source = s.source;
        return;
      }
      current.note = current.note ? current.note + " " + line : line;
      return;
    }

    if (mode === "explanation") pushText("explanation", line);
    else if (mode === "exam") pushText("exam", line);
    else if (mode === "related") pushText("related", line);
    else if (mode === "core") pushText("core", line);
  });

  const pf = splitPosForm(entry.form);
  entry.pos = pf.pos;
  entry.form = pf.form;
  const cleanNote = (t) => (/^（?記載なし）?$/.test(String(t || "").trim()) ? "" : t);
  entry.notes = [
    { label: "解説", text: cleanNote(entry.explanation) || "" },
    { label: "入試", text: cleanNote(entry.exam) || "" },
    { label: "関連", text: cleanNote(entry.related) || "" }
  ].filter((n) => n.text);
  delete entry.explanation;
  delete entry.exam;
  delete entry.related;

  entry.examples = entry.examples.map((ex) => {
    const answerMatch = ex.sentence.match(/【([^】]+)】/);
    const answer = answerMatch ? answerMatch[1] : "";
    const plain = ex.sentence.replace(/【/g, "").replace(/】/g, "");
    let blanked = false;
    const prompt = ex.sentence.replace(/【([^】]+)】/g, (mm, inner) => {
      if (!blanked) { blanked = true; return "[ ____ ]"; }
      return inner;
    });
    return Object.assign({}, ex, { answer, plain, prompt, quizEligible: ex.quizEligible && !!answer });
  }).filter((ex) => ex.sentence);

  return entry;
}

/* OCR 崩れの手当て（元ログ: 各 txt 冒頭の【OCR判読不能・要確認ログ】）
   - 303 ③: 原文に「やう」が残っておらず例文として成立しない → 削除
   - 312 ②: 原文・訳から「はやう」が欠落 → 訳に合わせて補う
*/
const OVERRIDES = {
  // 見出しが「副詞・名詞」の二品詞。form に「名詞」が残ると活用形のように見えるため空にする
  311: (e) => { e.form = ""; },
  303: (e) => {
    e.examples = e.examples.filter((ex) => ex.mark !== "③");
    e.examples.forEach((ex) => {
      if (ex.mark !== "②") return;
      ex.ja = "その山は、見る限り、まったく登る【手段】がない。";
    });
  },
  312: (e) => {
    e.examples.forEach((ex) => {
      if (ex.mark !== "②") return;
      ex.sentence = "【はやう】御髪おろし給うてき。";
      ex.plain = "はやう御髪おろし給うてき。";
      ex.prompt = "[ ____ ]御髪おろし給うてき。";
      ex.answer = "はやう";
      ex.ja = "（女の人は）【すでに】出家なさってしまった。";
      ex.source = "大和物語";
      ex.note = "";
      ex.quizEligible = true;
    });
  }
};

function collect() {
  const byNum = new Map();
  ["294_312.txt", "313_330.txt"].forEach((file) => {
    const raw = fs.readFileSync(path.join(SRC_DIR, file), "utf8").replace(/\r\n?/g, "\n");
    const parts = raw.split(/^\[(\d{3})\]\s*$/m);
    for (let i = 1; i < parts.length; i += 2) {
      const num = parseInt(parts[i], 10);
      if (num < FROM_NUM || num > TO_NUM) continue;
      const entry = parseEntry(num, parts[i + 1] || "");
      if (!entry.word) throw new Error(`No.${num}: 見出しを読めませんでした`);
      if (OVERRIDES[num]) OVERRIDES[num](entry);
      byNum.set(num, entry);
    }
  });
  for (let n = FROM_NUM; n <= TO_NUM; n++) {
    if (!byNum.has(n)) throw new Error(`No.${n} が元データにありません`);
  }
  return byNum;
}

function toWordRecord(e) {
  const word = e.kanji ? `${e.word}【${e.kanji}】` : e.word;
  const meaning = e.senses.map((s) => s.text.replace(/。+$/, "")).join("、");
  return {
    id: 10000 + e.num,
    num: e.num,
    word,
    reading: word,
    meaning,
    part: 105,
    subject: "kobun"
  };
}

// 直前の行の書式（`"id": 1` か `"id":1` か）に合わせる
function wordLine(w, spaced) {
  let s = JSON.stringify(w);
  if (spaced) {
    s = s.replace(/","/g, '", "').replace(/":/g, '": ');
  }
  return "  " + s + ",";
}

function main() {
  const existing = loadConst(WORDS_FILE, ["KOBUN_WORDS_DATA", "KOBUN_PARTS"]);
  const existingDetails = loadConst(DETAILS_FILE, ["KOBUN_WORD_DETAILS"]).KOBUN_WORD_DETAILS;

  // 既存詳細のラウンドトリップ確認（フォーマットが変わると 1〜293 の差分が出るため）
  const currentDetailsText = fs.readFileSync(DETAILS_FILE, "utf8");
  const expectedBody = "const KOBUN_WORD_DETAILS = " + JSON.stringify(existingDetails, null, 1) + ";\n";
  if (!currentDetailsText.endsWith(expectedBody)) {
    throw new Error("kobun_details_data.js の形式が想定と違います（手編集の可能性）。中断します。");
  }

  const parsed = collect();

  // 既存語（294 以降）は差し替え、1〜293 はそのまま
  const words = existing.KOBUN_WORDS_DATA.filter((w) => w.num < FROM_NUM);
  const addedWords = [];
  for (let n = FROM_NUM; n <= TO_NUM; n++) addedWords.push(toWordRecord(parsed.get(n)));
  const allWords = words.concat(addedWords);

  // --- words_data.js を書き戻す（既存行の書式は保つ）---
  const wordsText = fs.readFileSync(WORDS_FILE, "utf8").replace(/\r\n?/g, "\n");
  const lines = wordsText.split("\n");
  const lastKept = words[words.length - 1].num;
  const lastId = 10000 + lastKept;
  let insertAt = -1;
  for (let i = 0; i < lines.length; i++) {
    if (new RegExp(`"id"\\s*:\\s*${lastId},`).test(lines[i])) { insertAt = i + 1; break; }
  }
  if (insertAt < 0) throw new Error("kobun_words_data.js の挿入位置が見つかりません");
  const spaced = lines[insertAt - 1].includes(', "');
  const newLines = addedWords.map((w) => wordLine(w, spaced));
  newLines[newLines.length - 1] = newLines[newLines.length - 1].replace(/,$/, "");
  const prev = lines[insertAt - 1].replace(/,$/, "");
  // 既存の 294 以降の行（再実行時）は削除してから差し替える
  const endIdx = lines.findIndex((l, i) => i >= insertAt && /^\];\s*$/.test(l));
  if (endIdx < 0) throw new Error("KOBUN_WORDS_DATA の閉じ位置が見つかりません");
  const outLines = lines.slice(0, insertAt - 1).concat([prev + ","], newLines, lines.slice(endIdx));
  let wordsOut = outLines.join("\n");
  wordsOut = wordsOut.replace(
    /出典: 古文単語データ\/.*?\n/,
    "出典: 古文単語データ/【全訳】古文単語1~50.xlsx, 【全訳】古文単語51~150.xlsx, 151_188.txt 〜 313_330.txt\n"
  );
  wordsOut = wordsOut.replace(
    /^ {3}id = 10000 \+ 冊内番号 \/.*$/m,
    "   id = 10000 + 冊内番号 / 101=1章(1-50) 102=2章(51-150) 103=3章(151-180) 104=4章(181-280) 105=5章(281-330)"
  );
  fs.writeFileSync(WORDS_FILE, wordsOut, "utf8");

  // --- details_data.js を書き戻す ---
  const details = {};
  Object.keys(existingDetails).forEach((k) => {
    if (existingDetails[k].num < FROM_NUM) details[k] = existingDetails[k];
  });
  for (let n = FROM_NUM; n <= TO_NUM; n++) {
    const e = parsed.get(n);
    const { word, ...rest } = e;
    details[10000 + n] = rest;
  }
  const nums = Object.keys(details).map(Number).sort((a, b) => a - b);
  const exampleCount = nums.reduce((sum, id) => sum + details[id].examples.length, 0);
  const header = `/* 古文単語の詳細データ（自動生成）\n   生成: patches/build_kobun_details.js（No.1〜293）+ patches/build_kobun_294_330.js（No.294〜330）\n   出典: 古文単語データ/*.txt（No.001〜No.${String(TO_NUM).padStart(3, "0")}）\n   収録: ${nums.length}語 / 例文 ${exampleCount}件\n   手編集しない。元データを直してスクリプトを再実行する。\n*/\n`;
  fs.writeFileSync(DETAILS_FILE, header + "const KOBUN_WORD_DETAILS = " + JSON.stringify(details, null, 1) + ";\n", "utf8");

  // --- 検証レポート ---
  const problems = [];
  if (allWords.length !== TO_NUM) problems.push(`語数が ${allWords.length} です（期待 ${TO_NUM}）`);
  const ids = new Set();
  allWords.forEach((w) => {
    if (ids.has(w.id)) problems.push(`id 重複: ${w.id}`);
    ids.add(w.id);
    if (w.id !== 10000 + w.num) problems.push(`id と num の不一致: ${w.num}`);
    if (!w.meaning) problems.push(`meaning 空: No.${w.num}`);
  });
  console.log(`words=${allWords.length} details=${nums.length} examples=${exampleCount}`);
  addedWords.forEach((w) => {
    const d = details[w.id];
    console.log(`  No.${w.num} ${w.word} | ${w.meaning} | ${d.pos}/${d.form} ★${d.frequency} | ex=${d.examples.length} | ${d.examples.map((x) => x.answer).join("/")}`);
  });
  if (problems.length) {
    console.error("PROBLEMS:\n" + problems.join("\n"));
    process.exitCode = 1;
  } else {
    console.log("OK");
  }
}

main();
