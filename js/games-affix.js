/* ============================================================
   js/games-affix.js - 語源ラッシュ・接辞神経衰弱・リーダー/読解ビュー
   index.html のインラインJSを分割（Phase 4 ⑪）
   ============================================================ */

    // ============================================================
    // 語源ラッシュ（接頭辞・接尾辞クイズ）
    // ============================================================
    const AFFIX_TYPE_KEY = "LEAP_AFFIX_TYPE_V1";
    let affixType = "prefix";
    let affixTypeLoaded = false;
    let affixRush = null;
    let affixMemory = null;
    let readerState = null;

    function setAffixText(id, text) {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    }

    function getAffixGroups(type) {
      if (typeof AFFIX_DATA === "undefined" || !AFFIX_DATA) return [];
      const list = (type === "suffix" ? AFFIX_DATA.suffixes : AFFIX_DATA.prefixes) || [];
      return list.filter(g => g && Array.isArray(g.roots) && g.roots.length > 0);
    }

    function isPrefixAffix(type) { return type !== "suffix"; }

    // 接辞と語根を組み立てた表示（pre- + dict / read + -able）
    function affixFormula(group, root, type) {
      const aff = group ? group.affix : "";
      return isPrefixAffix(type) ? `${aff} + ${root.root}` : `${root.root} + ${aff}`;
    }

    function ensureAffixStats() {
      if (!userData.affixStats || typeof userData.affixStats !== "object") userData.affixStats = {};
      const st = userData.affixStats;
      if (!st.rushBest || typeof st.rushBest !== "object") st.rushBest = {};
      if (!st.memoryBest || typeof st.memoryBest !== "object") st.memoryBest = {};
      ["prefix", "suffix"].forEach(k => {
        if (typeof st.rushBest[k] !== "number" || !isFinite(st.rushBest[k])) st.rushBest[k] = 0;
        const m = st.memoryBest[k];
        if (!m || typeof m !== "object" || typeof m.moves !== "number" || typeof m.seconds !== "number") {
          st.memoryBest[k] = { moves: 0, seconds: 0 };
        }
      });
      return st;
    }

    function loadAffixType() {
      if (affixTypeLoaded) return;
      affixTypeLoaded = true;
      try {
        const saved = localStorage.getItem(AFFIX_TYPE_KEY);
        if (saved === "prefix" || saved === "suffix") affixType = saved;
      } catch (e) {}
    }

    function openAffixHub() {
      if (typeof currentSubject !== "undefined" && currentSubject === "kobun") {
        if (typeof showToast === "function") showToast("語源ラッシュはLEAP専用です");
        return;
      }
      loadAffixType();
      navigate("screen-affix");
      syncAffixTypeUi();
    }

    function setAffixType(type) {
      affixType = type === "suffix" ? "suffix" : "prefix";
      try { localStorage.setItem(AFFIX_TYPE_KEY, affixType); } catch (e) {}
      syncAffixTypeUi();
    }

    // 同じ接辞の中で、間違えやすい語根を混ぜて4択を作る
    function pickAffixRushQuestion(type) {
      const groups = getAffixGroups(type);
      if (!groups.length) return null;
      const group = groups[Math.floor(Math.random() * groups.length)];
      const target = group.roots[Math.floor(Math.random() * group.roots.length)];
      const pool = [];
      groups.forEach(g => g.roots.forEach(r => {
        if (r.core === target.core) return;
        if (String(r.core).toLowerCase() === String(target.core).toLowerCase()) return;
        pool.push(r);
      }));
      const distractors = [];
      shuffleArray(pool).forEach(r => {
        if (distractors.length >= 3) return;
        if (distractors.some(d => d.core === r.core)) return;
        distractors.push(r);
      });
      return { group, target, options: shuffleArray([target, ...distractors]) };
    }

    function startAffixRush() {
      loadAffixType();
      const groups = getAffixGroups(affixType);
      if (!groups.length) {
        showToast("接辞データが読み込まれていません");
        return;
      }
      stopAffixRushTimer();
      affixRush = {
        type: affixType,
        score: 0,
        correct: 0,
        total: 0,
        combo: 0,
        maxCombo: 0,
        timeLeft: 60,
        ended: false,
        locked: false,
        current: null,
        intervalId: null,
        timeoutIds: []
      };
      const result = document.getElementById("affix-rush-result");
      if (result) result.classList.add("hidden");
      const play = document.getElementById("affix-rush-play");
      if (play) play.classList.remove("hidden");
      const feedback = document.getElementById("affix-rush-feedback");
      if (feedback) feedback.classList.add("hidden");
      setAffixText("affix-rush-sub", `${isPrefixAffix(affixType) ? "接頭辞" : "接尾辞"}の意味から語根を選ぶ60秒チャレンジ`);
      updateAffixRushHud();
      navigate("screen-affix-rush");
      nextAffixRushQuestion();
      affixRush.intervalId = setInterval(tickAffixRush, 100);
    }

    function nextAffixRushQuestion() {
      if (!affixRush || affixRush.ended) return;
      affixRush.locked = false;
      affixRush.waitingNext = false;
      const nextBtn = document.getElementById("affix-rush-next-btn");
      if (nextBtn) nextBtn.classList.add("hidden");
      affixRush.current = pickAffixRushQuestion(affixRush.type);
      renderAffixRushQuestion();
    }

    function renderAffixRushQuestion() {
      const q = affixRush && affixRush.current;
      if (!q) return;
      const type = affixRush.type;
      setAffixText("affix-rush-kind", isPrefixAffix(type) ? "接頭辞" : "接尾辞");
      setAffixText("affix-rush-affix", q.group.affix);
      setAffixText("affix-rush-meaning", `［${q.group.meaning}］`);
      setAffixText("affix-rush-ja", q.target.ja);
      setAffixText("affix-rush-formula", isPrefixAffix(type) ? `[ ${q.group.affix} ] + [ ？ ]` : `[ ？ ] + [ ${q.group.affix} ]`);

      const feedback = document.getElementById("affix-rush-feedback");
      if (feedback) {
        feedback.classList.add("hidden");
        feedback.innerHTML = "";
      }

      const wrap = document.getElementById("affix-rush-options");
      if (!wrap) return;
      wrap.innerHTML = "";
      q.options.forEach(opt => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.dataset.core = opt.core;
        btn.className = "p-3 rounded-xl border border-slate-200 bg-white hover:border-indigo-300 hover:bg-indigo-50/40 active:scale-[0.98] transition text-center cursor-pointer";
        btn.innerHTML = `<span class="block text-base font-extrabold text-slate-900 leading-tight break-words">${escapeHtml(opt.core)}</span>`
          + `<span class="block text-[10px] text-slate-400 mt-1">${escapeHtml(opt.root)}</span>`;
        btn.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          answerAffixRush(opt);
        });
        wrap.appendChild(btn);
      });
    }

    function answerAffixRush(option) {
      const r = affixRush;
      if (!r || r.ended || r.locked || !r.current) return;
      r.locked = true;
      const q = r.current;
      const isCorrect = option.core === q.target.core;
      r.total += 1;

      // 正誤判定・確認中はタイマーを一時停止
      stopAffixRushTimer();

      const wrap = document.getElementById("affix-rush-options");
      if (wrap) {
        Array.from(wrap.querySelectorAll("button")).forEach(btn => {
          const core = btn.dataset.core;
          const opt = q.options.find(o => o.core === core);
          const isTarget = core === q.target.core;
          const isChosen = core === option.core;

          if (isTarget) {
            btn.className = "p-3 rounded-xl border-2 border-emerald-500 bg-emerald-50 text-center cursor-pointer";
          } else if (isChosen) {
            btn.className = "p-3 rounded-xl border-2 border-rose-400 bg-rose-50 text-center cursor-pointer";
          } else {
            btn.className = "p-3 rounded-xl border border-slate-200 bg-slate-50/70 text-center opacity-85 cursor-pointer";
          }

          // 全選択肢（不正解含む）に、完成する単語と日本語訳を表示
          if (opt) {
            btn.innerHTML = `<span class="block text-sm font-extrabold ${isTarget ? 'text-emerald-900' : 'text-slate-800'} leading-tight">${escapeHtml(opt.core)}（${escapeHtml(opt.root)}）</span>`
              + `<span class="block text-xs font-bold ${isTarget ? 'text-emerald-700' : 'text-indigo-600'} mt-1 truncate">➔ ${escapeHtml(opt.word)}</span>`
              + `<span class="block text-[11px] text-slate-500 truncate font-normal">「${escapeHtml(opt.ja)}」</span>`;
          }

          btn.disabled = true; // クールダウン中は無効化
        });
      }

      const feedback = document.getElementById("affix-rush-feedback");
      if (feedback) {
        feedback.classList.remove("hidden");
        feedback.innerHTML = isCorrect
          ? `✅ <span class="font-bold text-emerald-700">${escapeHtml(affixFormula(q.group, q.target, r.type))}</span> = <span class="font-bold">${escapeHtml(q.target.word)}</span>「${escapeHtml(q.target.ja)}」<br><span class="text-[11px] text-slate-500">${escapeHtml(q.group.affix)}［${escapeHtml(q.group.meaning)}］＋ ${escapeHtml(q.target.root)}［${escapeHtml(q.target.core)}］</span>`
          : `❌ 正解は <span class="font-bold text-emerald-700">${escapeHtml(q.target.root)}［${escapeHtml(q.target.core)}］</span>。<br>${escapeHtml(affixFormula(q.group, q.target, r.type))} = ${escapeHtml(q.target.word)}「${escapeHtml(q.target.ja)}」`;
      }

      if (isCorrect) {
        r.correct += 1;
        r.combo += 1;
        r.maxCombo = Math.max(r.maxCombo, r.combo);
        r.score += 10 + Math.min(r.combo - 1, 5) * 2;
        r.timeLeft = Math.min(99, r.timeLeft + 2);
        if (userData.voiceEnabled) speakEnglish(q.target.word);
      } else {
        r.combo = 0;
        r.timeLeft = Math.max(0.1, r.timeLeft - 2);
      }
      updateAffixRushHud();

      // 解答直後はタップで暴発しないようガード（350msのクールダウン）
      r.waitingNext = false;
      r.answeredAt = Date.now();

      setTimeout(() => {
        if (!affixRush || affixRush.ended) return;
        r.waitingNext = true;
        const nextBtn = document.getElementById("affix-rush-next-btn");
        if (nextBtn) {
          nextBtn.classList.remove("hidden");
          try { nextBtn.scrollIntoView({ behavior: "smooth", block: "nearest" }); } catch (e) {}
        }
        if (wrap) {
          Array.from(wrap.querySelectorAll("button")).forEach(btn => {
            btn.disabled = false;
            btn.onclick = (e) => {
              if (e) { e.preventDefault(); e.stopPropagation(); }
              proceedToNextAffixRushQuestion(e);
            };
          });
        }
      }, 350);
    }

    function proceedToNextAffixRushQuestion(e) {
      if (e) {
        if (e.preventDefault) e.preventDefault();
        if (e.stopPropagation) e.stopPropagation();
      }
      const r = affixRush;
      if (!r || r.ended || !r.waitingNext) return;
      if (Date.now() - (r.answeredAt || 0) < 350) return;
      r.waitingNext = false;
      const nextBtn = document.getElementById("affix-rush-next-btn");
      if (nextBtn) nextBtn.classList.add("hidden");
      // 制限時間タイマーを再開
      if (!r.intervalId && r.timeLeft > 0) {
        r.intervalId = setInterval(tickAffixRush, 100);
      }
      nextAffixRushQuestion();
    }

    function updateAffixRushHud() {
      const r = affixRush;
      if (!r) return;
      setAffixText("affix-rush-score", `SCORE ${r.score}`);
      const comboEl = document.getElementById("affix-rush-combo");
      if (comboEl) {
        comboEl.classList.toggle("hidden", r.combo < 2);
        comboEl.textContent = `🔥 ${r.combo} COMBO`;
      }
      setAffixText("affix-rush-time", `⏱️ ${Math.max(0, r.timeLeft).toFixed(1)}s`);
      const bar = document.getElementById("affix-rush-bar");
      if (bar) bar.style.width = `${Math.max(0, Math.min(100, (r.timeLeft / 60) * 100))}%`;
    }

    function tickAffixRush() {
      const r = affixRush;
      if (!r || r.ended) {
        stopAffixRushTimer();
        return;
      }
      r.timeLeft -= 0.1;
      if (r.timeLeft <= 0) {
        r.timeLeft = 0;
        updateAffixRushHud();
        endAffixRush();
        return;
      }
      updateAffixRushHud();
    }

    function stopAffixRushTimer() {
      if (affixRush && affixRush.intervalId) {
        clearInterval(affixRush.intervalId);
        affixRush.intervalId = null;
      }
    }

    function endAffixRush() {
      const r = affixRush;
      if (!r || r.ended) {
        stopAffixRushTimer();
        return;
      }
      r.ended = true;
      stopAffixRushTimer();
      (r.timeoutIds || []).forEach(id => clearTimeout(id));
      r.timeoutIds = [];

      const st = ensureAffixStats();
      const key = r.type;
      const isBest = r.score > (st.rushBest[key] || 0);
      if (isBest) st.rushBest[key] = r.score;
      const coins = Math.floor(r.score / 10) * 2 + (isBest && r.score > 0 ? 10 : 0);
      if (coins > 0) userData.coins += coins;
      saveUserData();

      const play = document.getElementById("affix-rush-play");
      if (play) play.classList.add("hidden");
      const result = document.getElementById("affix-rush-result");
      if (result) result.classList.remove("hidden");
      setAffixText("affix-rush-result-score", String(r.score));
      setAffixText("affix-rush-result-detail", `正解 ${r.correct} / ${r.total}問 ・ 最大コンボ ${r.maxCombo}`);
      setAffixText("affix-rush-result-best", `自己ベスト: ${st.rushBest[key] || 0}${isBest && r.score > 0 ? "（更新！）" : ""}`);
      setAffixText("affix-rush-result-coins", `🪙 獲得コイン: ${coins}`);
      syncAffixTypeUi();
      if (coins > 0) showToast(`語源ラッシュ終了！ 🪙${coins} Coin 獲得`);
      checkAchievements();
    }

    function abortAffixRush() {
      if (affixRush && !affixRush.ended) endAffixRush();
      navigate("screen-affix");
    }

    // ===== 神経衰弱ペアリング =====
    function startAffixMemory(pairs) {
      loadAffixType();
      const groups = getAffixGroups(affixType);
      if (!groups.length) {
        showToast("接辞データが読み込まれていません");
        return;
      }
      const requested = Math.max(2, Math.min(8, Number(pairs) || 6));
      // 1グループは4〜5語根なので、足りない分は他の接辞グループから補充する
      const rootPool = shuffleArray(groups.flatMap(g => g.roots.map(root => ({ root, group: g }))));
      const pickedRoots = rootPool.slice(0, Math.min(requested, rootPool.length));
      const cards = [];
      pickedRoots.forEach(({ root, group: cardGroup }, i) => {
        cards.push({ pairKey: String(i), kind: "root", root, group: cardGroup, flipped: false, matched: false });
        cards.push({ pairKey: String(i), kind: "word", root, group: cardGroup, flipped: false, matched: false });
      });
      stopAffixMemoryTimer();
      affixMemory = {
        type: affixType,
        cards: shuffleArray(cards),
        flipped: [],
        matched: 0,
        totalPairs: pickedRoots.length,
        moves: 0,
        startedAt: Date.now(),
        elapsed: 0,
        ended: false,
        lock: false,
        intervalId: null
      };
      const result = document.getElementById("affix-memory-result");
      if (result) result.classList.add("hidden");
      const matched = document.getElementById("affix-memory-matched");
      if (matched) matched.innerHTML = "";
      setAffixText("affix-memory-sub", `${isPrefixAffix(affixType) ? "接頭辞" : "接尾辞"}グループの語根と完成単語をペアに`);
      renderAffixMemoryBoard();
      updateAffixMemoryHud();
      navigate("screen-affix-memory");
      affixMemory.intervalId = setInterval(() => {
        if (!affixMemory || affixMemory.ended) return;
        affixMemory.elapsed = Math.floor((Date.now() - affixMemory.startedAt) / 1000);
        updateAffixMemoryHud();
      }, 500);
    }

    function renderAffixMemoryBoard() {
      const board = document.getElementById("affix-memory-board");
      if (!board || !affixMemory) return;
      board.innerHTML = "";
      affixMemory.cards.forEach((card, index) => {
        const el = document.createElement("button");
        el.type = "button";
        el.className = "memo-card";
        el.dataset.index = String(index);
        const back = card.kind === "root"
          ? `<span class="text-[11px] font-extrabold text-indigo-700 leading-tight break-all">${escapeHtml(card.root.root)}</span><span class="text-[9px] text-slate-500 leading-tight">［${escapeHtml(card.root.core)}］</span>`
          : `<span class="text-[10px] font-extrabold text-emerald-700 leading-tight break-all">${escapeHtml(card.root.word)}</span><span class="text-[9px] text-slate-500 leading-tight">${escapeHtml(card.root.ja)}</span>`;
        el.innerHTML = `<div class="memo-inner"><div class="memo-face memo-front">?</div><div class="memo-face memo-back">${back}</div></div>`;
        el.addEventListener("click", () => flipAffixMemoryCard(index));
        board.appendChild(el);
      });
    }

    function cardElement(index) {
      return document.querySelector(`#affix-memory-board .memo-card[data-index="${index}"]`);
    }

    function flipAffixMemoryCard(index) {
      const m = affixMemory;
      if (!m || m.ended || m.lock) return;
      const card = m.cards[index];
      if (!card || card.flipped || card.matched) return;
      card.flipped = true;
      const el = cardElement(index);
      if (el) el.classList.add("flipped");
      m.flipped.push(index);
      if (m.flipped.length < 2) return;

      m.moves += 1;
      updateAffixMemoryHud();
      const [a, b] = m.flipped;
      const ca = m.cards[a];
      const cb = m.cards[b];
      if (ca.pairKey === cb.pairKey && ca.kind !== cb.kind) {
        m.flipped = [];
        ca.matched = true;
        cb.matched = true;
        [a, b].forEach(i => {
          const e = cardElement(i);
          if (e) {
            e.classList.remove("flipped");
            e.classList.add("matched");
          }
        });
        m.matched += 1;
        addAffixMemoryMatchedRow(ca.root, ca.group, m.type);
        if (userData.voiceEnabled) speakEnglish(ca.root.word);
        updateAffixMemoryHud();
        if (m.matched >= m.totalPairs) finishAffixMemory();
        return;
      }

      m.lock = true;
      const wrong = [...m.flipped];
      setTimeout(() => {
        if (!affixMemory) return;
        wrong.forEach(i => {
          const c = affixMemory.cards[i];
          if (!c || c.matched) return;
          c.flipped = false;
          const e = cardElement(i);
          if (e) e.classList.remove("flipped");
        });
        affixMemory.flipped = [];
        affixMemory.lock = false;
      }, 760);
    }

    function addAffixMemoryMatchedRow(root, group, type) {
      const list = document.getElementById("affix-memory-matched");
      if (!list) return;
      const row = document.createElement("div");
      row.className = "flex items-center justify-between gap-2 text-[11px] bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5 text-emerald-900";
      row.innerHTML = `<span class="font-extrabold shrink-0">${escapeHtml(affixFormula(group, root, type))}</span>`
        + `<span class="font-bold truncate">${escapeHtml(root.word)}「${escapeHtml(root.ja)}」</span>`;
      list.appendChild(row);
    }

    function formatAffixClock(seconds) {
      const total = Math.max(0, Math.floor(seconds));
      const mm = String(Math.floor(total / 60)).padStart(2, "0");
      const ss = String(total % 60).padStart(2, "0");
      return `${mm}:${ss}`;
    }

    function updateAffixMemoryHud() {
      const m = affixMemory;
      if (!m) return;
      setAffixText("affix-memory-progress", `${m.matched} / ${m.totalPairs} ペア`);
      setAffixText("affix-memory-moves", `手数 ${m.moves}`);
      setAffixText("affix-memory-time", formatAffixClock(m.elapsed));
    }

    function stopAffixMemoryTimer() {
      if (affixMemory && affixMemory.intervalId) {
        clearInterval(affixMemory.intervalId);
        affixMemory.intervalId = null;
      }
    }

    function finishAffixMemory() {
      const m = affixMemory;
      if (!m || m.ended) return;
      m.ended = true;
      stopAffixMemoryTimer();
      m.elapsed = Math.max(1, Math.round((Date.now() - m.startedAt) / 1000));
      updateAffixMemoryHud();

      const st = ensureAffixStats();
      const prev = st.memoryBest[m.type] || { moves: 0, seconds: 0 };
      const isBest = !prev.moves || m.moves < prev.moves || (m.moves === prev.moves && m.elapsed < prev.seconds);
      if (isBest) st.memoryBest[m.type] = { moves: m.moves, seconds: m.elapsed };
      const coins = Math.max(10, 40 + m.totalPairs * 5 - Math.max(0, m.moves - m.totalPairs) * 2);
      userData.coins += coins;
      saveUserData();

      const result = document.getElementById("affix-memory-result");
      if (result) result.classList.remove("hidden");
      setAffixText("affix-memory-result-detail", `手数 ${m.moves} ・ ${formatAffixClock(m.elapsed)}${isBest ? " ・ 自己ベスト更新！" : ""}`);
      setAffixText("affix-memory-result-coins", `🪙 獲得コイン: ${coins}`);
      syncAffixTypeUi();
      showToast(`全ペア完成！ 🪙${coins} Coin 獲得`);
      checkAchievements();
    }

    // ハブ画面の自己ベスト一覧
    function renderAffixBestRows() {
      const wrap = document.getElementById("affix-best-rows");
      if (!wrap) return;
      const st = ensureAffixStats();
      const types = [
        { key: "prefix", label: "接頭辞" },
        { key: "suffix", label: "接尾辞" }
      ];
      wrap.innerHTML = "";
      types.forEach(t => {
        const rush = st.rushBest[t.key] || 0;
        const mem = st.memoryBest[t.key] || { moves: 0, seconds: 0 };
        const memText = mem.moves ? `${mem.moves}手 ・ ${formatAffixClock(mem.seconds)}` : "未挑戦";
        const row = document.createElement("div");
        row.className = "flex items-center justify-between gap-2 border-b border-slate-100 last:border-b-0 py-1";
        row.innerHTML = `<span class="font-bold text-slate-600 shrink-0">${t.label}</span>`
          + `<span class="text-right truncate">⚡ ${rush} ／ 🃏 ${memText}</span>`;
        wrap.appendChild(row);
      });
    }

    function syncAffixTypeUi() {
      loadAffixType();
      const isPrefix = isPrefixAffix(affixType);
      const preBtn = document.getElementById("affix-type-prefix");
      const sufBtn = document.getElementById("affix-type-suffix");
      const active = "flex-1 py-2 text-xs font-bold rounded-lg bg-white shadow-sm text-slate-900 transition-all cursor-pointer";
      const idle = "flex-1 py-2 text-xs font-bold rounded-lg text-slate-500 hover:text-slate-800 transition-all cursor-pointer";
      if (preBtn) preBtn.className = isPrefix ? active : idle;
      if (sufBtn) sufBtn.className = isPrefix ? idle : active;
      const hint = document.getElementById("affix-type-hint");
      if (hint) {
        hint.textContent = isPrefix
          ? "「pre- = 前に」のような接頭辞を固定して出題します。語根のコアイメージを手がかりに語を組み立てましょう。"
          : "「-able = 〜できる」のような接尾辞を固定して出題します。語根のコアイメージから意味を推測しましょう。";
      }
      const st = ensureAffixStats();
      setAffixText("affix-best-badge", `ベスト ${isPrefix ? st.rushBest.prefix : st.rushBest.suffix}`);
      renderAffixBestRows();
    }

    // ============================================================
    // レベル別長文リーダー（LEAP連動・randoku風）
    // 本番用の長文ができたらグローバル READER_PASSAGES を定義すれば
    // 自動生成より優先されます（形式は下の getCuratedReaderPassage を参照）。
    // ============================================================
    const READER_LEVELS = {
      1: { name: "導入", grammar: "中学文法", jaDefault: true, chunk: 1, hint: "1文ずつ区切って、訳を見ながら読みます" },
      2: { name: "標準", grammar: "高校基礎", jaDefault: false, chunk: 3, hint: "3文ずつのかたまりで、訳を隠して読みます" },
      3: { name: "実践", grammar: "高校標準", jaDefault: false, chunk: 99, hint: "通しで読み、返り読みをせずに内容を取ります" }
    };
    const READER_MAX_WORDS = 10;

    function clampReaderNumber(value, min, max) {
      const n = Number(value);
      if (!isFinite(n)) return min;
      return Math.min(max, Math.max(min, Math.round(n)));
    }

    function getReaderBounds() {
      const ids = LEAP_SOURCE.map(w => Number(w.id)).filter(n => isFinite(n) && n > 0);
      if (!ids.length) return { start: 1, end: 2000 };
      return { start: Math.max(1, Math.min(...ids)), end: Math.max(...ids) };
    }

    function getLeapPartForId(id) {
      return LEAP_PARTS.find(p => Number(id) >= p.start && Number(id) <= p.end) || LEAP_PARTS[0];
    }

    function getReaderGrammar(partId) {
      if (partId <= 1) return "中学文法";
      if (partId === 2) return "高校基礎";
      if (partId === 3) return "高校標準";
      return "高校発展";
    }

    function getCuratedReaderPassage(lo, hi) {
      if (typeof READER_PASSAGES === "undefined" || !READER_PASSAGES) return null;
      const list = Array.isArray(READER_PASSAGES) ? READER_PASSAGES : READER_PASSAGES.passages;
      if (!Array.isArray(list)) return null;
      return list.find(p => p && Number(p.start) <= hi && Number(p.end) >= lo && Array.isArray(p.sentences) && p.sentences.length) || null;
    }

    // 例文・断片が混ざるので、本文に使える長さの英文だけ拾う
    function getReaderExamples(word) {
      if (!word || !word.word) return [];
      const out = [];
      const detail = word.detail || (typeof LEAP_WORD_DETAILS !== "undefined" ? LEAP_WORD_DETAILS[word.id] : null);
      const push = (en, ja) => {
        let text = String(en || "").replace(/[【】]/g, "").replace(/\s+/g, " ").trim();
        if (!text) return;
        if (text.length < 12 || text.length > 170) return;
        if (/[×※]/.test(text)) return;
        if (!/[A-Za-z]/.test(text)) return;
        if (/^[a-z]/.test(text)) text = text.charAt(0).toUpperCase() + text.slice(1);
        if (!/[.!?]$/.test(text)) text += ".";
        out.push({ en: text, ja: String(ja || "").trim() });
      };
      if (detail && Array.isArray(detail.examples)) {
        detail.examples.forEach(ex => push(ex.plain || ex.en, ex.ja));
      }
      if (!out.length) {
        const ex = (typeof LEAP_EXAMPLE_DATA !== "undefined") ? LEAP_EXAMPLE_DATA[word.id] : null;
        if (ex) push(ex.en, ex.ja);
      }
      return out;
    }

    function buildReaderForms(word) {
      const w = String(word || "").toLowerCase().trim();
      if (!w) return [];
      const set = new Set([w]);
      const add = s => { if (s && s.length > 1) set.add(s); };
      add(w + "s");
      add(w + "es");
      add(w + "ed");
      add(w + "d");
      add(w + "ing");
      if (/e$/.test(w)) {
        add(w.slice(0, -1) + "ing");
        add(w.slice(0, -1) + "ed");
      }
      if (/y$/.test(w)) {
        add(w.slice(0, -1) + "ies");
        add(w.slice(0, -1) + "ied");
      }
      return Array.from(set);
    }

    function escapeRegexReader(text) {
      return String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    }

    // 対象語をまとめて1パスでハイライト（単語中の "word" を属性内で誤置換しないため）
    function highlightReaderSentence(text, targets) {
      const escaped = escapeHtml(text);
      if (!Array.isArray(targets) || !targets.length) return escaped;
      const formMap = new Map();
      targets.forEach(t => {
        (t.forms || []).forEach(f => {
          const key = String(f).toLowerCase();
          if (!formMap.has(key)) formMap.set(key, t);
        });
      });
      const forms = Array.from(formMap.keys()).sort((a, b) => b.length - a.length);
      if (!forms.length) return escaped;
      const pattern = new RegExp("\\b(" + forms.map(escapeRegexReader).join("|") + ")\\b", "gi");
      return escaped.replace(pattern, m => {
        const target = formMap.get(String(m).toLowerCase());
        if (!target) return m;
        return `<span class="reader-target" onclick="openReaderWord(${Number(target.id)})">${m}</span>`;
      });
    }

    function addReaderSlashes(text) {
      return String(text || "")
        .replace(/,\s*/g, " ／ ")
        .replace(/\s+(and|but|because|although|though|while|when|if|that|which|who|whose|where|so)\s+/gi, " ／ $1 ")
        .replace(/\s+/g, " ")
        .trim();
    }

    function openReader() {
      navigate("screen-reader");
      renderReaderPartChips();
      updateReaderPreview();
    }

    function renderReaderPartChips() {
      const wrap = document.getElementById("reader-part-chips");
      if (!wrap) return;
      wrap.innerHTML = "";
      const startEl = document.getElementById("reader-start");
      const endEl = document.getElementById("reader-end");
      const lo = startEl ? Number(startEl.value) : 1;
      const hi = endEl ? Number(endEl.value) : 100;
      LEAP_PARTS.forEach(part => {
        const isActive = Number(lo) === part.start && Number(hi) === part.end;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "px-2.5 py-1 text-[11px] font-bold rounded-lg border transition cursor-pointer " +
          (isActive
            ? "bg-sky-600 border-sky-600 text-white shadow-sm"
            : "bg-white border-slate-200 text-slate-600 hover:border-sky-300 hover:text-sky-700");
        btn.textContent = part.name;
        btn.addEventListener("click", () => {
          const b = getReaderBounds();
          const startInput = document.getElementById("reader-start");
          const endInput = document.getElementById("reader-end");
          if (startInput) startInput.value = String(clampReaderNumber(part.start, b.start, b.end));
          if (endInput) endInput.value = String(clampReaderNumber(part.end, b.start, b.end));
          updateReaderPreview();
        });
        wrap.appendChild(btn);
      });
    }

    function updateReaderPreview() {
      const startEl = document.getElementById("reader-start");
      const endEl = document.getElementById("reader-end");
      const preview = document.getElementById("reader-preview");
      const badge = document.getElementById("reader-band-badge");
      if (!startEl || !endEl) return;
      const bounds = getReaderBounds();
      const start = clampReaderNumber(startEl.value, bounds.start, bounds.end);
      const end = clampReaderNumber(endEl.value, bounds.start, bounds.end);
      const lo = Math.min(start, end);
      const hi = Math.max(start, end);
      const words = LEAP_SOURCE.filter(w => Number(w.id) >= lo && Number(w.id) <= hi && w.word);
      const withExamples = words.filter(w => getReaderExamples(w).length > 0);
      if (badge) {
        const part = getLeapPartForId(Math.round((lo + hi) / 2));
        badge.textContent = `Part ${part.id} ・ ${getReaderGrammar(part.id)}`;
      }
      if (preview) {
        preview.textContent = `この範囲に ${words.length} 語（うち例文あり ${withExamples.length} 語）。最大${READER_MAX_WORDS}語を選んで本文を組み立てます。`;
      }
    }

    function buildReader() {
      const startEl = document.getElementById("reader-start");
      const endEl = document.getElementById("reader-end");
      if (!startEl || !endEl || !LEAP_SOURCE.length) {
        showToast("単語データが読み込まれていません");
        return;
      }
      const bounds = getReaderBounds();
      const lo = Math.min(clampReaderNumber(startEl.value, bounds.start, bounds.end), clampReaderNumber(endEl.value, bounds.start, bounds.end));
      const hi = Math.max(clampReaderNumber(startEl.value, bounds.start, bounds.end), clampReaderNumber(endEl.value, bounds.start, bounds.end));
      const words = LEAP_SOURCE.filter(w => Number(w.id) >= lo && Number(w.id) <= hi && w.word);
      if (!words.length) {
        showToast("この範囲に単語がありません");
        return;
      }
      const withExamples = words.filter(w => getReaderExamples(w).length > 0);
      const pool = withExamples.length >= 3 ? withExamples : words;
      const picks = shuffleArray(pool).slice(0, READER_MAX_WORDS).sort((a, b) => Number(a.id) - Number(b.id));
      const level = readerState ? readerState.level : 1;

      const curated = getCuratedReaderPassage(lo, hi);
      let sentences = [];
      let targets = [];
      if (curated) {
        sentences = curated.sentences.map(s => ({
          en: String(s.en || "").trim(),
          ja: String(s.ja || "").trim(),
          id: Number(s.id) || 0
        })).filter(s => s.en);
        const ids = curated.targets && curated.targets.length ? curated.targets : sentences.map(s => s.id);
        targets = ids.map(id => {
          const w = LEAP_SOURCE.find(x => Number(x.id) === Number(id));
          if (!w) return null;
          return { id: w.id, word: w.word, ja: w.meaning || "", forms: buildReaderForms(w.word) };
        }).filter(Boolean);
      } else {
        picks.forEach(w => {
          const exs = getReaderExamples(w);
          const ex = exs.length ? exs[Math.floor(Math.random() * exs.length)] : { en: `${w.word}.`, ja: "" };
          sentences.push({ en: ex.en, ja: ex.ja, id: Number(w.id) });
        });
        targets = picks.map(w => ({ id: w.id, word: w.word, ja: w.meaning || "", forms: buildReaderForms(w.word) }));
      }

      readerState = {
        start: lo,
        end: hi,
        level,
        showJa: READER_LEVELS[level].jaDefault,
        slash: false,
        sentences,
        targets,
        curated: !!curated,
        title: curated && curated.title ? curated.title : `LEAP No.${lo}–${hi} の${targets.length}語で読む`
      };

      const passage = document.getElementById("reader-passage");
      if (passage) passage.classList.remove("hidden");
      renderReader();
      userData.readerRuns = (Number(userData.readerRuns) || 0) + 1;
      saveUserData();
      showToast(`No.${lo}〜${hi} から ${sentences.length} 文の本文を作成しました`);
    }

    function renderReader() {
      const st = readerState;
      if (!st) return;
      const level = READER_LEVELS[st.level] || READER_LEVELS[1];
      const body = document.getElementById("reader-body");
      if (!body) return;

      setAffixText("reader-passage-title", st.title);
      setAffixText("reader-range-label", `LEAP No.${st.start}〜${st.end} ・ ${st.targets.length}語 ・ Lv.${st.level} ${level.name}`);
      setAffixText("reader-grammar-badge", level.grammar);
      const part = getLeapPartForId(Math.round((st.start + st.end) / 2));
      setAffixText("reader-band-badge", `Part ${part.id} ・ ${getReaderGrammar(part.id)}`);
      syncReaderLevelUi();

      body.innerHTML = "";
      const note = document.createElement("p");
      note.className = "text-[10px] font-bold text-sky-900 bg-sky-50 border border-sky-200 rounded-lg px-2.5 py-1.5 leading-relaxed";
      note.textContent = st.curated
        ? "配布済みの専用本文を表示しています。"
        : "COMING SOON：専用本文の準備中です。現在はLEAP例文をつないだ自動生成本文です。";
      body.appendChild(note);

      const chunks = [];
      for (let i = 0; i < st.sentences.length; i += level.chunk) {
        chunks.push(st.sentences.slice(i, i + level.chunk));
      }
      chunks.forEach(chunk => {
        const para = document.createElement("p");
        para.className = "reader-sentence text-sm text-slate-800";
        chunk.forEach((s, i) => {
          const line = document.createElement("span");
          line.className = "block mb-2 last:mb-0";
          const en = st.slash ? addReaderSlashes(s.en) : s.en;
          const jaHtml = st.showJa && s.ja ? `<span class="reader-ja">${escapeHtml(s.ja)}</span>` : "";
          line.innerHTML = `<span class="reader-en">${highlightReaderSentence(en, st.targets)}</span>${jaHtml}`;
          para.appendChild(line);
        });
        body.appendChild(para);
      });

      renderReaderWordRows();
      syncReaderToggleUi();
    }

    function renderReaderWordRows() {
      const rows = document.getElementById("reader-word-rows");
      if (!rows || !readerState) return;
      rows.innerHTML = "";
      readerState.targets.forEach(t => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "text-left p-2 rounded-lg border border-slate-200 bg-slate-50 hover:border-sky-300 hover:bg-sky-50/60 transition cursor-pointer";
        btn.innerHTML = `<span class="block text-[9px] font-bold text-slate-400">No.${Number(t.id)}</span>`
          + `<span class="block text-xs font-extrabold text-slate-900 truncate">${escapeHtml(t.word)}</span>`
          + `<span class="block text-[10px] text-slate-500 truncate">${escapeHtml(t.ja || "")}</span>`;
        btn.addEventListener("click", () => openReaderWord(t.id));
        rows.appendChild(btn);
      });
    }

    function syncReaderLevelUi() {
      if (!readerState) return;
      const active = "flex-1 py-1.5 text-[11px] font-bold rounded-lg bg-white shadow-sm text-slate-900 transition-all cursor-pointer";
      const idle = "flex-1 py-1.5 text-[11px] font-bold rounded-lg text-slate-500 hover:text-slate-800 transition-all cursor-pointer";
      [1, 2, 3].forEach(lv => {
        const el = document.getElementById(`reader-lv-${lv}`);
        if (el) el.className = readerState.level === lv ? active : idle;
      });
    }

    function syncReaderToggleUi() {
      if (!readerState) return;
      const jaBtn = document.getElementById("reader-ja-btn");
      if (jaBtn) {
        jaBtn.className = "px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition cursor-pointer " +
          (readerState.showJa
            ? "bg-emerald-600 border-emerald-600 text-white"
            : "bg-white border-slate-300 text-slate-600 hover:bg-slate-100");
        jaBtn.textContent = readerState.showJa ? "🇯🇵 日本語訳 ON" : "🇯🇵 日本語訳 OFF";
      }
      const slashBtn = document.getElementById("reader-slash-btn");
      if (slashBtn) {
        slashBtn.className = "px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition cursor-pointer " +
          (readerState.slash
            ? "bg-indigo-600 border-indigo-600 text-white"
            : "bg-white border-slate-300 text-slate-600 hover:bg-slate-100");
        slashBtn.textContent = readerState.slash ? "／ スラッシュ ON" : "／ スラッシュ";
      }
    }

    function setReaderLevel(level) {
      const lv = level === 2 ? 2 : level === 3 ? 3 : 1;
      if (!readerState) {
        updateReaderPreview();
        return;
      }
      readerState.level = lv;
      readerState.showJa = READER_LEVELS[lv].jaDefault;
      renderReader();
    }

    function toggleReaderJa() {
      if (!readerState) return;
      readerState.showJa = !readerState.showJa;
      renderReader();
    }

    function toggleReaderSlash() {
      if (!readerState) return;
      readerState.slash = !readerState.slash;
      renderReader();
    }

    function speakReaderPassage() {
      if (!readerState || !readerState.sentences.length) return;
      speakEnglish(readerState.sentences.map(s => s.en).join(" "));
    }

    function openReaderWord(wordId) {
      const id = Number(wordId);
      const w = LEAP_SOURCE.find(x => Number(x.id) === id) || ALL_WORDS.find(x => Number(x.id) === id);
      const modal = document.getElementById("reader-word-modal");
      if (!w || !modal) return;
      const part = getLeapPartForId(id);
      setAffixText("reader-word-meta", `LEAP No.${id} ・ Part ${part.id}`);
      setAffixText("reader-word-title", w.word);
      setAffixText("reader-word-meaning", w.meaning || "意味データは未登録です");
      const speakBtn = document.getElementById("reader-word-speak");
      if (speakBtn) speakBtn.onclick = () => speakEnglish(w.word);
      const detailBtn = document.getElementById("reader-word-detail");
      if (detailBtn) detailBtn.onclick = () => { closeReaderWord(); openWordDetail(id); };
      modal.classList.remove("hidden");
      modal.classList.add("flex");
      if (userData.voiceEnabled) speakEnglish(w.word);
    }

    function closeReaderWord(event) {
      if (event && event.target && event.target !== event.currentTarget) return;
      const modal = document.getElementById("reader-word-modal");
      if (!modal) return;
      modal.classList.add("hidden");
      modal.classList.remove("flex");
    }

