/* ============================================================
   js/user-state.js - ユーザー状態・レベル/EXP・ホーム画面・学習データ管理
   index.html のインラインJSを分割（Phase 4 ⑪）
   ============================================================ */
    // 称号・アイテム・ゾーン定義・データ読込は js/core.js（ファイル分割 Stage 2）

    // ユーザーデータ管理（弱点単語データベース weakWords を追加）
    const STORAGE_KEY = "LEAP_QUIZ_USER_DATA_V3";
    let userData = {
      coins: 0,
      prefix: "始まりの",
      suffix: "ビギナー",
      purchasedPrefixes: ["pre_init"],
      purchasedSuffixes: ["suf_beginner"],
      weakWords: {}, // { id: { id, word, meaning, count, stage, nextReview, lastReviewed, source } }
      graduatedWords: {}, // { [wordId]: "YYYY-MM-DD" } 難点克服（リスト卒業）した日。クラウド統合で復活させないため
      scoreHistory: [], // 最近5回のスコア履歴
      sharedResults: [], // フレンドに共有した結果（最大20件）
      examHistory: [], // 到達度テストの結果（最大20件）
      dailyLog: {}, // 学習カレンダー用の日別解答数 { "YYYY-MM-DD": n }
      lastDailyDate: "", // "YYYY-MM-DD"
      voiceEnabled: true, // 音声読み上げON/OFF
      exp: 0, // 累計EXP（正解1問 +10）
      level: 1,
      ownedFrames: ["frame_normal"],
      equippedFrame: "frame_normal",
      totalQuizzes: 0,
      totalAnswers: 0, // 累計解答（のべ・単調増加。画面ごとに数え直さないための正）
      totalCorrect: 0, // 累計正解（のべ・単調増加。EXP から換算しない）
      correctLog: {}, // 日別の正解数 { "YYYY-MM-DD": n }（クエスト・ランキング用）
      dailyStreak: 0, // デイリーチャレンジの連続クリア日数
      maxComboEver: 0,
      dictOpened: false,
      wordStats: {}, // { [wordId]: { correct: 0, total: 0 } }
      streak: 0, // 現在の連続学習日数
      lastPlayDate: "", // 最後にクイズを完走した日
      dailyClears: 0, // デイリーチャレンジをクリアした回数
      reviewClears: 0, // 忘却曲線復習を完了した回数
      ownedAvatars: ["avatar_auto"],
      equippedAvatar: "avatar_auto",
      streakFreezeCount: 0, // ストリーク・フリーズ（身代わりチケット、最大2個）
      quizLog: {}, // デイリークエスト用の日別クイズ完走数 { "YYYY-MM-DD": n }（最大60日分）
      quests: { dailyDate: "", daily: [], weeklyStart: "", weekly: [] } // デイリー＆ウィークリークエストの達成記録
    };

    // ===== レベル・EXP =====
    const EXP_PER_CORRECT = 10;
    function expRequiredForLevel(level) {
      return 100 + (Math.max(1, level) - 1) * 50;
    }
    function getLevelState(totalExp) {
      let level = 1;
      let rest = Math.max(0, Math.floor(Number(totalExp) || 0));
      while (rest >= expRequiredForLevel(level) && level < 999) {
        rest -= expRequiredForLevel(level);
        level += 1;
      }
      return { level, intoLevel: rest, required: expRequiredForLevel(level) };
    }

    function getFrameItem(id) {
      return FRAME_ITEMS.find(f => f.id === id) || FRAME_ITEMS[0];
    }
    function getAvatarItem(id) {
      return AVATAR_ITEMS.find(a => a.id === id) || AVATAR_ITEMS[0];
    }
    function isAvatarUnlocked(item) {
      if (!item) return false;
      if (item.unlockType === "free") return true;
      if (item.unlockType === "level") return getLevelState(userData.exp).level >= (item.unlockValue || 1);
      if (item.unlockType === "achievement") return isAchievementDone(item.unlockValue);
      return false;
    }
    // 条件を満たした絵柄を所持リストへ追加（新規解放分を返す）
    function syncOwnedAvatars() {
      if (!Array.isArray(userData.ownedAvatars)) userData.ownedAvatars = [];
      if (!userData.ownedAvatars.includes("avatar_auto")) userData.ownedAvatars.unshift("avatar_auto");
      const newly = [];
      AVATAR_ITEMS.forEach(a => {
        if (isAvatarUnlocked(a) && !userData.ownedAvatars.includes(a.id)) {
          userData.ownedAvatars.push(a.id);
          newly.push(a);
        }
      });
      return newly;
    }
    function applyFrameStyle(el, frameId, sizeClass) {
      if (!el) return;
      const frame = getFrameItem(frameId);
      const avatar = getAvatarItem(userData.equippedAvatar);
      el.className = `${sizeClass || "w-12 h-12 text-2xl"} rounded-2xl flex items-center justify-center shrink-0 ${frame.box}`;
      el.textContent = avatar.emoji || frame.emoji || "🦉";
    }

    function loadUserData() {
      try {
        const saved = localStorage.getItem(STORAGE_KEY) || localStorage.getItem("LEAP_QUIZ_USER_DATA_V2") || localStorage.getItem("LEAP_QUIZ_USER_DATA");
        if (saved) {
          const parsed = JSON.parse(saved);
          userData = Object.assign(userData, parsed);
          if (!userData.purchasedPrefixes) userData.purchasedPrefixes = ["pre_init"];
          if (!userData.purchasedSuffixes) userData.purchasedSuffixes = ["suf_beginner"];
          if (!userData.prefix) userData.prefix = "始まりの";
          if (!userData.suffix) userData.suffix = "ビギナー";
          if (!userData.weakWords) userData.weakWords = {};
          if (!userData.scoreHistory) userData.scoreHistory = [];
          if (!Array.isArray(userData.sharedResults)) userData.sharedResults = [];
          if (!Array.isArray(userData.examHistory)) userData.examHistory = [];
          if (!userData.dailyLog || typeof userData.dailyLog !== "object") userData.dailyLog = {};
          if (!userData.lastDailyDate) userData.lastDailyDate = "";
          if (userData.voiceEnabled === undefined) userData.voiceEnabled = true;
          if (typeof userData.exp !== "number" || !isFinite(userData.exp) || userData.exp < 0) userData.exp = 0;
          if (!Array.isArray(userData.ownedFrames) || userData.ownedFrames.length === 0) userData.ownedFrames = ["frame_normal"];
          if (!userData.ownedFrames.includes("frame_normal")) userData.ownedFrames.unshift("frame_normal");
          if (!FRAME_ITEMS.some(f => f.id === userData.equippedFrame) || !userData.ownedFrames.includes(userData.equippedFrame)) {
            userData.equippedFrame = "frame_normal";
          }
        }
      } catch (e) { console.error(e); }
      if (!userData.affixStats || typeof userData.affixStats !== "object") userData.affixStats = {};
      if (typeof userData.readerRuns !== "number") userData.readerRuns = 0;
      // 旧称号名（助詞入り）を新しい「修飾語＋名詞」構成へ引き継ぐ
      if (userData.suffix && SUFFIX_NAME_MIGRATION[userData.suffix]) userData.suffix = SUFFIX_NAME_MIGRATION[userData.suffix];
      if (userData.prefix && PREFIX_NAME_MIGRATION[userData.prefix]) userData.prefix = PREFIX_NAME_MIGRATION[userData.prefix];
      if (typeof userData.exp !== "number" || !isFinite(userData.exp) || userData.exp < 0) userData.exp = 0;
      if (!Array.isArray(userData.ownedFrames) || userData.ownedFrames.length === 0) userData.ownedFrames = ["frame_normal"];
      if (!userData.ownedFrames.includes("frame_normal")) userData.ownedFrames.unshift("frame_normal");
      if (!FRAME_ITEMS.some(f => f.id === userData.equippedFrame) || !userData.ownedFrames.includes(userData.equippedFrame)) {
        userData.equippedFrame = "frame_normal";
      }
      if (typeof userData.streak !== "number" || !isFinite(userData.streak) || userData.streak < 0) userData.streak = 0;
      if (typeof userData.lastPlayDate !== "string") userData.lastPlayDate = "";
      if (typeof userData.dailyClears !== "number") userData.dailyClears = 0;
      if (typeof userData.reviewClears !== "number") userData.reviewClears = 0;
      userData.streakFreezeCount = Math.min(2, Math.max(0, Number(userData.streakFreezeCount) || 0));
      if (!Array.isArray(userData.ownedAvatars) || userData.ownedAvatars.length === 0) userData.ownedAvatars = ["avatar_auto"];
      if (!userData.ownedAvatars.includes("avatar_auto")) userData.ownedAvatars.unshift("avatar_auto");
      if (!AVATAR_ITEMS.some(a => a.id === userData.equippedAvatar) || !userData.ownedAvatars.includes(userData.equippedAvatar)) {
        userData.equippedAvatar = "avatar_auto";
      }
      if (!userData.lastPlayDate && Array.isArray(userData.scoreHistory) && userData.scoreHistory[0] && userData.scoreHistory[0].date) {
        userData.lastPlayDate = userData.scoreHistory[0].date;
        if (!userData.streak) userData.streak = 1;
      }
      if (typeof userData.totalQuizzes !== "number") userData.totalQuizzes = 0;
      if (typeof userData.maxComboEver !== "number") userData.maxComboEver = 0;
      if (typeof userData.dictOpened !== "boolean") userData.dictOpened = false;
      if (!userData.wordStats || typeof userData.wordStats !== "object") userData.wordStats = {};
      // 累計正解・日別正解の移行（旧データは wordStats の正解合計から引き継ぐ）
      if (!userData.correctLog || typeof userData.correctLog !== "object") userData.correctLog = {};
      const statCorrectSum = Object.values(userData.wordStats).reduce((sum, st) => sum + (Number(st && st.correct) || 0), 0);
      if (typeof userData.totalCorrect !== "number" || !isFinite(userData.totalCorrect) || userData.totalCorrect < 0) userData.totalCorrect = statCorrectSum;
      else userData.totalCorrect = Math.max(userData.totalCorrect, statCorrectSum);
      // 移行: すでにマスターの単語は英→日（通常4択）と和英に定着タグを付ける（一度だけ）
      let masteredStylesMigrated = false;
      if (typeof LeapWordStatus !== "undefined" && LeapWordStatus.ensureMasteredStyles) {
        Object.keys(userData.wordStats).forEach(rawId => {
          const stat = userData.wordStats[rawId];
          const id = Number(rawId);
          let opts;
          if (id >= 10001) {
            const w = (typeof KOBUN_SOURCE !== "undefined" && Array.isArray(KOBUN_SOURCE))
              ? KOBUN_SOURCE.find(x => Number(x.id) === id)
              : null;
            const kd = (w && w.detail) || (typeof KOBUN_WORD_DETAILS !== "undefined" && KOBUN_WORD_DETAILS
              ? (KOBUN_WORD_DETAILS[String(id)] || KOBUN_WORD_DETAILS[id])
              : null);
            const exs = (kd && Array.isArray(kd.examples)) ? kd.examples : [];
            opts = { kobun: true, hasContext: exs.some(ex => ex && ex.quizEligible && ex.answer && ex.prompt && ex.prompt.includes("[ ____ ]")) };
          }
          if (LeapWordStatus.ensureMasteredStyles(stat, opts)) masteredStylesMigrated = true;
        });
      }
      if (masteredStylesMigrated) {
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(userData)); } catch (e) {}
      }
      if (!userData.graduatedWords || typeof userData.graduatedWords !== "object") userData.graduatedWords = {};
      // weakWords の忘却曲線マイグレーション（stage, nextReview がなければ補完）
      if (userData.weakWords && typeof userData.weakWords === "object") {
        const todayStr = getTodayString();
        Object.values(userData.weakWords).forEach(item => {
          if (!item.stage) item.stage = 1;
          if (!item.nextReview) item.nextReview = todayStr;
          if (!item.source) item.source = "quiz";
        });
      }
      // クエスト（⑦）用の記録。quizLog は日別のクイズ完走数
      if (!userData.quizLog || typeof userData.quizLog !== "object") userData.quizLog = {};
      // クエストの保存形式を整える（日付・週が変わっていればその期間の達成記録をリセット）
      if (typeof LeapQuests !== "undefined") {
        userData.quests = LeapQuests.normalize(userData.quests, getTodayString());
      } else if (!userData.quests || typeof userData.quests !== "object") {
        userData.quests = { dailyDate: "", daily: [], weeklyStart: "", weekly: [] };
      }

      // SM-2（忘却曲線）の保存領域。旧データ（stage だけ）は stage から初期化する
      if (!userData.sm2Data || typeof userData.sm2Data !== "object") userData.sm2Data = {};
      if (userData.weakWords && typeof userData.weakWords === "object") {
        Object.values(userData.weakWords).forEach(item => {
          const key = String(item.id);
          if (!userData.sm2Data[key] && typeof LeapSM2 !== "undefined") {
            const init = LeapSM2.fromStage(item.stage || 1);
            userData.sm2Data[key] = {
              ef: init.ef,
              interval: init.interval,
              repetitions: init.repetitions,
              lastReviewed: item.lastReviewed || ""
            };
          }
        });
      }
      userData.level = getLevelState(userData.exp).level;
      updateUserUI();
    }

    function saveUserData() {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(userData)); } catch (e) {}
      updateUserUI();
    }

    // ===== はじめてガイド =====
    const ONBOARDING_DISMISS_KEY = "LEAP_ONBOARDING_DISMISSED_V1";

    function isNewLearner() {
      return (Number(userData.totalQuizzes) || 0) === 0
        && _history(userData).length === 0
        && Object.keys(userData.wordStats || {}).length === 0;
    }

    function renderHomeOnboarding() {
      const card = document.getElementById("home-onboarding");
      if (!card) return;
      let dismissed = false;
      try { dismissed = localStorage.getItem(ONBOARDING_DISMISS_KEY) === "1"; } catch (e) {}
      card.classList.toggle("hidden", !isNewLearner() || dismissed);
    }

    function dismissOnboarding() {
      try { localStorage.setItem(ONBOARDING_DISMISS_KEY, "1"); } catch (e) {}
      renderHomeOnboarding();
    }

    // ガイドの「10問でためす」: 先頭100語から10問（学習状況フィルターは使わない）
    function startBeginnerQuiz() {
      const range = getDataIdRange();
      isDailyMode = false;
      isWeakMode = false;
      selectedRange = {
        start: range.start,
        end: Math.min(range.start + 99, range.end),
        label: "はじめての10問"
      };
      questionLimit = 10;
      startQuizWithPool(ALL_WORDS.filter(w => w.id >= selectedRange.start && w.id <= selectedRange.end));
    }

    // ===== 正誤の効果音・バイブ =====
    const FEEDBACK_KEY = "LEAP_FEEDBACK_V1";
    let feedbackAudioCtx = null;
    function isFeedbackEnabled() {
      try { return localStorage.getItem(FEEDBACK_KEY) !== "0"; } catch (e) { return true; }
    }
    function syncFeedbackToggleUi() {
      const on = isFeedbackEnabled();
      const icon = document.getElementById("feedback-toggle-icon");
      const label = document.getElementById("feedback-toggle-label");
      if (icon) icon.textContent = on ? "🔔" : "🔕";
      if (label) label.textContent = on ? "効果音・バイブ ON" : "効果音・バイブ OFF";
    }
    function toggleFeedbackSound() {
      try { localStorage.setItem(FEEDBACK_KEY, isFeedbackEnabled() ? "0" : "1"); } catch (e) {}
      syncFeedbackToggleUi();
      if (isFeedbackEnabled()) playAnswerFeedback(true);
    }
    // 正解は短い高音、不正解は低めの音。バイブは対応端末のみ。
    function playAnswerFeedback(isCorrect, combo) {
      if (!isFeedbackEnabled()) return;
      try { if (navigator.vibrate) navigator.vibrate(isCorrect ? 10 : [18, 40, 18]); } catch (e) {}
      try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        if (!feedbackAudioCtx) feedbackAudioCtx = new Ctx();
        if (feedbackAudioCtx.state === "suspended") feedbackAudioCtx.resume();
        const t = feedbackAudioCtx.currentTime;
        const osc = feedbackAudioCtx.createOscillator();
        const gain = feedbackAudioCtx.createGain();
        osc.type = "sine";
        // 連続正解（コンボ）で半音ずつ音程を上げる。不正解は低音のまま。
        const freq = (typeof comboFeedbackFrequency === "function")
          ? comboFeedbackFrequency(isCorrect ? (combo || 0) : 0, isCorrect ? 880 : 220)
          : (isCorrect ? 880 : 220);
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(isCorrect ? 0.05 : 0.07, t + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + (isCorrect ? 0.09 : 0.16));
        osc.connect(gain); gain.connect(feedbackAudioCtx.destination);
        osc.start(t); osc.stop(t + (isCorrect ? 0.1 : 0.18));
      } catch (e) {}
    }

    // ===== 今日の目標（1日 20 問） =====
    const DAILY_GOAL_COUNT = 20;
    function todayAnsweredCount() {
      const log = userData.dailyLog || {};
      return Number(log[getTodayString()]) || 0;
    }
    function renderHomeDailyGoal() {
      const card = document.getElementById("home-daily-goal");
      if (!card) return;
      const done = todayAnsweredCount();
      const roadmapGoal = (typeof roadmapDailyTarget === "function") ? roadmapDailyTarget() : 0;
      const goal = roadmapGoal > 0 ? roadmapGoal : DAILY_GOAL_COUNT;
      const pct = Math.min(100, Math.round((done / goal) * 100));
      const ring = document.getElementById("home-goal-ring");
      if (ring) ring.style.strokeDashoffset = String(97.4 * (1 - pct / 100));
      const pctEl = document.getElementById("home-goal-pct");
      if (pctEl) pctEl.textContent = `${pct}%`;
      const txt = document.getElementById("home-goal-text");
      if (txt) txt.textContent = done >= goal ? `${done} 問 達成` : `${done} / ${goal} 問（あと${goal - done}問）`;
      const doneEl = document.getElementById("home-goal-done");
      if (doneEl) doneEl.classList.toggle("hidden", done < goal);
    }

    // ===== デイリー＆ウィークリークエスト（計画書 ⑦） =====
    // 達成したクエストへコインを付与する。付与済みは userData.quests に残すので二重付与しない。
    let questGrantGuard = false;
    function checkQuests() {
      if (questGrantGuard || typeof LeapQuests === "undefined") return;
      questGrantGuard = true;
      try {
        const before = JSON.stringify(userData.quests || {});
        const result = LeapQuests.evaluate(userData.quests, userData, getTodayString());
        userData.quests = result.state;
        const changed = JSON.stringify(result.state) !== before;
        if (result.rewards.length > 0) {
          userData.coins = (userData.coins || 0) + result.coins;
          result.rewards.forEach(r => showToast(`${r.icon} クエスト達成「${r.title}」+${r.reward} コイン`));
          // 今日の3つをすべて達成した日は、1日1回だけ紙吹雪を出す（演出⑧）
          if (result.allDailyDone) {
            let celebrate = false;
            try {
              if (localStorage.getItem("LEAP_QUEST_ALL_DONE_V1") !== result.state.dailyDate) {
                localStorage.setItem("LEAP_QUEST_ALL_DONE_V1", result.state.dailyDate);
                celebrate = true;
              }
            } catch (e) {}
            if (celebrate && typeof launchConfetti === "function") {
              launchConfetti({ count: 90, duration: 1700 });
            }
          }
        }
        if (changed || result.rewards.length > 0) {
          try { localStorage.setItem(STORAGE_KEY, JSON.stringify(userData)); } catch (e) {}
        }
      } finally {
        questGrantGuard = false;
      }
    }

    function questRowHtml(row) {
      const pct = Math.min(100, Math.round((row.progress / row.target) * 100));
      const barCls = row.claimed ? "bg-emerald-500" : "bg-indigo-500";
      const right = row.claimed ? `✅ +${row.reward}` : `${row.progress}/${row.target}${row.unit}`;
      return `
        <div class="flex items-center gap-2">
          <span class="text-sm shrink-0">${row.icon}</span>
          <div class="min-w-0 flex-1">
            <div class="flex items-center justify-between gap-2">
              <span class="text-[11px] font-bold truncate ${row.claimed ? "text-emerald-700" : "text-slate-700"}">${escapeHtml(row.title)}</span>
              <span class="text-[10px] font-bold tabular-nums shrink-0 ${row.claimed ? "text-emerald-600" : "text-slate-400"}">${right}</span>
            </div>
            <div class="mt-1 w-full bg-slate-200 h-1.5 rounded-full overflow-hidden">
              <div class="h-full ${barCls} rounded-full transition-all duration-500" style="width:${pct}%"></div>
            </div>
          </div>
        </div>`;
    }

    // ===== ホームの要約＋展開（クエスト／ロードマップ） =====
    // 既定は閉じ、サマリ行に数字だけ出す。開閉状態は LEAP_HOME_LAYOUT_V1 に保存する。
    const HOME_LAYOUT_KEY = "LEAP_HOME_LAYOUT_V1";

    function loadHomeLayout() {
      try {
        const raw = JSON.parse(localStorage.getItem(HOME_LAYOUT_KEY) || "{}");
        return (raw && typeof raw === "object") ? raw : {};
      } catch (e) { return {}; }
    }

    function saveHomeFold(key, open) {
      const saved = loadHomeLayout();
      saved[key] = !!open;
      try { localStorage.setItem(HOME_LAYOUT_KEY, JSON.stringify(saved)); } catch (e) {}
    }

    function initHomeFolds() {
      const saved = loadHomeLayout();
      document.querySelectorAll("[data-home-fold]").forEach((el) => {
        const key = el.dataset.homeFold;
        el.open = saved[key] === true;
        el.addEventListener("toggle", () => saveHomeFold(key, el.open));
      });
    }

    // ===== ホームのハブ（テスト／コレクション） =====
    function openHomeHub(title, items) {
      const modal = document.getElementById("home-hub-modal");
      const titleEl = document.getElementById("home-hub-title");
      const body = document.getElementById("home-hub-body");
      if (!modal || !body) return;
      if (titleEl) titleEl.textContent = title;
      body.innerHTML = items.map((it) => `
        <button type="button" onclick="closeHomeHub(); ${it.action}" class="w-full flex items-center gap-3 px-3 py-3 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl transition text-left cursor-pointer">
          <span class="text-xl shrink-0">${it.icon}</span>
          <span class="min-w-0">
            <span class="block text-sm font-bold text-slate-900">${escapeHtml(it.label)}</span>
            <span class="block text-[11px] text-slate-500">${escapeHtml(it.sub || "")}</span>
          </span>
        </button>`).join("");
      modal.classList.remove("hidden");
      modal.classList.add("flex");
    }

    function openTestHub() {
      openHomeHub("🎓 テスト", [
        { icon: "🎓", label: "到達度テスト", sub: "50問・25分・S〜D判定", action: "navigate('screen-exam')" },
        { icon: "🏫", label: "全国一斉模試", sub: "偏差値・志望校判定", action: "navigate('screen-mock-exam')" }
      ]);
    }

    function openCollectionHub() {
      openHomeHub("🏆 コレクション", [
        { icon: "🛍️", label: "ショップ", sub: "称号・フレーム・アバター", action: "navigate('screen-shop')" },
        { icon: "🏆", label: "実績", sub: "解除状況と進捗", action: "openAchievementsModal()" }
      ]);
    }

    function closeHomeHub() {
      const modal = document.getElementById("home-hub-modal");
      if (!modal) return;
      modal.classList.add("hidden");
      modal.classList.remove("flex");
    }

    function renderHomeQuests() {
      const dailyEl = document.getElementById("home-quests-daily");
      const weeklyEl = document.getElementById("home-quests-weekly");
      if (!dailyEl || !weeklyEl || typeof LeapQuests === "undefined") return;
      const view = LeapQuests.evaluate(userData.quests, userData, getTodayString());
      dailyEl.innerHTML = view.daily.map(questRowHtml).join("");
      weeklyEl.innerHTML = view.weekly.map(questRowHtml).join("");
      const dCount = document.getElementById("home-quests-count");
      if (dCount) dCount.textContent = `${view.dailyDoneCount} / ${view.daily.length}`;
      const wCount = document.getElementById("home-quests-weekly-count");
      if (wCount) wCount.textContent = `${view.weeklyDoneCount} / ${view.weekly.length}`;
    }

    // ===== 前回の到達度テスト =====
    function renderHomeExamCard() {
      const card = document.getElementById("home-exam-card");
      if (!card) return;
      const hist = (Array.isArray(userData.examHistory) ? userData.examHistory : [])
        .filter(h => h && (h.subject || "leap") === currentSubject);
      const last = hist[0];
      if (!last) { card.classList.add("hidden"); card.innerHTML = ""; return; }
      const gradeCls = last.grade === "S" ? "text-amber-600" : last.grade === "A" ? "text-emerald-600" : last.grade === "B" ? "text-sky-600" : "text-slate-600";
      card.classList.remove("hidden");
      card.innerHTML = `
        <div class="flex items-center gap-3">
          <span class="text-2xl shrink-0">🎓</span>
          <div class="min-w-0 flex-1">
            <p class="text-[10px] font-bold uppercase tracking-wider text-slate-400">前回の到達度テスト</p>
            <p class="text-sm font-extrabold text-slate-900 truncate">${escapeHtml(last.range || "全範囲")} ・ <span class="${gradeCls}">${escapeHtml(last.grade || "-")}判定</span></p>
            <p class="text-[11px] text-slate-500 mt-0.5">正答率 ${Number(last.accuracy) || 0}%（${Number(last.correct) || 0}/${Number(last.total) || 0}）・${escapeHtml(last.date || "")}</p>
          </div>
          <button type="button" onclick="navigate('screen-exam')" class="shrink-0 px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold rounded-xl transition cursor-pointer">もう一度</button>
        </div>`;
    }

    // ===== 中断したクイズのバナー =====
    function renderHomeResumeBanner() {
      const el = document.getElementById("home-resume-banner");
      if (!el) return;
      const st = (typeof peekResumeState === "function") ? peekResumeState() : null;
      if (!st) { el.classList.add("hidden"); return; }
      el.classList.remove("hidden");
      const total = (st.ids || []).length;
      const next = Math.min((Number(st.index) || 0) + 1, total);
      const when = st.savedAt ? String(st.savedAt).slice(5, 10).replace("-", "/") : "";
      const t = document.getElementById("home-resume-text");
      if (t) t.textContent = `${st.label || "クイズ"} ・ ${next} / ${total} 問目から${when ? `（${when} 保存）` : ""}`;
    }

    // ===== アプリ更新通知 =====
    function showAppUpdateBanner() {
      const el = document.getElementById("app-update-banner");
      if (!el) return;
      el.classList.remove("hidden");
      el.classList.add("flex");
    }
    function applyAppUpdate() {
      try { window.location.reload(); } catch (e) {}
    }

    // 設定シートとクイズ画面の音声トグルを同じ状態にそろえる
    function refreshVoiceButtons() {
      const on = !!userData.voiceEnabled;
      const icon = document.getElementById("voice-toggle-icon");
      const label = document.getElementById("voice-toggle-label");
      if (icon) icon.textContent = on ? "🔊" : "🔇";
      if (label) label.textContent = on ? "音声読み上げ ON" : "音声読み上げ OFF";
      const quizBtn = document.getElementById("quiz-voice-toggle");
      if (quizBtn) {
        quizBtn.textContent = on ? "🔊" : "🔇";
        quizBtn.setAttribute("aria-pressed", on ? "true" : "false");
        quizBtn.title = on ? "音声読み上げ ON（タップでOFF）" : "音声読み上げ OFF（タップでON）";
      }
    }

    function updateUserUI() {
      // 達成済みのクエストにコインを付与（未付与のものだけ）
      checkQuests();
      const full = getFullTitle();
      const hCoins = document.getElementById("header-coins");
      const hTitle = document.getElementById("header-title");
      const hStreak = document.getElementById("home-streak");
      const hLearned = document.getElementById("home-learned-count");
      const homeT = document.getElementById("home-title");
      if (hCoins) hCoins.textContent = userData.coins;
      // クラシックUIでは旧ショップの称号を表示（前称号／後称号とは別系統）
      if (hTitle) hTitle.textContent = (typeof isClassicUi === "function" && isClassicUi()) ? getClassicEquippedTitle() : full;
      if (hStreak) {
        const freezeBadge = (userData.streakFreezeCount || 0) > 0 ? `<span class="text-[10px] bg-sky-100 text-sky-700 px-1.5 py-0.5 rounded-full ml-1" title="ストリーク・フリーズ所持数">❄️×${userData.streakFreezeCount}</span>` : "";
        hStreak.innerHTML = `${userData.streak || 0} <span class="text-xs font-normal text-orange-500">日</span>${freezeBadge}`;
      }
      if (hLearned) {
        const learnedCount = (typeof getWordStatus === "function" && typeof ALL_WORDS !== "undefined")
          ? ALL_WORDS.filter(w => getWordStatus(w.id) !== "unlearned").length
          : Object.keys(userData.wordStats || {}).length;
        hLearned.innerHTML = `${learnedCount} <span class="text-xs font-normal text-sky-500">語</span>`;
      }
      if (homeT) homeT.textContent = full;

      const spPre = document.getElementById("shop-preview-prefix");
      const spSuf = document.getElementById("shop-preview-suffix");
      if (spPre) spPre.textContent = userData.prefix;
      if (spSuf) spSuf.textContent = userData.suffix;

      // レベル・EXP・アバターの反映
      const levelState = getLevelState(userData.exp);
      const hLevel = document.getElementById("home-level");
      const hExpText = document.getElementById("home-exp-text");
      const hExpBar = document.getElementById("home-exp-bar");
      const hExpNext = document.getElementById("home-exp-next");
      const hTitleInline = document.getElementById("home-title-inline");
      if (hLevel) hLevel.textContent = `Lv.${levelState.level}`;
      if (hTitleInline) hTitleInline.textContent = full;
      if (hExpText) hExpText.textContent = `${levelState.intoLevel} / ${levelState.required} EXP`;
      if (hExpBar) hExpBar.style.width = `${Math.min(100, Math.round((levelState.intoLevel / levelState.required) * 100))}%`;
      if (hExpNext) hExpNext.textContent = `次のレベルまであと${Math.max(0, levelState.required - levelState.intoLevel)} EXP（正解1問 +${EXP_PER_CORRECT} EXP）`;
      applyFrameStyle(document.getElementById("home-avatar"), userData.equippedFrame, "w-14 h-14 text-2xl");
      applyFrameStyle(document.getElementById("shop-preview-avatar"), userData.equippedFrame, "w-12 h-12 text-2xl");
      const spLevel = document.getElementById("shop-preview-level");
      if (spLevel) spLevel.textContent = `Lv.${levelState.level} ・ フレーム: ${getFrameItem(userData.equippedFrame).name}`;

      
      // エビングハウス忘却曲線に基づく復習バナーの更新
      const allWeakList = getSubjectWeakWords();
      const dueWeakList = getDueWeakWords();
      const weakStatusCount = (typeof getWordStatus === "function" && typeof ALL_WORDS !== "undefined")
        ? ALL_WORDS.filter(w => getWordStatus(w.id) === "weak").length
        : allWeakList.length;
      const weakBanner = document.getElementById("home-weak-banner");
      const weakCountText = document.getElementById("home-weak-count-text");
      const weakTitle = weakBanner ? weakBanner.querySelector("div > div.font-bold") : null;
      const startWeakBtn = weakBanner ? weakBanner.querySelector("button[onclick*='startWeakWordsQuiz']") : null;

      if (weakBanner && weakCountText) {
        if (allWeakList.length > 0 || weakStatusCount > 0) {
          weakBanner.classList.remove("hidden");
          if (dueWeakList.length > 0) {
            // 本日期日を迎えた単語がある
            weakBanner.className = "bg-rose-50 border border-rose-200 rounded-2xl p-4 flex items-center justify-between shadow-sm";
            if (weakTitle) weakTitle.innerHTML = '<span>🧠</span><span>忘却曲線 復習タスク</span>';
            weakCountText.textContent = `苦手（学習状況）${weakStatusCount}語 ・ 本日復習期日 ${dueWeakList.length}語（復習キュー ${allWeakList.length}語）`;
            if (startWeakBtn) startWeakBtn.textContent = `今日復習 (${dueWeakList.length})`;
          } else {
            // 本日の復習はクリア済みだがストックあり
            weakBanner.className = "bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex items-center justify-between shadow-sm";
            if (weakTitle) weakTitle.innerHTML = '<span>✅</span><span>本日の復習タスク完了！</span>';
            weakCountText.textContent = `苦手（学習状況）${weakStatusCount}語 ・ 復習キュー ${allWeakList.length}語（次回期日待ち）`;
            if (startWeakBtn) startWeakBtn.textContent = "前倒し特訓";
          }
        } else {
          weakBanner.classList.add("hidden");
        }
      }


      if (typeof renderHomeSummaryBanner === "function") renderHomeSummaryBanner();

      // ホームの追加カード（今日の目標・前回のテスト・つづきから・通知案内）
      renderHomeDailyGoal();
      renderHomeQuests();
      if (typeof renderHomeRoadmapCard === "function") renderHomeRoadmapCard();
      renderHomeExamCard();
      renderHomeResumeBanner();
      if (typeof renderHomeNotificationBanner === "function") renderHomeNotificationBanner();
      syncFeedbackToggleUi();

      // デイリーチャレンジボタンの状態更新
      const dailyBadge = document.getElementById("daily-badge");
      const btnDaily = document.getElementById("btn-daily-challenge");
      if (dailyBadge && btnDaily) {
        const today = getTodayString();
        if (userData.lastDailyDate === today) {
          dailyBadge.textContent = "✅ 今日はクリア済み";
          btnDaily.classList.remove("from-amber-500","to-orange-500","hover:from-amber-600","hover:to-orange-600");
          btnDaily.classList.add("from-slate-400","to-slate-500");
        } else {
          dailyBadge.textContent = (typeof DAILY_CHALLENGE_QUESTIONS === "number") ? `${DAILY_CHALLENGE_QUESTIONS}問・最大490コイン` : "1日1回";
          btnDaily.classList.remove("from-slate-400","to-slate-500");
          btnDaily.classList.add("from-amber-500","to-orange-500","hover:from-amber-600","hover:to-orange-600");
        }
      }

      // 音声ボタンの状態更新
      refreshVoiceButtons();

      // スコア履歴セクション更新
      updateScoreHistoryUI();
      renderHomeOnboarding();
    }

    function handleCustomDataUpload(e) {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (event) => {
        try {
          const json = JSON.parse(event.target.result);
          if (Array.isArray(json)) {
            const exCount = mergeWords(json);
            showToast(`${json.length}件のデータを読み込みました${exCount ? `（例文 ${exCount}件）` : ""}`);
            const statusEl = document.getElementById("data-status-text");
            if (statusEl) statusEl.textContent = `単語データ: ${file.name} (${ALL_WORDS.length} 語)`;
            syncModeUi();
            updateQuizStatusHint();
          } else {
            showAlert({ title: "読み込みエラー", message: "配列形式のJSONを指定してください。", icon: "📄" });
          }
        } catch (err) {
          showAlert({ title: "読み込みエラー", message: "JSONのパースに失敗しました。", icon: "⚠️" });
        }
      };
      reader.readAsText(file);
    }

    // 読み込んだJSONを取り込む。単語データに加えて pos / example / examples も保持する。
    // 例文のみのエントリ（{ id, example } や { word, examples: [...] }）も受け付ける。
    function mergeWords(newWords) {
      const map = new Map();
      ALL_WORDS.forEach(w => map.set(w.id, w));
      let exampleCount = 0;
      newWords.forEach(w => {
        if (!w || typeof w !== "object") return;
        if (typeof w.id !== "number" || typeof w.word !== "string") {
          if (registerExampleEntry(w)) exampleCount++;
          return;
        }
        const prev = map.get(w.id) || {};
        const merged = Object.assign({}, prev, w);
        merged.id = w.id;
        merged.word = w.word || prev.word;
        merged.meaning = w.meaning || prev.meaning;
        merged.part = w.part || prev.part || 1;
        map.set(w.id, merged);
        if (registerExampleEntry(w)) exampleCount++;
      });
      ALL_WORDS = Array.from(map.values()).sort((a, b) => a.id - b.id);
      posCache.clear();
      syncDataRangeUi();
      renderPartSelectList();
      return exampleCount;
    }

    // ===== スコア履歴UI =====
    let scoreHistoryOpen = false;

    function updateScoreHistoryUI() {
      const section = document.getElementById("home-score-history");
      const list = document.getElementById("score-history-list");
      if (!section || !list) return;

      const history = userData.scoreHistory || [];
      if (history.length === 0) {
        section.classList.add("hidden");
        return;
      }
      section.classList.remove("hidden");

      list.innerHTML = "";
      history.forEach((h, i) => {
        const row = document.createElement("div");
        row.className = "flex items-center justify-between text-xs py-2 border-b border-slate-100 last:border-0";
        row.innerHTML = `
          <div class="flex items-center gap-2">
            <span class="w-5 h-5 rounded-full bg-slate-100 text-slate-500 font-bold flex items-center justify-center text-[10px]">${i+1}</span>
            <div>
              <div class="font-semibold text-slate-700">${h.range} ${h.isDaily ? '<span class="text-orange-500">🌟</span>' : ''}</div>
              <div class="text-slate-400">${h.date}</div>
            </div>
          </div>
          <div class="text-right">
            <div class="font-bold text-slate-800">${h.correct}/${h.total}問 <span class="text-emerald-600">${h.accuracy}%</span></div>
            <div class="text-slate-400">🪙 +${h.coins} / 🔥 ${h.combo}combo</div>
          </div>
        `;
        list.appendChild(row);
      });
    }

    function toggleScoreHistory() {
      scoreHistoryOpen = !scoreHistoryOpen;
      const list = document.getElementById("score-history-list");
      const arrow = document.getElementById("score-history-arrow");
      if (list) list.classList.toggle("hidden", !scoreHistoryOpen);
      if (arrow) arrow.textContent = scoreHistoryOpen ? "▲" : "▼";
    }

