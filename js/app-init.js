/* ============================================================
   js/app-init.js - TTS・ダークモード・PWA・アップデート情報・アプリ初期化
   index.html のインラインJSを分割（Phase 4 ⑪）
   ============================================================ */
    // ===== 音声読み上げ(TTS) =====
    // iOS/Safari は「ユーザー操作なしの発話」を無視するため、最初のタップで無音の発話を
    // 1回行って音声出力をアンロックする（以降の自動読み上げも許可される）。
    let ttsVoices = [];
    let ttsUnlocked = false;
    let ttsPriming = false;
    let ttsLastGestureAt = 0;

    function refreshTtsVoices() {
      try {
        ttsVoices = (window.speechSynthesis && window.speechSynthesis.getVoices()) || [];
      } catch (e) {
        ttsVoices = [];
      }
      return ttsVoices;
    }

    function pickTtsVoice(lang) {
      const want = String(lang || "en-US").toLowerCase().replace("_", "-");
      const base = want.split("-")[0];
      const voices = ttsVoices.length ? ttsVoices : refreshTtsVoices();
      if (!voices.length) return null;
      return voices.find(v => String(v.lang || "").toLowerCase().replace("_", "-") === want)
        || voices.find(v => String(v.lang || "").toLowerCase().replace("_", "-").indexOf(base + "-") === 0)
        || (base === "ja"
          ? voices.find(v => /japan|日本語/i.test(v.name || ""))
          : voices.find(v => /english|united states|united kingdom/i.test(v.name || "")))
        // Safari は voice が未設定だと発話せず止まることがあるため、最後は先頭の声を使う
        || voices[0]
        || null;
    }

    // ユーザー操作内で無音の発話を行い、iOS/iPadOS の音声エンジンをアンロックする。
    // iPadOS は pointerdown だけでなく click / touchend でもアンロックを試す。
    function unlockSpeech() {
      ttsLastGestureAt = Date.now();
      const synth = window.speechSynthesis;
      if (!synth || ttsUnlocked) return;
      try {
        synth.resume();
        // 空文字の発話でも「ユーザー操作内の初回 speak」として扱われる
        const prime = new SpeechSynthesisUtterance("");
        prime.volume = 0;
        prime.rate = 10;
        prime.lang = "en-US";
        ttsPriming = true;
        prime.onstart = () => { ttsUnlocked = true; };
        prime.onend = () => { ttsUnlocked = true; ttsPriming = false; };
        prime.onerror = () => { ttsPriming = false; };
        synth.speak(prime);
        refreshTtsVoices();
        setTimeout(() => { ttsPriming = false; }, 500);
      } catch (e) {
        ttsPriming = false;
      }
    }

    function initSpeechSynthesis() {
      if (!window.speechSynthesis) return;
      refreshTtsVoices();
      updateTtsSpeedUI();
      try { window.speechSynthesis.onvoiceschanged = refreshTtsVoices; } catch (e) {}
      // 最初の操作でアンロック。iPadOS は click/touchend を要求することがあるため全部拾う。
      ["pointerdown", "touchstart", "touchend", "click", "keydown"].forEach((evt) => {
        document.addEventListener(evt, unlockSpeech, { capture: true, passive: true });
      });
    }

    // ===== 音声速度設定 (0.8x / 1.0x / 1.2x / 1.5x) =====
    const TTS_SPEED_KEY = "LEAP_TTS_SPEED_V1";
    const TTS_SPEEDS = [0.8, 1.0, 1.2, 1.5];

    function getTtsSpeed() {
      const saved = parseFloat(localStorage.getItem(TTS_SPEED_KEY));
      return (isFinite(saved) && saved >= 0.5 && saved <= 2.5) ? saved : 1.0;
    }

    function setTtsSpeed(speed) {
      const num = Number(speed);
      if (!isFinite(num) || num <= 0) return;
      localStorage.setItem(TTS_SPEED_KEY, String(num));
      updateTtsSpeedUI();
      showToast(`⚡ 読み上げ速度: ${num}x`);
    }

    function cycleTtsSpeed() {
      const current = getTtsSpeed();
      const idx = TTS_SPEEDS.indexOf(current);
      const next = idx >= 0 ? (TTS_SPEEDS[(idx + 1) % TTS_SPEEDS.length] || 1.0) : 1.0;
      localStorage.setItem(TTS_SPEED_KEY, String(next));
      updateTtsSpeedUI();
      showToast(`⚡ 読み上げ速度: ${next}x`);
    }

    function updateTtsSpeedUI() {
      const speed = getTtsSpeed();
      TTS_SPEEDS.forEach((s) => {
        const key = s.toString().replace('.', '_');
        const btn = document.getElementById(`tts-speed-btn-${key}`);
        if (btn) {
          const active = Math.abs(s - speed) < 0.01;
          btn.className = active
            ? "flex-1 py-1.5 text-xs font-bold rounded-lg bg-emerald-600 text-white shadow-sm transition cursor-pointer"
            : "flex-1 py-1.5 text-xs font-semibold rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 transition cursor-pointer";
        }
      });
      const lbl = document.getElementById("tts-speed-current-label");
      if (lbl) lbl.textContent = `${speed}x`;
      const qSpeed = document.getElementById("quiz-listening-speed-btn");
      if (qSpeed) qSpeed.textContent = `⚡ ${speed}x`;
    }

    // opts: { lang, rate, pitch }
    function speakEnglish(text, opts) {
      try {
        const synth = window.speechSynthesis;
        if (!synth || !text) return false;
        const options = opts || {};
        const clean = String(text).replace(/\s+/g, " ").trim();
        if (!clean) return false;
        refreshTtsVoices();

        const lang = options.lang || "en-US";
        const userRate = getTtsSpeed();
        const speakOnce = (attempt) => {
          try {
            const utter = new SpeechSynthesisUtterance(clean);
            utter.lang = lang;
            utter.rate = typeof options.rate === "number" ? options.rate : userRate;
            utter.pitch = typeof options.pitch === "number" ? options.pitch : 1.0;
            const voice = pickTtsVoice(lang);
            if (voice) utter.voice = voice;
            utter.onerror = (ev) => {
              const reason = ev && ev.error;
              // 声の読み込み待ちなどの一時的な失敗は一度だけ再試行
              if (attempt < 1 && reason && reason !== "not-allowed" && reason !== "interrupted" && reason !== "canceled") {
                refreshTtsVoices();
                setTimeout(() => {
                  if (synth.speaking || synth.pending) { try { synth.cancel(); } catch (e) {} }
                  setTimeout(() => speakOnce(attempt + 1), 120);
                }, 200);
              }
            };
            synth.speak(utter);
            // Chrome は speak 直後に paused 状態になることがあるので明示的に再開
            setTimeout(() => { try { synth.resume(); } catch (e) {} }, 150);
          } catch (e) {
            console.warn("speechSynthesis error:", e);
          }
        };

        const active = !!(synth.speaking || synth.pending);
        const inGesture = (Date.now() - ttsLastGestureAt) < 1000;
        if (inGesture && !active && !ttsPriming) {
          // iOS/iPadOS はユーザー操作内の speak を同期的に呼ぶ必要がある
          speakOnce(0);
        } else {
          // アンロック用の空発話はキャンセルしない（iPadOS でアンロックが無効になる）
          if (active && !ttsPriming) { try { synth.cancel(); } catch (e) {} }
          const delay = (active ? 80 : 0) + (ttsPriming ? 120 : 0);
          setTimeout(() => speakOnce(0), delay);
        }
        return true;
      } catch (e) {
        console.warn("speechSynthesis error:", e);
        return false;
      }
    }

    // 古文かどうか（発音記号や読みの持ち方から判定）
    function isKobunWordData(w) {
      if (!w) return false;
      return w.subject === "kobun" || typeof w.num === "number" || currentSubject === "kobun";
    }

    // 古文は「書かれた歴史的仮名遣い」ではなく現代仮名遣いで読ませる
    function kobunSpeechText(text) {
      if (typeof LeapKobunReading !== "undefined") return LeapKobunReading.toModernKana(text);
      return String(text || "");
    }

    // クイズ・詳細シート共通の単語読み上げ。古文は現代仮名遣い＋日本語音声
    function speakQuizWord(word) {
      if (!word) return;
      const text = isKobunWordData(word)
        ? (typeof LeapKobunReading !== "undefined" ? LeapKobunReading.wordSpeechText(word) : String(word.word || ""))
        : String(word.word || "");
      if (!text) return;
      speakEnglish(text, isKobunWordData(word) ? { lang: "ja-JP", rate: 1.0 } : undefined);
    }

    // 単語詳細シートの音声ボタン（明示操作なので読み上げ設定に関係なく再生）
    function speakDetailWord() {
      if (!currentDetailWord) return;
      if (isKobunWordData(currentDetailWord)) {
        speakQuizWord(currentDetailWord);
        return;
      }
      speakEnglish(currentDetailWord.word);
    }

    // 例文クイズの例文読み上げ（回答前は空欄を飛ばして読む）
    function speakQuizExample() {
      const q = quizState.questions && quizState.questions[quizState.currentIndex];
      if (!q || q.type !== "word") return;
      // 複数例文がある場合は全例文をつないで読む（解答後は正文で、解答前は空欄をポーズ挿入）
      const examples = Array.isArray(q.allExamples) && q.allExamples.length > 1 ? q.allExamples : null;
      let text;
      if (examples) {
        text = examples.map(ex => {
          const src = quizState.isAnswered ? (ex.sentence || ex.plain || "") : (ex.prompt || "");
          return src.replace(/\[\s*_{2,}\s*\]/g, "、");
        }).join("。");
      } else {
        text = quizState.isAnswered ? (q.sentenceEn || q.sentence) : q.sentence;
        text = String(text || "").replace(/\[\s*_{2,}\s*\]/g, "、");
      }
      // 古文は例文・現代語訳とも日本語なので ja-JP で読む（本文は現代仮名遣いに直して読む）
      if (currentSubject === "kobun") text = kobunSpeechText(text);
      speakEnglish(text, currentSubject === "kobun" ? { lang: "ja-JP", rate: 1.0 } : undefined);
    }

    // リスニング出題の音声（音声そのものが問題文なので voiceEnabled に関係なく再生する）
    function speakListeningWord() {
      const q = quizState.questions && quizState.questions[quizState.currentIndex];
      const word = q && q.word && q.word.word;
      if (!word) return;
      if (!window.speechSynthesis) {
        showToast("この端末は読み上げに対応していません");
        return;
      }
      speakEnglish(word, { lang: "en-US", rate: 0.9 });
    }

    // スペル入力モード: 入力語を採点する（採点・報酬・記録は handleAnswer に委譲して4択と共通にする）
    // ===== スペル入力の入力補助 =====
    // 出題時に自動フォーカスして、毎問の「入力欄タップ」を省く。
    function focusSpellingInput() {
      const input = document.getElementById("quiz-spelling-input");
      if (!input || input.disabled) return;
      try { input.focus({ preventScroll: true }); }
      catch (e) { try { input.focus(); } catch (e2) {} }
    }

    function submitSpellingAnswer() {
      if (quizState.isAnswered) return;
      const q = quizState.questions && quizState.questions[quizState.currentIndex];
      if (!q || !q.word) return;
      const input = document.getElementById("quiz-spelling-input");
      const typed = String((input && input.value) || "").trim();
      if (!typed) {
        showToast("英単語を入力してください");
        if (input) input.focus();
        return;
      }
      const correctWord = String(q.word.word || "");
      const isCorrect = typed.toLowerCase() === correctWord.toLowerCase();
      if (input) {
        input.disabled = true;
        input.className = "flex-1 min-w-0 px-3 py-3 rounded-xl text-base font-bold border " +
          (isCorrect ? "bg-emerald-50 border-emerald-400 text-emerald-900" : "bg-rose-50 border-rose-400 text-rose-900");
      }
      const submitBtn = document.getElementById("quiz-spelling-submit");
      if (submitBtn) submitBtn.disabled = true;
      // 4択の採点・コイン・EXP・苦手登録・実績は handleAnswer をそのまま使う（ボタン要素は画面外のダミー）
      handleAnswer({ isCorrect: isCorrect }, document.createElement("div"));
      // 答え（見出し語・IPA）を開示
      const wordRow = document.getElementById("quiz-word-row");
      if (wordRow) wordRow.classList.remove("hidden");
      const wordEl = document.getElementById("quiz-word");
      if (wordEl) wordEl.textContent = correctWord;
      applyWordIpa(document.getElementById("quiz-word-ipa"), q.word);
      if (!isCorrect) {
        const feedback = document.getElementById("quiz-answer-feedback");
        if (feedback) {
          feedback.textContent = `あなたの解答: ${typed} ／ 正解: ${correctWord}（${q.word.meaning}）`;
          feedback.classList.remove("hidden");
        }
      }
      if (userData.voiceEnabled) setTimeout(() => { try { speakEnglish(correctWord); } catch (e) {} }, 260);
    }

    // リスニング: 解答後に見出し語と発音記号を開示する
    // 和英4択: 解答後に見出し語と発音記号を開示する（語義は出題時から表示）
    function revealJaToEnAnswer(q) {
      if (!q || !q.word) return;
      const wordRow = document.getElementById("quiz-word-row");
      if (wordRow) wordRow.classList.remove("hidden");
      const wordEl = document.getElementById("quiz-word");
      if (wordEl) wordEl.textContent = q.word.word;
      applyWordIpa(document.getElementById("quiz-word-ipa"), q.word);
      applyPosBadge(document.getElementById("quiz-word-pos"), q.word);
    }

    // リスニング: 解答後に見出し語と発音記号を開示する
    function revealListeningAnswer(q) {
      if (!q || !q.word) return;
      const box = document.getElementById("quiz-listening-box");
      if (box) box.classList.add("hidden");
      const wordRow = document.getElementById("quiz-word-row");
      if (wordRow) wordRow.classList.remove("hidden");
      const wordEl = document.getElementById("quiz-word");
      if (wordEl) wordEl.textContent = q.word.word;
      applyWordIpa(document.getElementById("quiz-word-ipa"), q.word);
    }

    // 単語詳細シートの各例文の読み上げ
    function speakDetailExample(index) {
      const d = currentDetailWord && currentDetailWord.detail;
      const ex = d && d.examples && d.examples[index];
      if (!ex) return;
      const isKobun = currentDetailWord && (currentDetailWord.subject === "kobun" || typeof currentDetailWord.num === "number");
      if (isKobun) {
        speakEnglish(kobunSpeechText(ex.plain || ex.sentence || ""), { lang: "ja-JP", rate: 1.0 });
        return;
      }
      speakEnglish(ex.plain || ex.en || "");
    }

    function speakWord(force) {
      try {
        if (!force && !userData.voiceEnabled) return;
        if (!window.speechSynthesis) {
          if (force) showToast("この端末は読み上げに対応していません");
          return;
        }
        const wordEl = document.getElementById("quiz-word");
        const word = wordEl ? wordEl.textContent.trim() : "";
        if (!word) return;
        if (currentSubject === "kobun") {
          const q = quizState.questions && quizState.questions[quizState.currentIndex];
          speakQuizWord((q && q.word) || currentDetailWord || { word: word });
          return;
        }
        speakEnglish(word, { lang: "en-US", rate: 0.9 });
      } catch (e) {
        console.warn("speechSynthesis error:", e);
      }
    }

    function toggleVoice() {
      userData.voiceEnabled = !userData.voiceEnabled;
      saveUserData();
      refreshVoiceButtons();
      showToast(userData.voiceEnabled ? "🔊 音声読み上げをONにしました" : "🔇 音声読み上げをOFFにしました");
    }

    // ===== ダークモード =====
    const DARK_STORAGE_KEY = "LEAP_DARK_MODE_V1";

    function getDarkMode() {
      const stored = localStorage.getItem(DARK_STORAGE_KEY);
      if (stored !== null) return stored === "dark";
      if (localStorage.getItem("LEAP_DARK_MODE")) return false;
      return false;
    }

    function setDarkMode(dark) {
      localStorage.setItem(DARK_STORAGE_KEY, dark ? "dark" : "light");
    }

    function toggleDarkMode() {
      const isDark = getDarkMode();
      const next = !isDark;
      setDarkMode(next);
      applyDarkMode(next);
      showToast(next ? "🌙 ダークモードに切り替えました" : "☀️ ライトモードに切り替えました");
    }

    function applyDarkMode(dark) {
      const root = document.documentElement;
      if (dark) {
        root.classList.add("dark");
        root.setAttribute("data-theme", "dark");
      } else {
        root.classList.remove("dark");
        root.removeAttribute("data-theme");
      }
      const toggleBtn = document.getElementById("dark-toggle-btn");
      if (toggleBtn) {
        toggleBtn.title = dark ? "ライトモードに切替（☀️）" : "ダークモードに切替（🌙）";
        toggleBtn.innerHTML = dark
          ? '<svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 3v2.25m6.364.386l-1.591 1.591M21 12h-2.25m-.386 6.364l-1.591-1.591M12 18.75V21m-4.773-4.227l-1.591 1.591M5.25 12H3m4.227-4.773l-1.591-1.591M12 8.25a3 3 0 11-6 0 3 3 0 016 0z" /></svg>'
          : '<svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M21.752 15.002A9.718 9.718 0 0118 15.75c-5.385 0-9.75-4.365-9.75-9.75 0-1.33.266-2.597.748-3.752A9.753 9.753 0 003 11.25C3 16.635 7.365 21 12.75 21a9.753 9.753 0 009.002-5.998z" /></svg>';
      }
    }

    function initDarkMode() {
      const dark = getDarkMode();
      applyDarkMode(dark);
    }

    // ===== PWA インストール案内 =====
    const PWA_DISMISS_KEY = "LEAP_PWA_BANNER_DISMISSED_V1";
    let deferredPwaPrompt = null;

    function isPwaStandalone() {
      try {
        if (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) return true;
      } catch (e) {}
      return window.navigator.standalone === true;
    }

    function isIosSafari() {
      const ua = navigator.userAgent || "";
      const iOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      const webkitOnly = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
      return iOS && webkitOnly;
    }

    function pwaBannerDismissed() {
      try { return localStorage.getItem(PWA_DISMISS_KEY) === "1"; } catch (e) { return false; }
    }

    function showPwaBanner() {
      const banner = document.getElementById("pwa-install-banner");
      if (!banner || isPwaStandalone() || pwaBannerDismissed()) return;
      const hint = document.getElementById("pwa-install-hint");
      const btn = document.getElementById("pwa-install-btn");
      if (isIosSafari()) {
        if (hint) hint.textContent = "Safariの共有ボタン →「ホーム画面に追加」でインストールできます。";
        if (btn) btn.classList.add("hidden");
      } else if (!deferredPwaPrompt) {
        if (hint) hint.textContent = "ブラウザのメニューから「アプリをインストール」を選ぶと追加できます。";
        if (btn) btn.classList.add("hidden");
      } else {
        if (hint) hint.textContent = "オフラインでも開けて、起動もワンタップ。";
        if (btn) btn.classList.remove("hidden");
      }
      banner.classList.remove("hidden");
    }

    function dismissPwaBanner() {
      try { localStorage.setItem(PWA_DISMISS_KEY, "1"); } catch (e) {}
      const banner = document.getElementById("pwa-install-banner");
      if (banner) banner.classList.add("hidden");
    }

    async function promptPwaInstall() {
      if (!deferredPwaPrompt) {
        showToast("ブラウザのメニューから「ホーム画面に追加」を選んでください");
        return;
      }
      deferredPwaPrompt.prompt();
      try { await deferredPwaPrompt.userChoice; } catch (e) {}
      deferredPwaPrompt = null;
      dismissPwaBanner();
    }

    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      deferredPwaPrompt = e;
      showPwaBanner();
    });

    window.addEventListener("appinstalled", () => {
      deferredPwaPrompt = null;
      dismissPwaBanner();
      showToast("📲 ホーム画面に追加しました！");
    });


    // ===== アップデート情報 =====
    const UPDATES_SEEN_KEY = "LEAP_UPDATES_SEEN_V1";

    function latestUpdateEntry() {
      return (typeof LEAP_UPDATES !== "undefined" && Array.isArray(LEAP_UPDATES) && LEAP_UPDATES[0]) || null;
    }

    function updatesSeenVersion() {
      try { return localStorage.getItem(UPDATES_SEEN_KEY) || ""; } catch (e) { return ""; }
    }

    function renderUpdatesBadge() {
      const latest = latestUpdateEntry();
      const unseen = !!(latest && latest.version !== updatesSeenVersion());
      ["updates-home-badge", "updates-settings-badge"].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.classList.toggle("hidden", !unseen);
      });
    }

    function formatUpdateDate(value) {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ""));
      if (!m) return String(value || "");
      return `${Number(m[2])}/${Number(m[3])}`;
    }

    function renderUpdatesList() {
      const list = document.getElementById("updates-list");
      if (!list) return;
      const items = (typeof LEAP_UPDATES !== "undefined" && Array.isArray(LEAP_UPDATES)) ? LEAP_UPDATES : [];
      if (!items.length) {
        list.innerHTML = `<p class="text-center text-xs text-slate-400 py-6">更新情報はありません。</p>`;
        return;
      }
      const tagStyles = {
        "新機能": "text-emerald-800 bg-emerald-50 border-emerald-200",
        "改善": "text-sky-800 bg-sky-50 border-sky-200",
        "修正": "text-amber-800 bg-amber-50 border-amber-200",
        "データ": "text-indigo-800 bg-indigo-50 border-indigo-200"
      };
      list.innerHTML = items.map((u, i) => {
        const cls = tagStyles[u.tag] || "text-slate-700 bg-slate-50 border-slate-200";
        return `<article class="border border-slate-200 rounded-2xl p-3.5 space-y-1.5">
          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="text-[9px] font-extrabold border rounded-full px-1.5 py-0.5 ${cls}">${escapeHtml(u.tag || "更新")}</span>
            ${i === 0 ? `<span class="text-[9px] font-extrabold text-rose-700 bg-rose-50 border border-rose-200 rounded-full px-1.5 py-0.5">最新</span>` : ""}
            <span class="text-[10px] font-bold text-slate-500">${escapeHtml(u.version || "")}</span>
            <span class="text-[10px] text-slate-400">${escapeHtml(formatUpdateDate(u.date))}</span>
          </div>
          <h4 class="text-sm font-extrabold text-slate-900 break-words">${escapeHtml(u.title || "")}</h4>
          <ul class="text-[12px] text-slate-600 leading-relaxed space-y-1 list-disc pl-4">${(u.items || []).map((t) => `<li>${escapeHtml(t)}</li>`).join("")}</ul>
        </article>`;
      }).join("");
    }

    function openUpdatesModal() {
      renderUpdatesList();
      const modal = document.getElementById("updates-modal");
      if (!modal) return;
      modal.classList.remove("hidden");
      modal.classList.add("flex");
      const latest = latestUpdateEntry();
      if (latest) { try { localStorage.setItem(UPDATES_SEEN_KEY, latest.version); } catch (e) {} }
      renderUpdatesBadge();
    }

    function closeUpdatesModal() {
      const modal = document.getElementById("updates-modal");
      if (!modal) return;
      modal.classList.add("hidden");
      modal.classList.remove("flex");
    }

    // ===== 管理者向け: 未対応のご意見の通知 =====
    // feedback の SELECT は管理者しか通らない（RLS）ので、非管理者は 0 件＝非表示になる。
    async function renderAdminFeedbackNotice() {
      const wrap = document.getElementById("home-admin-feedback");
      if (!wrap) return;
      const ready = (typeof supabaseClient !== "undefined" && supabaseClient
        && typeof cloudState !== "undefined" && cloudState && cloudState.user);
      if (!ready) {
        wrap.classList.add("hidden");
        wrap.innerHTML = "";
        return;
      }
      try {
        const { data, count, error } = await supabaseClient
          .from("feedback")
          .select("id,body,created_at,status", { count: "exact" })
          .in("status", ["new", "reading"])
          .order("created_at", { ascending: false })
          .limit(5);
        if (error) throw error;
        const rows = Array.isArray(data) ? data : [];
        // 新しく届いた意見があれば、アプリを開いている管理者に知らせる
        checkAdminFeedbackArrival(rows);
        const n = Number(count) || rows.length;
        if (!n) {
          wrap.classList.add("hidden");
          wrap.innerHTML = "";
          return;
        }
        wrap.classList.remove("hidden");
        wrap.innerHTML = `<div class="flex items-start gap-2.5">
          <span class="text-lg shrink-0">📮</span>
          <div class="min-w-0 flex-1">
            <p class="text-[11px] font-extrabold text-indigo-900">未対応のご意見が ${n} 件あります</p>
            <p class="text-[10px] text-indigo-700/80 mt-0.5">管理者のみに表示しています。管理画面の「意見箱」で確認・状態更新できます。</p>
          </div>
          <a href="./admin.html#feedback" class="shrink-0 px-2.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-bold rounded-lg transition">開く</a>
        </div>`;
      } catch (e) {
        wrap.classList.add("hidden");
        wrap.innerHTML = "";
      }
    }

    // 前回の通知位置より新しい意見があれば、トーストとブラウザ通知で知らせる。
    // 管理画面（js/admin.js）と同じ既読キーを共有するので、二重には通知しない。
    const ADMIN_FEEDBACK_SEEN_KEY = "LEAP_ADMIN_FEEDBACK_SEEN_V1";
    function checkAdminFeedbackArrival(rows) {
      try {
        const list = Array.isArray(rows) ? rows : [];
        const latest = list[0];
        if (!latest || !latest.created_at) return;
        const seen = localStorage.getItem(ADMIN_FEEDBACK_SEEN_KEY) || "";
        if (!seen) {
          localStorage.setItem(ADMIN_FEEDBACK_SEEN_KEY, String(latest.created_at));
          return;
        }
        if (String(latest.created_at) <= seen) return;
        const fresh = list.filter(f => f && f.created_at && String(f.created_at) > seen);
        localStorage.setItem(ADMIN_FEEDBACK_SEEN_KEY, String(latest.created_at));
        if (typeof showToast === "function") showToast(`📮 新しいご意見が ${fresh.length} 件届きました`);
        if (typeof LEAP_NOTIFICATION !== "undefined" && LEAP_NOTIFICATION.showNotification) {
          LEAP_NOTIFICATION.showNotification("📮 新しいご意見が届きました", {
            body: String((fresh[0] || {}).body || "").replace(/\s+/g, " ").slice(0, 80) || "管理画面の意見箱で確認できます",
            tag: "leap-admin-feedback",
            data: { url: "./admin.html#feedback", type: "admin-feedback" }
          });
        }
      } catch (e) {}
    }

    // モーダルのEscapeキー閉じる・Tab移動をダイアログ内に保つ
    function initModalKeyboard() {
      document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
          if (typeof closeTopMostModal === "function" && closeTopMostModal()) {
            e.preventDefault();
          }
          return;
        }
        if (e.key !== "Tab") return;
        const dialogs = Array.from(document.querySelectorAll('[role="dialog"]'))
          .filter(el => el && !el.classList.contains("hidden") && el.getClientRects().length > 0);
        if (!dialogs.length) return;
        const confirmEl = document.getElementById("app-confirm");
        const dialog = (confirmEl && dialogs.indexOf(confirmEl) >= 0) ? confirmEl : dialogs[dialogs.length - 1];
        const focusables = Array.from(dialog.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'))
          .filter(el => el.getClientRects().length > 0);
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;
        if (!dialog.contains(active)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        } else if (e.shiftKey && active === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && active === last) {
          e.preventDefault();
          first.focus();
        }
      });
    }

    // 初期化
    window.addEventListener("DOMContentLoaded", () => {
      initDarkMode();
      initModalKeyboard();
      initSpeechSynthesis();
      loadUserData();
      // 表示モード（現代UI / クラシックUI）の復元
      if (typeof initClassicMode === "function") {
        initClassicMode();
        // クラシックUIが保存されていれば、クラシック版ホームで起動する
        if (typeof isClassicUi === "function" && isClassicUi()) navigate("screen-classic-home", { replace: true });
      }
      hydrateLeapDetails();
      loadUiModes();
      initHomeFolds();
      syncDataRangeUi();
      applySubject(getSavedSubject(), { silent: true });
      loadPartSelection();
      loadQuizStatusFilter();
      initScreenHistory();
      loadDictionaryFilter();
      loadDictFilterOpenState();
      checkAndFetchData();
      checkIncomingChallenge();
      checkMockExamLink();
      scheduleLinkedMockExam(0);
      mockCheckReminders();
      mockRefreshHomeBanner();
      renderUpdatesBadge();
      renderAdminFeedbackNotice();
      // タブに戻ってきたときにも管理者向けの未対応件数を取り直す
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") renderAdminFeedbackNotice();
      });
      initAchievements();
      initCloud();
      initCommunityUi();
      checkFriendInviteParam();
      checkRealtimeBattleParam();
      checkAuthErrorParam();
      syncAffixTypeUi();
      updateReaderPreview();
      // 画面タップで次へ進むハンドラ（待機時のみ有効・解答直後の暴発を防止）
      document.getElementById("screen-quiz")?.addEventListener("click", (e) => {
        if (!quizState.waitingNext) return;
        if (Date.now() - (quizState.answeredAt || 0) < NEXT_TAP_GUARD_MS) return;
        if (e.target.closest("button#btn-replay-voice") || e.target.closest("button[onclick*='speak']") || e.target.closest("button[onclick*='abortQuiz']")) return;
        proceedToNextQuestion(e);
      });
      document.getElementById("screen-affix-rush")?.addEventListener("click", (e) => {
        const r = affixRush;
        if (!r || !r.waitingNext) return;
        if (Date.now() - (r.answeredAt || 0) < 350) return;
        if (e.target.closest("button[onclick*='abortAffixRush']")) return;
        proceedToNextAffixRushQuestion(e);
      });
      showPwaBanner();
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.register("./sw.js").then((reg) => {
          reg.update(); // 常に最新のsw.jsをチェック
          reg.onupdatefound = () => {
            const installing = reg.installing;
            if (installing) {
              installing.onstatechange = () => {
                if (installing.state === "installed" && navigator.serviceWorker.controller && typeof showAppUpdateBanner === "function") {
                  // 新しい版が準備できたことを、勝手にリロードせずバナーで知らせる
                  showAppUpdateBanner();
                } else if (installing.state === "installed" && navigator.serviceWorker.controller) {
                  // 新しいバージョンが準備できたら即時反映
                  window.location.reload();
                }
              };
            }
          };
        }).catch(function () {});
      }
    });
