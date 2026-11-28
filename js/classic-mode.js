/* provides: クラシックUI（初期版のシンプル画面）の表示モード切替と、クラシック版各画面の描画・操作
   requires: core.js（CLASSIC_TITLES / getClassicDefaultTitle / LEAP_PARTS / getLevelState / navigate / showToast）、
             quiz-engine.js（buildQuizQuestions / correctAnswerCoinBonus / grantCorrectAnswerReward /
                            recordWrongAnswer / recordQuizCompletion / bumpDailyLog）、
             words_data.js の LEAP_WORDS_DATA、index.html の userData / saveUserData / updateUserUI。
             いずれも呼び出し時の参照のみで、読み込み順には依存しない。
   note: 出題セットの生成・コイン/EXPの付与・誤答記録・完走記録・称号マスタは共有実装（quiz-engine.js / core.js）を使い、
         このファイルは「初期版の見た目」に専念する。単語データ・コイン・EXP・レベル・苦手単語・学習記録は現在のUIと共有。 */

// ===== 表示モード（modern / classic） =====
const UI_MODE_KEY = "LEAP_UI_MODE_V1";
let classicUiMode = "modern";

let classicRangeMode = "part";
let classicSelectedRange = { start: 1, end: 400, label: "Part 1" };
let classicQuestionLimit = 10;
let classicState = {
  questions: [],
  currentIndex: 0,
  score: 0,
  combo: 0,
  maxCombo: 0,
  correctCount: 0,
  earnedCoins: 0,
  earnedExp: 0,
  mistakes: [],
  isAnswered: false,
  startLevel: 1
};

// ===== 表示モードの読み書き =====
function loadClassicUiMode() {
  try {
    classicUiMode = localStorage.getItem(UI_MODE_KEY) === "classic" ? "classic" : "modern";
  } catch (e) {
    classicUiMode = "modern";
  }
  return classicUiMode;
}

function isClassicUi() {
  return classicUiMode === "classic";
}

function setClassicUiMode(mode, opts) {
  classicUiMode = mode === "classic" ? "classic" : "modern";
  try { localStorage.setItem(UI_MODE_KEY, classicUiMode); } catch (e) {}
  document.body.classList.toggle("classic-ui", isClassicUi());
  renderUiModeSetting();
  updateUserUI();
  const options = opts || {};
  if (options.silent) return;
  navigate(isClassicUi() ? "screen-classic-home" : "screen-home");
  showToast(isClassicUi() ? "🕰️ クラシックUIに切り替えました" : "✨ 現在のUIに戻しました");
}

function toggleClassicUiMode() {
  setClassicUiMode(isClassicUi() ? "modern" : "classic");
}

function renderUiModeSetting() {
  const on = isClassicUi();
  const badge = document.getElementById("ui-mode-state");
  if (badge) {
    badge.textContent = on ? "ON" : "OFF";
    badge.className = on
      ? "text-[10px] font-extrabold bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-full shrink-0"
      : "text-[10px] font-extrabold bg-slate-100 text-slate-500 px-2 py-0.5 rounded-full shrink-0";
  }
  const row = document.getElementById("ui-mode-toggle");
  if (row) {
    row.classList.toggle("border-emerald-300", on);
    row.classList.toggle("bg-emerald-50", on);
  }
}

// 起動時に呼ぶ（loadUserData の直後）
function initClassicMode() {
  loadClassicUiMode();
  const c = classicUser();
  // 旧版（初期版の LEAP_QUIZ_USER_DATA）から残っている称号・ハイスコアを引き継ぐ
  if (Array.isArray(userData.purchasedTitles)) {
    userData.purchasedTitles.forEach(id => {
      if (CLASSIC_TITLES.some(t => t.id === id) && !c.ownedTitles.includes(id)) c.ownedTitles.push(id);
    });
  }
  if (typeof userData.equippedTitle === "string" && CLASSIC_TITLES.some(t => t.name === userData.equippedTitle)) {
    c.equippedTitle = userData.equippedTitle;
  }
  if (typeof userData.highScore === "number" && isFinite(userData.highScore) && userData.highScore > c.highScore) {
    c.highScore = userData.highScore;
  }
  document.body.classList.toggle("classic-ui", isClassicUi());
  renderUiModeSetting();
}

// ===== クラシック側の保存データ（称号・ハイスコアのみ。コイン/EXPは共有） =====
function classicUser() {
  const defaultTitle = getClassicDefaultTitle().name;
  if (!userData.classic || typeof userData.classic !== "object") {
    userData.classic = { highScore: 0, ownedTitles: [CLASSIC_DEFAULT_TITLE_ID], equippedTitle: defaultTitle };
  }
  const c = userData.classic;
  if (!Array.isArray(c.ownedTitles)) c.ownedTitles = [];
  if (!c.ownedTitles.includes(CLASSIC_DEFAULT_TITLE_ID)) c.ownedTitles.unshift(CLASSIC_DEFAULT_TITLE_ID);
  if (typeof c.highScore !== "number" || !isFinite(c.highScore) || c.highScore < 0) c.highScore = 0;
  if (!c.equippedTitle || !CLASSIC_TITLES.some(t => t.name === c.equippedTitle)) c.equippedTitle = defaultTitle;
  return c;
}

function getClassicEquippedTitle() {
  return classicUser().equippedTitle;
}

// クラシックUIはゾーン（古文）に依存せず、常に LEAP 英単語データを使う
function classicWords() {
  if (typeof LEAP_WORDS_DATA !== "undefined" && Array.isArray(LEAP_WORDS_DATA) && LEAP_WORDS_DATA.length) {
    return LEAP_WORDS_DATA;
  }
  return typeof ALL_WORDS !== "undefined" && Array.isArray(ALL_WORDS) ? ALL_WORDS : [];
}

function classicPartInfo() {
  const map = new Map();
  classicWords().forEach(w => {
    const part = Number(w.part) || 1;
    const cur = map.get(part) || { part, count: 0, start: Infinity, end: 0 };
    cur.count += 1;
    if (w.id < cur.start) cur.start = w.id;
    if (w.id > cur.end) cur.end = w.id;
    map.set(part, cur);
  });
  // Part 名・説明は core.js の LEAP_PARTS を正とする（同じ定義を二重に持たない）
  return [...map.values()]
    .sort((a, b) => a.part - b.part)
    .map(p => {
      const def = LEAP_PARTS.find(d => d.id === p.part);
      return { ...p, name: def ? def.name : `Part ${p.part}`, desc: def ? def.desc : "単語" };
    });
}

function classicIdRange() {
  let start = Infinity, end = 0;
  classicWords().forEach(w => {
    if (typeof w.id !== "number") return;
    if (w.id < start) start = w.id;
    if (w.id > end) end = w.id;
  });
  if (end === 0) return { start: 1, end: 0 };
  return { start: Number.isFinite(start) ? start : 1, end };
}

// ===== クラシック版ホーム =====
function renderClassicHome() {
  const c = classicUser();
  const words = classicWords();
  const range = classicIdRange();

  const hs = document.getElementById("classic-home-highscore");
  if (hs) hs.innerHTML = `${c.highScore} <span class="text-xs font-normal text-slate-500">pts</span>`;
  const t = document.getElementById("classic-home-title");
  if (t) t.textContent = c.equippedTitle;

  const status = document.getElementById("classic-data-status");
  if (status) {
    status.textContent = range.end
      ? `LEAP実データ（ID: ${range.start}〜${range.end} / 全 ${words.length} 語）読込済`
      : "単語データを読み込み中…";
  }

  const note = document.getElementById("classic-shared-note");
  if (note) {
    const lv = getLevelState(userData.exp).level;
    note.textContent = `Lv.${lv} ・ EXP ${userData.exp || 0} ・ 🪙 ${userData.coins || 0} Coin — コイン・EXP・レベルは現在のUIと共通です`;
  }
}

// ===== クラシック版の範囲選択 =====
function renderClassicSelect() {
  const list = document.getElementById("classic-part-list");
  if (!list) return;
  list.innerHTML = "";
  classicPartInfo().forEach(p => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "w-full text-left p-4 bg-white hover:border-emerald-500 border-2 border-slate-200 rounded-xl transition shadow-sm flex justify-between items-center gap-2 group cursor-pointer";
    const info = document.createElement("div");
    info.className = "min-w-0";
    info.innerHTML = `
      <div class="font-bold text-slate-900 group-hover:text-emerald-600 transition flex items-center gap-2">
        <span>${p.name}</span>
        <span class="text-[10px] bg-emerald-100 text-emerald-800 font-bold px-2 py-0.5 rounded-full">プレイ可能</span>
      </div>
      <div class="text-xs text-slate-500 mt-0.5">${p.desc} (ID: ${p.start} 〜 ${p.end})</div>`;
    const count = document.createElement("span");
    count.className = "text-xs font-bold px-3 py-1 bg-emerald-50 text-emerald-700 rounded-md border border-emerald-200 shrink-0 whitespace-nowrap";
    count.textContent = `${p.count}語`;
    btn.appendChild(info);
    btn.appendChild(count);
    btn.onclick = () => classicSelectPart(p);
    list.appendChild(btn);
  });

  const range = classicIdRange();
  const startInput = document.getElementById("classic-custom-start");
  const endInput = document.getElementById("classic-custom-end");
  [startInput, endInput].forEach(input => {
    if (!input) return;
    input.min = range.start;
    input.max = range.end;
  });
  if (startInput && !startInput.value) startInput.value = range.start;
  if (endInput && !endInput.value) endInput.value = Math.min(range.start + 99, range.end);
  const hint = document.getElementById("classic-custom-hint");
  if (hint) {
    hint.textContent = `※ 現在のデータは ID: ${range.start}〜${range.end}（全 ${classicWords().length} 語）です。例: 1〜200、50〜325 など自由に入力できます。`;
  }
  syncClassicRangeModeUi();
  syncClassicCountUi();
}

function classicSwitchRangeMode(mode) {
  classicRangeMode = mode === "custom" ? "custom" : "part";
  syncClassicRangeModeUi();
}

function syncClassicRangeModeUi() {
  const partBtn = document.getElementById("classic-tab-part");
  const customBtn = document.getElementById("classic-tab-custom");
  const partPanel = document.getElementById("classic-panel-part");
  const customPanel = document.getElementById("classic-panel-custom");
  if (!partBtn || !customBtn || !partPanel || !customPanel) return;
  const on = "flex-1 py-2 text-sm font-semibold rounded-lg bg-white shadow-sm text-slate-900 transition-all cursor-pointer";
  const off = "flex-1 py-2 text-sm font-semibold rounded-lg text-slate-600 hover:text-slate-900 transition-all cursor-pointer";
  const isPart = classicRangeMode === "part";
  partBtn.className = isPart ? on : off;
  customBtn.className = isPart ? off : on;
  partPanel.classList.toggle("hidden", !isPart);
  customPanel.classList.toggle("hidden", isPart);
}

function classicSetQuestionCount(count) {
  classicQuestionLimit = Number(count) || 0;
  syncClassicCountUi();
}

function syncClassicCountUi() {
  document.querySelectorAll(".classic-q-count-btn").forEach(btn => {
    const active = Number(btn.dataset.count) === classicQuestionLimit;
    btn.className = active
      ? "classic-q-count-btn py-2 text-sm font-semibold border rounded-lg bg-slate-900 text-white border-slate-900 cursor-pointer"
      : "classic-q-count-btn py-2 text-sm font-semibold border rounded-lg bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100 cursor-pointer";
  });
}

function classicSelectPart(part) {
  classicSelectedRange = { start: part.start, end: part.end, label: part.name };
  classicStartQuiz();
}

function classicStartCustomQuiz() {
  const range = classicIdRange();
  const startInput = document.getElementById("classic-custom-start");
  const endInput = document.getElementById("classic-custom-end");
  const start = parseInt(startInput && startInput.value, 10) || range.start;
  const end = parseInt(endInput && endInput.value, 10) || Math.min(range.start + 99, range.end);
  if (start > end) {
    showToast("開始IDは終了ID以下にしてください");
    return;
  }
  classicSelectedRange = { start, end, label: `ID: ${start}〜${end}` };
  classicStartQuiz();
}

// ===== クラシック版クイズ =====
function classicStartQuiz() {
  const words = classicWords();
  if (!words.length) {
    showToast("単語データが読み込まれていません");
    return;
  }
  const pool = words.filter(w => w.id >= classicSelectedRange.start && w.id <= classicSelectedRange.end);
  if (!pool.length) {
    showToast(`指定範囲（ID: ${classicSelectedRange.start}〜${classicSelectedRange.end}）に単語がありません`);
    return;
  }
  // 出題セット・選択肢の生成は共有エンジン（quiz-engine.js）に任せる
  const questions = buildQuizQuestions(pool, classicQuestionLimit)
    .filter(q => q.options.length >= 4);
  if (!questions.length) {
    showToast("選択肢を作れるだけの単語データがありません");
    return;
  }

  classicState = {
    questions,
    currentIndex: 0,
    score: 0,
    combo: 0,
    maxCombo: 0,
    correctCount: 0,
    earnedCoins: 0,
    earnedExp: 0,
    mistakes: [],
    isAnswered: false,
    startLevel: getLevelState(userData.exp).level
  };

  const rangeEl = document.getElementById("classic-quiz-range");
  if (rangeEl) rangeEl.textContent = classicSelectedRange.label;
  navigate("screen-classic-quiz");
  renderClassicQuestion();
}

function renderClassicQuestion() {
  const q = classicState.questions[classicState.currentIndex];
  if (!q) return;
  classicState.isAnswered = false;

  const total = classicState.questions.length;
  const current = classicState.currentIndex + 1;
  const progressText = document.getElementById("classic-quiz-progress-text");
  if (progressText) progressText.textContent = `Q ${current} / ${total}`;
  const bar = document.getElementById("classic-quiz-progress-bar");
  if (bar) bar.style.width = `${((current - 1) / total) * 100}%`;

  const comboBadge = document.getElementById("classic-quiz-combo");
  if (comboBadge) {
    if (classicState.combo >= 2) {
      comboBadge.textContent = `🔥 ${classicState.combo} COMBO`;
      comboBadge.classList.remove("hidden");
    } else {
      comboBadge.classList.add("hidden");
    }
  }

  const idEl = document.getElementById("classic-quiz-word-id");
  if (idEl) idEl.textContent = `ID: #${q.word.id}`;
  const wordEl = document.getElementById("classic-quiz-word");
  if (wordEl) wordEl.textContent = q.word.word;

  const container = document.getElementById("classic-quiz-options");
  if (!container) return;
  container.innerHTML = "";
  q.options.forEach((opt, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "w-full text-left p-4 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-800 transition active:scale-[0.99] flex items-center gap-3 cursor-pointer";
    const num = document.createElement("span");
    num.className = "w-6 h-6 rounded-md bg-slate-100 text-slate-500 text-xs font-bold flex items-center justify-center shrink-0 border border-slate-200";
    num.textContent = String(idx + 1);
    const label = document.createElement("span");
    label.className = "text-sm leading-snug";
    label.textContent = opt.text;
    btn.appendChild(num);
    btn.appendChild(label);
    btn.onclick = () => classicHandleAnswer(opt, btn);
    container.appendChild(btn);
  });
}

function classicHandleAnswer(selectedOption, clickedBtn) {
  if (classicState.isAnswered) return;
  classicState.isAnswered = true;

  const q = classicState.questions[classicState.currentIndex];
  const buttons = document.getElementById("classic-quiz-options").querySelectorAll("button");

  if (selectedOption.isCorrect) {
    classicState.correctCount += 1;
    classicState.combo += 1;
    if (classicState.combo > classicState.maxCombo) classicState.maxCombo = classicState.combo;

    // コイン・EXP・学習履歴の付与は共有エンジンと同じ関数（現在のUIと共通の貯金）
    const coinBonus = correctAnswerCoinBonus(classicState.combo);
    grantCorrectAnswerReward(q.word, coinBonus);
    classicState.earnedCoins += coinBonus;
    classicState.earnedExp += EXP_PER_CORRECT;
    classicState.score += 100 / classicState.questions.length;

    clickedBtn.classList.remove("bg-white", "hover:bg-slate-50", "border-slate-200");
    clickedBtn.classList.add("bg-emerald-50", "border-emerald-500", "text-emerald-900");
  } else {
    classicState.combo = 0;
    classicState.mistakes.push(q.word);
    // 誤答の記録（学習履歴・忘却曲線・克服記録の取り消し）も共有関数
    recordWrongAnswer(q.word, "classic");

    clickedBtn.classList.remove("bg-white", "hover:bg-slate-50", "border-slate-200");
    clickedBtn.classList.add("bg-rose-50", "border-rose-400", "text-rose-900");
    buttons.forEach((btn, idx) => {
      if (q.options[idx] && q.options[idx].isCorrect) {
        btn.classList.add("bg-emerald-50", "border-emerald-500", "text-emerald-900");
      }
    });
  }

  // 学習カレンダー用の日別解答数も共有関数で記録
  if (typeof bumpDailyLog === "function") bumpDailyLog();
  saveUserData();

  setTimeout(() => {
    classicState.currentIndex += 1;
    if (classicState.currentIndex < classicState.questions.length) renderClassicQuestion();
    else classicFinishQuiz();
  }, 700);
}

function classicAbortQuiz() {
  if (!confirm("クイズを中断してトップ画面に戻りますか？")) return;
  classicState.questions = [];
  navigate("screen-classic-home");
}

function classicFinishQuiz() {
  const totalQ = classicState.questions.length || 1;
  const finalScore = Math.round(classicState.score);
  const accuracy = Math.round((classicState.correctCount / totalQ) * 100);
  const c = classicUser();
  if (finalScore > c.highScore) c.highScore = finalScore;

  // 完走記録（スコア履歴・連続学習・実績・クラウド送信）は共有エンジンと同じ関数
  recordQuizCompletion({
    score: finalScore,
    correct: classicState.correctCount,
    total: totalQ,
    accuracy,
    combo: classicState.maxCombo,
    coins: classicState.earnedCoins,
    range: `${classicSelectedRange.label} ・ 🕰️クラシック`,
    isDaily: false
  });

  const titleEl = document.getElementById("classic-result-title");
  if (titleEl) titleEl.textContent = c.equippedTitle;
  const scoreEl = document.getElementById("classic-result-score");
  if (scoreEl) scoreEl.innerHTML = `${finalScore}<span class="text-xs font-normal text-slate-500">点</span>`;
  const accEl = document.getElementById("classic-result-accuracy");
  if (accEl) accEl.innerHTML = `${accuracy}<span class="text-xs font-normal text-slate-500">%</span>`;
  const comboEl = document.getElementById("classic-result-combo");
  if (comboEl) comboEl.innerHTML = `${classicState.maxCombo}<span class="text-xs font-normal text-slate-500">回</span>`;
  const coinEl = document.getElementById("classic-result-coins");
  if (coinEl) coinEl.textContent = `+${classicState.earnedCoins} Coin`;
  const expEl = document.getElementById("classic-result-exp");
  if (expEl) expEl.textContent = `+${classicState.earnedExp} EXP`;

  const section = document.getElementById("classic-result-mistakes-section");
  const list = document.getElementById("classic-result-mistakes");
  if (list) list.innerHTML = "";
  if (classicState.mistakes.length && section && list) {
    section.classList.remove("hidden");
    classicState.mistakes.forEach(w => {
      const item = document.createElement("div");
      item.className = "flex justify-between gap-2 py-1 border-b border-slate-200/60 last:border-0";
      const left = document.createElement("span");
      left.className = "font-bold text-slate-800 shrink-0";
      left.textContent = w.word;
      const right = document.createElement("span");
      right.className = "text-slate-600 text-right";
      right.textContent = w.meaning;
      item.appendChild(left);
      item.appendChild(right);
      list.appendChild(item);
    });
  } else if (section) {
    section.classList.add("hidden");
  }

  navigate("screen-classic-result");
}

// ===== クラシック版の結果共有 =====
function classicShareResult(platform) {
  const totalQ = classicState.questions.length || 1;
  const finalScore = Math.round(classicState.score);
  const accuracy = Math.round((classicState.correctCount / totalQ) * 100);
  const text = `【LEAP 4択クイズ挑戦状🔥】\n`
    + `範囲: ${classicSelectedRange.label}\n`
    + `称号: 【${classicUser().equippedTitle}】\n`
    + `スコア: ${finalScore}点 (正答率: ${accuracy}% / 最大コンボ: ${classicState.maxCombo}回)\n\n`
    + `君はこの記録を超えられるか！？ #LEAP #英単語`;
  const currentUrl = window.location.href;
  if (platform === "x") {
    window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(currentUrl)}`, "_blank");
  } else if (platform === "line") {
    window.open(`https://social-plugins.line.me/lineit/share?url=${encodeURIComponent(currentUrl + "\n\n" + text)}`, "_blank");
  } else if (platform === "copy") {
    navigator.clipboard.writeText(text + "\n" + currentUrl)
      .then(() => showToast("挑戦状テキストをコピーしました！"))
      .catch(() => showToast("コピーに失敗しました"));
  }
}

// ===== クラシック版ショップ（称号のみ。マスタは core.js の CLASSIC_TITLES） =====
function renderClassicShop() {
  const container = document.getElementById("classic-shop-list");
  if (!container) return;
  const c = classicUser();
  container.innerHTML = "";

  CLASSIC_TITLES.forEach(title => {
    const isOwned = c.ownedTitles.includes(title.id);
    const isEquipped = c.equippedTitle === title.name;

    const card = document.createElement("div");
    card.className = `p-4 bg-white border rounded-2xl flex items-center justify-between gap-3 shadow-sm ${isEquipped ? "border-emerald-500 ring-1 ring-emerald-500/30" : "border-slate-200"}`;

    const info = document.createElement("div");
    info.className = "min-w-0";
    const name = document.createElement("div");
    name.className = "font-bold text-slate-800 text-sm";
    name.textContent = title.name;
    const desc = document.createElement("div");
    desc.className = "text-xs text-slate-400 mt-0.5 leading-relaxed";
    desc.textContent = title.desc;
    info.appendChild(name);
    info.appendChild(desc);

    const action = document.createElement("div");
    action.className = "shrink-0";
    if (isEquipped) {
      action.innerHTML = `<span class="text-xs font-bold px-3 py-1.5 bg-emerald-100 text-emerald-800 rounded-lg whitespace-nowrap">装着中</span>`;
    } else if (isOwned) {
      action.innerHTML = `<button type="button" onclick="classicEquipTitle('${title.id}')" class="text-xs font-bold px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg transition cursor-pointer whitespace-nowrap">装着する</button>`;
    } else {
      action.innerHTML = `<button type="button" onclick="classicBuyTitle('${title.id}')" class="text-xs font-bold px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-lg transition flex items-center gap-1 shadow-sm cursor-pointer whitespace-nowrap"><span>🪙 ${title.price}</span><span>購入</span></button>`;
    }

    card.appendChild(info);
    card.appendChild(action);
    container.appendChild(card);
  });

  const coinsEl = document.getElementById("classic-shop-coins");
  if (coinsEl) coinsEl.textContent = userData.coins || 0;
}

function classicBuyTitle(id) {
  const title = CLASSIC_TITLES.find(t => t.id === id);
  if (!title) return;
  const c = classicUser();
  if (c.ownedTitles.includes(id)) return;
  if ((userData.coins || 0) < title.price) {
    showToast("コインが足りません！クイズに正解して貯めましょう");
    return;
  }
  userData.coins -= title.price; // 現在のUIと共通のコイン
  c.ownedTitles.push(id);
  c.equippedTitle = title.name;
  saveUserData();
  if (typeof checkAchievements === "function") checkAchievements();
  showToast(`称号「${title.name}」を獲得・装着しました！`);
  renderClassicShop();
  if (typeof cloudPushSoon === "function") cloudPushSoon("shop");
}

function classicEquipTitle(id) {
  const title = CLASSIC_TITLES.find(t => t.id === id);
  if (!title) return;
  const c = classicUser();
  if (!c.ownedTitles.includes(id)) return;
  c.equippedTitle = title.name;
  saveUserData();
  showToast(`称号「${title.name}」を装着しました`);
  renderClassicShop();
  if (typeof cloudPushSoon === "function") cloudPushSoon("equip");
}

// ===== クラシック版クイズのキーボード操作（1〜4） =====
document.addEventListener("keydown", (e) => {
  const screen = document.getElementById("screen-classic-quiz");
  if (!screen || screen.classList.contains("hidden")) return;
  if (classicState.isAnswered) return;
  if (!["1", "2", "3", "4"].includes(e.key)) return;
  const buttons = document.getElementById("classic-quiz-options");
  if (!buttons) return;
  const btn = buttons.querySelectorAll("button")[parseInt(e.key, 10) - 1];
  if (btn) btn.click();
});
