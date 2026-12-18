/* ============================================================
   js/home-view.js - 苦手単語・結果共有・設定・コミュニティ・バックアップ・モーダル制御
   index.html のインラインJSを分割（Phase 4 ⑪）
   ============================================================ */
    // 苦手単語モーダル制御
    function openWeakWordsModal() {
      const modal = document.getElementById("modal-weak-words");
      const listContainer = document.getElementById("modal-weak-words-list");
      if (!modal || !listContainer) return;

      const rvFilter = (typeof getReviewFilter === "function") ? getReviewFilter() : { partIds: [], limit: 20 };
      let items = getSubjectWeakWords();
      if (items.length === 0 && typeof getStatusWeakWords === "function") items = getStatusWeakWords();
      // 苦手の保存レコードは id/word/meaning だけなので、Part は単語データから引く
      const weakPartOf = (w) => { const c = ALL_WORDS.find(x => x.id === Number(w.id)); return Number((c && c.part) || w.part); };
      if (rvFilter.partIds.length) items = items.filter(w => rvFilter.partIds.includes(weakPartOf(w)));
      listContainer.innerHTML = "";

      // Part 絞り込み（忘却曲線の復習を Part 単位にする）
      const dueAll = (typeof getDueWeakWords === "function") ? getDueWeakWords() : [];
      const dueCountFor = (id) => dueAll.filter(w => !id || weakPartOf(w) === id).length;
      const chipRow = document.createElement("div");
      chipRow.className = "flex flex-wrap items-center gap-1.5 pb-1";
      const partDefs = (typeof getAvailableParts === "function" ? getAvailableParts() : []).map(p => ({ id: Number(p.id), label: p.name || ("Part " + p.id) }));
      [{ id: 0, label: "全Part" }].concat(partDefs).forEach(def => {
        const active = def.id ? rvFilter.partIds.includes(def.id) : rvFilter.partIds.length === 0;
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = active
          ? "px-2.5 py-1 rounded-lg text-[11px] font-bold bg-rose-600 text-white"
          : "px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white border border-slate-200 text-slate-600";
        chip.textContent = `${def.label} ${dueCountFor(def.id)}`;
        chip.onclick = () => { if (typeof toggleReviewPart === "function") toggleReviewPart(def.id); };
        chipRow.appendChild(chip);
      });
      const hint = document.createElement("span");
      hint.className = "text-[10px] font-bold text-slate-400 pl-1";
      hint.textContent = `復習は1回${rvFilter.limit}語まで（優先度の高い順）`;
      chipRow.appendChild(hint);
      listContainer.appendChild(chipRow);

      if (items.length === 0) {
        listContainer.insertAdjacentHTML("beforeend", `<div class="text-center py-8 text-slate-400 text-xs">${rvFilter.partIds.length ? "この Part に記録された苦手単語はありません。" : (currentSubject === "kobun" ? "裏世界（古文単語）で記録された苦手単語はまだありません！" : "現在記録されている苦手単語はありません！")}</div>`);
      } else {
        items.forEach(item => {
          const isDue = !item.nextReview || item.nextReview <= getTodayString();
          const row = document.createElement("div");
          row.className = `p-3 rounded-xl border flex items-center justify-between text-xs ${
            isDue ? "bg-rose-50/70 border-rose-200" : "bg-slate-50 border-slate-200"
          }`;
          row.innerHTML = `
            <div class="min-w-0 flex-1 pr-2">
              <div class="font-bold text-slate-900 text-sm flex items-center gap-1.5 flex-wrap">
                <span>${item.word}</span>
                <span class="text-[10px] bg-rose-100 text-rose-700 font-extrabold px-1.5 py-0.2 rounded-full">ミス ${item.count || 1}回</span>
                <span class="text-[10px] bg-amber-100 text-amber-800 font-bold px-1.5 py-0.2 rounded">ステージ ${item.stage || 1}</span>
                ${item.interval ? `<span class="text-[10px] bg-sky-100 text-sky-800 font-bold px-1.5 py-0.2 rounded">間隔 ${item.interval}日</span>` : ""}
                <span class="text-[10px] bg-slate-100 text-slate-600 font-bold px-1.5 py-0.2 rounded">${weakSourceLabel(item.source)}</span>
                ${isDue ? '<span class="text-[10px] bg-rose-600 text-white font-bold px-1.5 py-0.2 rounded">本日復習</span>' : `<span class="text-[10px] text-slate-400">次回: ${item.nextReview}</span>`}
              </div>
              ${(typeof wordIpa === "function" && wordIpa(item)) ? `<div class="text-[11px] text-slate-400 tracking-wide mt-0.5">[${escapeHtml(wordIpa(item))}]</div>` : ""}
              <div class="text-slate-500 mt-0.5 truncate">${item.meaning}</div>
            </div>
            <button type="button" onclick="removeSingleWeakWord(${item.id})" class="text-slate-400 hover:text-rose-600 text-xs px-2 py-1 rounded shrink-0">削除</button>
          `;
listContainer.appendChild(row);
        });
      }

      modal.classList.remove("hidden");
    }

    function closeWeakWordsModal() {
      const modal = document.getElementById("modal-weak-words");
      if (modal) modal.classList.add("hidden");
    }

    function removeSingleWeakWord(id) {
      if (userData.weakWords && userData.weakWords[id]) {
        delete userData.weakWords[id];
        saveUserData();
        openWeakWordsModal();
      }
    }

    async function clearWeakWords() {
      const label = currentSubject === "kobun" ? "裏世界（古文単語）の苦手単語" : "苦手単語データ";
      const ok = await showConfirm({
        title: `${label}をすべて消去しますか？`,
        message: "もう一方のゾーンの記録は残ります。この操作は取り消せません。",
        okText: "消去する",
        cancelText: "キャンセル",
        icon: "🗑️"
      });
      if (ok) {
        const ids = new Set(ALL_WORDS.map(w => w.id));
        Object.keys(userData.weakWords || {}).forEach(id => {
          if (ids.has(Number(id))) delete userData.weakWords[id];
        });
        saveUserData();
        openWeakWordsModal();
        showToast(currentSubject === "kobun" ? "裏世界の苦手単語をリセットしました" : "苦手単語データをリセットしました");
      }
    }

    // 共有用URLの生成（短縮化: 固定ベース + 圧縮した短い引数）
    
    // 安全なUTF-8 Base64エンコード（日本語文字化け・btoa例外完全回避）
    function safeBtoa(str) {
      try {
        return btoa(encodeURIComponent(str).replace(/%([0-9A-F]{2})/g, (match, p1) => String.fromCharCode('0x' + p1)))
          .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      } catch (e) {
        return encodeURIComponent(str);
      }
    }

    function safeAtob(b64) {
      try {
        let normalized = b64.replace(/-/g, "+").replace(/_/g, "/");
        while (normalized.length % 4) normalized += "=";
        const binary = atob(normalized);
        const bytes = Array.prototype.map.call(binary, c => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2)).join('');
        return decodeURIComponent(bytes);
      } catch (e) {
        return decodeURIComponent(b64);
      }
    }

    function generateResultUrl() {
      const endedEarly = !!quizState.isAborted || quizState.endReason === "timeup" || quizState.endReason === "sudden" || quizState.endReason === "examtime";
      const totalQ = endedEarly
        ? Math.max(quizState.answeredCount || 0, 0)
        : (quizState.questions ? quizState.questions.length : 0);
      const accuracy = totalQ > 0 ? Math.round((quizState.correctCount / totalQ) * 100) : 0;
      const data = {
        s: quizState.correctCount,
        t: totalQ,
        a: accuracy,
        c: quizState.maxCombo,
        t2: getFullTitle(),
        rs: examRunning ? 0 : selectedRange.start,
        re: examRunning ? 0 : selectedRange.end,
        rl: examRunning ? examRangeLabel() : selectedRange.label,
        z: currentSubject,
        ex: examRunning ? 1 : 0,
        ep: examRunning ? examPartId : null
      };
      const jsonStr = JSON.stringify(data);
      const b64 = safeBtoa(jsonStr);
      const base = window.location.origin + window.location.pathname;
      return `${base}?r=${b64}`;
    }

    // 共有画像専用カード（#result-share-card）に現在の結果を流し込む
    function buildResultShareCard() {
      const card = document.getElementById("result-share-card");
      if (!card) return null;
      const reason = quizState.endReason || "";
      const endedEarly = !!quizState.isAborted || reason === "timeup" || reason === "sudden" || reason === "examtime";
      const totalQ = endedEarly
        ? Math.max(quizState.answeredCount || 0, 0)
        : (quizState.questions ? quizState.questions.length : 0);
      const accuracy = totalQ > 0 ? Math.round((quizState.correctCount / totalQ) * 100) : 0;
      const isJaToEn = (quizState.style || "") === "ja_to_en";
      const isContext = !isJaToEn && !!(quizState.questions && quizState.questions[0] && quizState.questions[0].type === "word");

      const setText = (id, text) => {
        const el = document.getElementById(id);
        if (el) el.textContent = text;
      };

      setText("shc-kicker", quizState.isAborted ? "QUIZ ABORTED"
        : examRunning ? "EXAM RESULT"
        : reason === "timeup" ? "TIME ATTACK RESULT"
        : reason === "sudden" ? "SUDDEN DEATH RESULT"
        : quizState.style === "ja_to_en" ? "JA→EN RESULT"
        : isContext ? "CONTEXT TEST RESULT"
        : "QUIZ RESULT");
      setText("shc-title", getFullTitle());
      setText("shc-title-note", quizState.isAborted ? "中断時点の記録" : examRunning ? "到達度テストの記録" : "1セットの記録");
      setText("shc-level", `Lv.${userData.level}`);
      setText("shc-player-title", getFullTitle());
      setText("shc-exp", `+${quizState.earnedExp || 0} EXP`);
      setText("shc-rate", String(accuracy));
      setText("shc-rate-small", String(accuracy));
      setText("shc-score", String(quizState.correctCount || 0));
      setText("shc-score-total", `/${totalQ}`);
      setText("shc-combo", String(quizState.maxCombo || 0));
      setText("shc-coins", `+${quizState.earnedCoins || 0} Coin`);

      const avatar = document.getElementById("shc-avatar");
      if (avatar) applyFrameStyle(avatar, userData.equippedFrame, "shc-avatar-tile");

      // 前回比（履歴の先頭は今回の記録なので、2件目＝直前の記録と比べる）
      const history = userData.scoreHistory || [];
      const prev = history.length >= 2 ? history[1] : null;
      const prevAccuracy = prev !== null ? (Number(prev.accuracy) || 0) : null;
      const delta = document.getElementById("shc-delta");
      if (delta) {
        if (prevAccuracy !== null && !quizState.isAborted) {
          const diff = accuracy - prevAccuracy;
          delta.textContent = diff > 0 ? `前回比 +${diff}%` : diff < 0 ? `前回比 ${diff}%` : "前回と同じ";
          delta.className = "shc-delta" + (diff > 0 ? " is-up" : diff < 0 ? " is-down" : "");
        } else {
          delta.className = "shc-delta shc-hidden";
        }
      }

      // 連続学習
      const streak = document.getElementById("shc-streak");
      const showStreak = !quizState.isAborted && (userData.streak || 0) > 0;
      if (streak) {
        streak.classList.toggle("shc-hidden", !showStreak);
        if (showStreak) streak.textContent = `🔥 連続学習 ${userData.streak}日`;
      }

      // 出題範囲・スタイル・日付
      const styleTag = isContext ? "・📝例文"
        : quizState.style === "listening" ? "・🎧音声"
        : quizState.style === "spelling" ? "・🔤スペル"
        : quizState.style === "ja_to_en" ? "・🇯🇵和英"
        : quizState.style === "chunk" ? "・🧩チャンク"
        : "";
      const modeTag = quizGameMode && quizGameMode !== "normal" && GAME_MODES[quizGameMode]
        ? `・${GAME_MODES[quizGameMode].icon}${GAME_MODES[quizGameMode].label}`
        : "";
      const examTag = examRunning && totalQ > 0 ? `・判定${examGradeFor(accuracy).grade}` : "";
      setText("shc-range", `${examRunning ? examRangeLabel() : selectedRange.label}${styleTag}${modeTag}${examTag}`);
      setText("shc-date", getTodayString().replace(/-/g, "."));

      // 間違えた単語（最大6件。残りは件数だけ示す）
      const list = document.getElementById("shc-mistakes");
      const mistakes = quizState.mistakes || [];
      if (list) list.innerHTML = "";
      const wrap = document.getElementById("shc-mistakes-wrap");
      if (wrap) wrap.classList.toggle("shc-hidden", mistakes.length === 0);
      setText("shc-mistakes-count", mistakes.length ? `${mistakes.length} 語` : "");
      const LIMIT = 6;
      mistakes.slice(0, LIMIT).forEach(w => {
        if (!list) return;
        const li = document.createElement("li");
        li.className = "shc-mistake";
        li.innerHTML = `<span class="shc-mistake-word">${escapeHtml(w.word)}<span class="shc-mistake-id">#${w.id}</span></span>`
          + `<span class="shc-mistake-meaning">${escapeHtml(w.meaning || "")}</span>`;
        list.appendChild(li);
      });
      if (mistakes.length > LIMIT && list) {
        const li = document.createElement("li");
        li.className = "shc-mistake shc-mistake-more";
        li.textContent = `ほか ${mistakes.length - LIMIT} 語（苦手データに保存済み）`;
        list.appendChild(li);
      }
      return card;
    }

    // スクリーンショット保存（共有画像専用カードを PNG 化）
    async function captureResultBlob() {
      const card = buildResultShareCard();
      if (!card) return null;

      try {
        if (document.fonts && document.fonts.ready) await document.fonts.ready;
      } catch (e) {}
      const canvas = await html2canvas(card, {
        scale: 2,
        backgroundColor: null,
        logging: false,
        useCORS: true,
        width: 440,
        height: card.offsetHeight,
        windowWidth: 440,
        windowHeight: card.offsetHeight
      });

      return new Promise((resolve) => {
        canvas.toBlob((blob) => resolve(blob), "image/png");
      });
    }

    async function downloadResultImage() {
      showToast("スクリーンショットを生成中...");
      try {
        const blob = await captureResultBlob();
        if (!blob) {
          showToast("結果カードを生成できませんでした");
          return;
        }
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `LEAP_Score_${Date.now()}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        showToast("画像を保存しました！");
      } catch (err) {
        console.error(err);
        showToast("画像の生成に失敗しました");
      }
    }

    // 安全なリンク開放（Web標準・ポップアップブロック完全回避）
    function openSafeLink(targetUrl) {
      try {
        const link = document.createElement("a");
        link.href = targetUrl;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        document.body.appendChild(link);
        link.click();
        setTimeout(() => {
          if (link.parentNode) link.parentNode.removeChild(link);
        }, 100);
      } catch (e) {
        window.open(targetUrl, "_blank");
      }
    }

    // LINE / X / クリップボード共有（例外防止＆フォールバック完備）
    function shareResult(platform) {
      try {
        const resultUrl = generateResultUrl();
        const endedEarly = !!quizState.isAborted || quizState.endReason === "timeup" || quizState.endReason === "sudden" || quizState.endReason === "examtime";
        const totalQ = endedEarly
          ? Math.max(quizState.answeredCount || 0, 0)
          : (quizState.questions ? quizState.questions.length : 10);
        const accuracy = totalQ > 0 ? Math.round((quizState.correctCount / totalQ) * 100) : 0;
        const titleName = getFullTitle();

        const lineMessage = `【LEAP 4択英単語 挑戦状🔥】\n` +
                            `範囲: ${selectedRange.label}\n` +
                            `称号: 【${titleName}】\n` +
                            `成績: ${quizState.correctCount}/${totalQ}問正解 (正答率: ${accuracy}% / 最大コンボ: ${quizState.maxCombo}回)\n\n` +
                            `👇結果カードを見る＆挑戦する！\n` +
                            `${resultUrl}`;

        const xMessage = `【LEAP 4択英単語 挑戦状🔥】\n` +
                         `範囲: ${selectedRange.label} で【${quizState.correctCount}/${totalQ}問正解】(称号: ${titleName}) を記録！\n` +
                         `君はこの記録を超えられるか！？\n`;

        if (platform === "line") {
          const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
          if (isMobile) {
            // モバイルLINEアプリ直接起動スキーム
            const appUrl = `https://line.me/R/msg/text/?${encodeURIComponent(lineMessage)}`;
            window.location.href = appUrl;
          } else {
            const pcUrl = `https://social-plugins.line.me/lineit/share?url=${encodeURIComponent(resultUrl)}&text=${encodeURIComponent(lineMessage)}`;
            openSafeLink(pcUrl);
          }
          showToast("LINE共有を起動しました！");
        } else if (platform === "x") {
          const tweetUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(xMessage)}&url=${encodeURIComponent(resultUrl)}&hashtags=${encodeURIComponent("LEAP,英単語")}`;
          openSafeLink(tweetUrl);
          showToast("X (Twitter) を開きました！");
        } else if (platform === "copy") {
          const textToCopy = lineMessage;
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(textToCopy).then(() => {
              showToast("挑戦状テキストとURLをコピーしました！");
            }).catch(() => {
              fallbackCopy(textToCopy);
            });
          } else {
            fallbackCopy(textToCopy);
          }
        }
      } catch (err) {
        console.error("shareResult error:", err);
        showToast("共有処理でエラーが発生しました");
      }
    }

    // ============================================================
    // 📢 お知らせ / 📮 意見箱（公開側）
    //   - お知らせ: Supabase 未設定時は何も表示しない
    //   - 意見箱: 未ログインでも投稿可（submit_feedback RPC 経由）
    // ============================================================
    const COMMUNITY_SEEN_KEY = "LEAP_ANNOUNCEMENTS_SEEN_V1";
    const COMMUNITY_DRAFT_KEY = "LEAP_FEEDBACK_DRAFT_V1";
    const COMMUNITY_TOKEN_KEY = "LEAP_FEEDBACK_CLIENT_TOKEN_V1";
    const COMMUNITY_CATEGORIES = [
      { id: "opinion", label: "💬 感想" },
      { id: "request", label: "💡 要望" },
      { id: "bug", label: "🐞 不具合" },
      { id: "praise", label: "👏 称賛" },
      { id: "other", label: "📝 その他" }
    ];
    const COMMUNITY_SCREEN_LABELS = {
      "screen-home": "ホーム",
      "screen-select": "出題設定",
      "screen-quiz": "クイズ",
      "screen-result": "結果",
      "screen-shop": "ショップ",
      "screen-friends": "フレンド",
      "screen-social": "アカウント・同期",
      "screen-dictionary": "単語辞典",
      "screen-reference": "参考資料",
      "screen-kobun-reference": "古文まとめ",
      "screen-affix": "語源",
      "screen-affix-rush": "語源ラッシュ",
      "screen-affix-memory": "語源メモリー",
      "screen-reader": "リーダー",
      "screen-exam": "到達度テスト",
      "screen-stats": "学習記録",
      "screen-mock-exam": "全国模試"
    };
    const COMMUNITY_LEVEL_STYLES = {
      info: { label: "お知らせ", cls: "text-sky-800 bg-sky-50 border-sky-200" },
      warning: { label: "重要", cls: "text-amber-800 bg-amber-50 border-amber-200" },
      success: { label: "キャンペーン", cls: "text-emerald-800 bg-emerald-50 border-emerald-200" }
    };

    let communityAnnouncements = [];
    let communitySeen = [];
    let feedbackCategory = "opinion";
    let feedbackRating = 0;
    let feedbackPage = "";
    let feedbackSubmitting = false;

    function readCommunitySeen() {
      try {
        const raw = JSON.parse(localStorage.getItem(COMMUNITY_SEEN_KEY) || "[]");
        return Array.isArray(raw) ? raw.filter((id) => typeof id === "string").slice(0, 100) : [];
      } catch (e) { return []; }
    }

    function formatCommunityDate(value) {
      const d = new Date(value);
      if (isNaN(d.getTime())) return "";
      return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
    }

    async function loadCommunityAnnouncements() {
      if (!supabaseClient) return;
      try {
        const nowIso = new Date().toISOString();
        const { data, error } = await supabaseClient
          .from("announcements")
          .select("id,title,body,level,pinned,published_at")
          // 同じ Supabase を共用する旧サービスは body ではなく content を使うため、body が空の行は表示しない
          .not("body", "is", null)
          .lte("published_at", nowIso)
          .or(`expires_at.is.null,expires_at.gt.${nowIso}`)
          .order("pinned", { ascending: false })
          .order("published_at", { ascending: false })
          .limit(20);
        if (error) throw error;
        communityAnnouncements = Array.isArray(data) ? data : [];
      } catch (err) {
        console.warn("[community] announcements", err);
        communityAnnouncements = [];
      }
      renderCommunityAnnouncements();
    }

    // 本文に「模試」を含むお知らせは、そのまま模試ページへ飛べるようにする
    function announcementAction(a) {
      const text = `${(a && a.title) || ""} ${(a && a.body) || ""}`;
      return /模試|mock/i.test(text) ? "mock" : "";
    }

    function openMockFromAnnouncement() {
      closeAnnouncementsModal();
      navigate("screen-mock-exam");
    }

    function renderCommunityAnnouncements() {
      const wrap = document.getElementById("home-announcements");
      const list = document.getElementById("home-announcements-list");
      const badge = document.getElementById("home-announcements-unread");
      if (!wrap || !list) return;
      if (!communityAnnouncements.length) {
        wrap.classList.add("hidden");
        list.innerHTML = "";
        return;
      }
      wrap.classList.remove("hidden");
      const unread = communityAnnouncements.filter((a) => !communitySeen.includes(a.id)).length;
      if (badge) {
        badge.textContent = `NEW ${unread}`;
        badge.classList.toggle("hidden", unread === 0);
      }
      list.innerHTML = communityAnnouncements.slice(0, 2).map((a) => `
        <div class="flex items-start gap-1.5 rounded-lg px-1 py-0.5 hover:bg-amber-100 transition">
          <span class="text-amber-500 text-[10px] mt-0.5">•</span>
          <button type="button" onclick="openAnnouncementsModal()" class="min-w-0 flex-1 text-left cursor-pointer">
            <span class="block text-[11px] font-bold text-amber-900 truncate">${escapeHtml(a.title)}</span>
            <span class="block text-[9px] text-amber-700/70">${formatCommunityDate(a.published_at)}</span>
          </button>
        </div>`).join("");
    }

    function markCommunityAnnouncementsSeen() {
      const ids = communityAnnouncements.map((a) => a.id);
      communitySeen = Array.from(new Set(ids.concat(communitySeen))).slice(0, 100);
      try { localStorage.setItem(COMMUNITY_SEEN_KEY, JSON.stringify(communitySeen)); } catch (e) {}
      const badge = document.getElementById("home-announcements-unread");
      if (badge) badge.classList.add("hidden");
    }

    function renderAnnouncementsList() {
      const list = document.getElementById("announcements-list");
      if (!list) return;
      if (!communityAnnouncements.length) {
        list.innerHTML = `<p class="text-center text-xs text-slate-400 py-6">お知らせはありません。</p>`;
        return;
      }
      list.innerHTML = communityAnnouncements.map((a) => {
        const meta = COMMUNITY_LEVEL_STYLES[a.level] || COMMUNITY_LEVEL_STYLES.info;
        return `<article class="border border-slate-200 rounded-2xl p-3.5 space-y-1.5">
          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="text-[9px] font-extrabold border rounded-full px-1.5 py-0.5 ${meta.cls}">${meta.label}</span>
            ${a.pinned ? `<span class="text-[9px] font-extrabold text-amber-800 bg-amber-100 border border-amber-200 rounded-full px-1.5 py-0.5">📌</span>` : ""}
            <span class="text-[10px] text-slate-400">${formatCommunityDate(a.published_at)}</span>
          </div>
          <h4 class="text-sm font-extrabold text-slate-900 break-words">${escapeHtml(a.title)}</h4>
          <p class="text-[12px] text-slate-600 leading-relaxed break-words" style="white-space:pre-wrap">${escapeHtml(a.body)}</p>
          ${announcementAction(a) === "mock" ? `<button type="button" onclick="openMockFromAnnouncement()" class="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5 hover:bg-rose-100 transition cursor-pointer">🏫 模試ページを開く</button>` : ""}
        </article>`;
      }).join("");
    }

    function openAnnouncementsModal() {
      renderAnnouncementsList();
      markCommunityAnnouncementsSeen();
      const modal = document.getElementById("announcements-modal");
      if (!modal) return;
      modal.classList.remove("hidden");
      modal.classList.add("flex");
    }

    function closeAnnouncementsModal() {
      const modal = document.getElementById("announcements-modal");
      if (!modal) return;
      modal.classList.add("hidden");
      modal.classList.remove("flex");
    }

    // ----- 意見箱 -----
    function fallbackFeedbackUuid() {
      const hex = () => Math.floor(Math.random() * 16).toString(16);
      let out = "";
      for (let i = 0; i < 36; i++) out += (i === 8 || i === 13 || i === 18 || i === 23) ? "-" : hex();
      return out;
    }

    function feedbackClientToken() {
      const pattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      try {
        let token = localStorage.getItem(COMMUNITY_TOKEN_KEY);
        if (!token || !pattern.test(token)) {
          token = (window.crypto && typeof crypto.randomUUID === "function") ? crypto.randomUUID() : fallbackFeedbackUuid();
          localStorage.setItem(COMMUNITY_TOKEN_KEY, token);
        }
        return token;
      } catch (e) { return fallbackFeedbackUuid(); }
    }

    function readFeedbackDraft() {
      try {
        const draft = JSON.parse(localStorage.getItem(COMMUNITY_DRAFT_KEY) || "null");
        return draft && typeof draft === "object" ? draft : null;
      } catch (e) { return null; }
    }

    function saveFeedbackDraft() {
      const bodyEl = document.getElementById("feedback-body");
      const contactEl = document.getElementById("feedback-contact");
      const draft = {
        category: feedbackCategory,
        body: bodyEl ? String(bodyEl.value || "").slice(0, 2000) : "",
        rating: feedbackRating,
        contact: contactEl ? String(contactEl.value || "").slice(0, 200) : ""
      };
      try {
        if (!draft.body && !draft.contact) localStorage.removeItem(COMMUNITY_DRAFT_KEY);
        else localStorage.setItem(COMMUNITY_DRAFT_KEY, JSON.stringify(draft));
      } catch (e) {}
    }

    function clearFeedbackDraft() {
      try { localStorage.removeItem(COMMUNITY_DRAFT_KEY); } catch (e) {}
    }

    function renderFeedbackCategories() {
      const wrap = document.getElementById("feedback-categories");
      if (!wrap) return;
      wrap.innerHTML = COMMUNITY_CATEGORIES.map((c) => {
        const on = c.id === feedbackCategory;
        return `<button type="button" onclick="setFeedbackCategory('${c.id}')" class="py-2 px-1 text-[10px] font-bold rounded-lg border transition cursor-pointer ${on ? "bg-slate-900 text-white border-slate-900" : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"}">${c.label}</button>`;
      }).join("");
    }

    function renderFeedbackRating() {
      const wrap = document.getElementById("feedback-rating");
      if (!wrap) return;
      wrap.innerHTML = [1, 2, 3, 4, 5].map((n) => `
        <button type="button" onclick="setFeedbackRating(${n})" aria-label="${n}点" class="text-2xl leading-none px-0.5 cursor-pointer ${n <= feedbackRating ? "text-amber-400" : "text-slate-300 hover:text-amber-300"}">★</button>`).join("") +
        `<button type="button" onclick="setFeedbackRating(0)" class="ml-2 text-[10px] font-bold text-slate-400 hover:text-slate-700 cursor-pointer">なし</button>`;
    }

    function updateFeedbackCount() {
      const bodyEl = document.getElementById("feedback-body");
      const count = document.getElementById("feedback-count");
      if (!bodyEl || !count) return;
      count.textContent = `${bodyEl.value.length} / 2000`;
    }

    function setFeedbackCategory(id) {
      if (!COMMUNITY_CATEGORIES.some((c) => c.id === id)) return;
      feedbackCategory = id;
      renderFeedbackCategories();
      saveFeedbackDraft();
    }

    function setFeedbackRating(n) {
      feedbackRating = Math.max(0, Math.min(5, Number(n) || 0));
      renderFeedbackRating();
      saveFeedbackDraft();
    }

    function onFeedbackInput() {
      const errorEl = document.getElementById("feedback-body-error");
      if (errorEl) errorEl.classList.add("hidden");
      updateFeedbackCount();
      saveFeedbackDraft();
    }

    function setFeedbackStatus(text, type) {
      const el = document.getElementById("feedback-status");
      if (!el) return;
      el.textContent = text || "";
      el.classList.toggle("hidden", !text);
      el.classList.remove("bg-rose-50", "text-rose-700", "bg-emerald-50", "text-emerald-700");
      if (type === "error") el.classList.add("bg-rose-50", "text-rose-700");
      else if (type === "ok") el.classList.add("bg-emerald-50", "text-emerald-700");
    }

    function openFeedbackModal(opts) {
      opts = opts || {};
      feedbackPage = opts.page || COMMUNITY_SCREEN_LABELS[currentScreenId()] || "";
      feedbackCategory = "opinion";
      feedbackRating = 0;
      const draft = readFeedbackDraft();
      const bodyEl = document.getElementById("feedback-body");
      const contactEl = document.getElementById("feedback-contact");
      if (bodyEl) bodyEl.value = "";
      if (contactEl) contactEl.value = "";
      if (draft) {
        if (draft.category && COMMUNITY_CATEGORIES.some((c) => c.id === draft.category)) feedbackCategory = draft.category;
        if (bodyEl && draft.body) bodyEl.value = String(draft.body).slice(0, 2000);
        if (contactEl && draft.contact) contactEl.value = String(draft.contact).slice(0, 200);
        if (Number.isFinite(draft.rating)) feedbackRating = Math.max(0, Math.min(5, draft.rating));
      }
      renderFeedbackCategories();
      renderFeedbackRating();
      updateFeedbackCount();
      setFeedbackStatus("");
      const errorEl = document.getElementById("feedback-body-error");
      if (errorEl) errorEl.classList.add("hidden");
      const offline = document.getElementById("feedback-offline");
      if (offline) offline.classList.toggle("hidden", !!supabaseClient);
      const loginNote = document.getElementById("feedback-login-note");
      if (loginNote) loginNote.classList.toggle("hidden", !(cloudState && cloudState.user));
      const hp = document.getElementById("feedback-honeypot");
      if (hp) hp.value = "";
      const modal = document.getElementById("feedback-modal");
      if (!modal) return;
      modal.classList.remove("hidden");
      modal.classList.add("flex");
    }

    function closeFeedbackModal() {
      saveFeedbackDraft();
      const modal = document.getElementById("feedback-modal");
      if (!modal) return;
      modal.classList.add("hidden");
      modal.classList.remove("flex");
    }

    async function submitFeedback() {
      const bodyEl = document.getElementById("feedback-body");
      const contactEl = document.getElementById("feedback-contact");
      const hpEl = document.getElementById("feedback-honeypot");
      const errorEl = document.getElementById("feedback-body-error");
      const body = String(bodyEl ? bodyEl.value : "").trim();
      if (errorEl) errorEl.classList.add("hidden");
      if (!body) {
        if (errorEl) { errorEl.textContent = "本文を入力してください。"; errorEl.classList.remove("hidden"); }
        if (bodyEl) bodyEl.focus();
        return;
      }
      if (body.length > 2000) {
        if (errorEl) { errorEl.textContent = "本文は2000文字までです。"; errorEl.classList.remove("hidden"); }
        return;
      }
      if (!supabaseClient) {
        setFeedbackStatus("接続できないため送信できません。「文面をコピー」をご利用ください。", "error");
        return;
      }
      if (feedbackSubmitting) return;

      feedbackSubmitting = true;
      const btn = document.getElementById("feedback-submit");
      if (btn) { btn.disabled = true; btn.textContent = "送信中…"; }
      try {
        const { data, error } = await supabaseClient.rpc("submit_feedback", {
          p_category: feedbackCategory,
          p_body: body,
          p_rating: feedbackRating || null,
          p_page: feedbackPage || "",
          p_subject: typeof currentSubject === "string" ? currentSubject : "",
          p_contact: contactEl ? String(contactEl.value || "").trim() : "",
          p_client_token: feedbackClientToken(),
          p_honeypot: hpEl ? String(hpEl.value || "") : ""
        });
        if (error) throw error;
        if (!data || data.ok !== true) {
          const code = data && data.error;
          if (code === "rate_limited") throw new Error("送信が集中しています。1時間ほどあけてからもう一度お試しください。");
          if (code === "too_long") throw new Error("本文は2000文字までです。");
          if (code === "empty") throw new Error("本文を入力してください。");
          throw new Error("送信できませんでした。時間をおいてもう一度お試しください。");
        }
        clearFeedbackDraft();
        if (bodyEl) bodyEl.value = "";
        if (contactEl) contactEl.value = "";
        feedbackRating = 0;
        renderFeedbackRating();
        updateFeedbackCount();
        setFeedbackStatus("ありがとうございました！いただいた意見は運営で確認します。", "ok");
        showToast("ご意見を送信しました");
      } catch (err) {
        console.warn("[community] submit feedback", err);
        const raw = String((err && err.message) || "");
        const friendly = /Failed to fetch|NetworkError|Load failed/i.test(raw)
          ? "通信できませんでした。電波の良い場所でもう一度お試しください。"
          : (raw || "送信できませんでした。");
        setFeedbackStatus(friendly, "error");
        saveFeedbackDraft();
      } finally {
        feedbackSubmitting = false;
        if (btn) { btn.disabled = false; btn.textContent = "送信する"; }
      }
    }

    function copyFeedbackText() {
      const bodyEl = document.getElementById("feedback-body");
      const contactEl = document.getElementById("feedback-contact");
      const body = String(bodyEl ? bodyEl.value : "").trim();
      if (!body) {
        setFeedbackStatus("本文を入力するとコピーできます。", "error");
        return;
      }
      const cat = (COMMUNITY_CATEGORIES.find((c) => c.id === feedbackCategory) || {}).label || "ご意見";
      const contact = contactEl ? String(contactEl.value || "").trim() : "";
      const lines = [
        `【LEAP ${cat}】`,
        body,
        "",
        `ページ: ${feedbackPage || "未選択"}`,
        `環境: ${navigator.userAgent}`
      ];
      if (contact) lines.push(`連絡先: ${contact}`);
      const text = lines.join("\n");
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(() => showToast("文面をコピーしました")).catch(() => fallbackCopy(text));
      } else {
        fallbackCopy(text);
      }
    }

    // ----- データの誤り報告（単語詳細・本誌ビュー・結果から）-----
    // 送信は意見箱と同じ submit_feedback RPC。category=bug / page=word:<id> / subject=content:<種別>
    let contentReportContext = null;
    let contentReportType = "meaning";
    let contentReportSubmitting = false;

    function contentReportTarget(wordId) {
      const id = Number(wordId);
      const w = (typeof ALL_WORDS !== "undefined" && Array.isArray(ALL_WORDS))
        ? ALL_WORDS.filter((x) => Number(x.id) === id)[0]
        : null;
      if (!w) return { label: "単語 #" + id };
      const isKobun = (w.subject || "leap") === "kobun";
      const parts = (isKobun && typeof KOBUN_PARTS !== "undefined" && Array.isArray(KOBUN_PARTS)) ? KOBUN_PARTS : [];
      const part = parts.filter((p) => p.id === w.part)[0];
      const num = (isKobun && typeof w.num === "number") ? w.num : w.id;
      const head = (isKobun ? "古文 No." : "No.") + num;
      const tail = part ? "（" + part.name + "）" : (w.part ? "（Part " + w.part + "）" : "");
      return { label: head + " " + (w.word || "") + tail };
    }

    function renderContentReportTypes() {
      const wrap = document.getElementById("content-report-types");
      if (!wrap || typeof LeapContentReport === "undefined") return;
      wrap.innerHTML = LeapContentReport.TYPES.map((t) => {
        const on = t.id === contentReportType;
        return `<button type="button" onclick="setContentReportType('${t.id}')" class="py-2 px-1 text-[11px] font-bold rounded-lg border transition cursor-pointer ${on ? "bg-slate-900 text-white border-slate-900" : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"}">${t.label}</button>`;
      }).join("");
    }

    function setContentReportType(id) {
      if (typeof LeapContentReport === "undefined") return;
      contentReportType = LeapContentReport.typeOf(id).id;
      renderContentReportTypes();
    }

    function setContentReportStatus(text, type) {
      const el = document.getElementById("content-report-status");
      if (!el) return;
      el.textContent = text || "";
      el.classList.toggle("hidden", !text);
      el.classList.remove("bg-rose-50", "text-rose-700", "bg-emerald-50", "text-emerald-700");
      if (type === "error") el.classList.add("bg-rose-50", "text-rose-700");
      else if (type === "ok") el.classList.add("bg-emerald-50", "text-emerald-700");
    }

    function openContentReportById(wordId) {
      if (typeof LeapContentReport === "undefined") return;
      const id = Number(wordId);
      if (!isFinite(id) || id <= 0) return;
      contentReportContext = { wordId: id, label: contentReportTarget(id).label };
      contentReportType = "meaning";
      contentReportSubmitting = false;
      const target = document.getElementById("content-report-target");
      if (target) target.textContent = contentReportContext.label;
      const comment = document.getElementById("content-report-comment");
      if (comment) comment.value = "";
      const offline = document.getElementById("content-report-offline");
      if (offline) offline.classList.toggle("hidden", !!supabaseClient);
      setContentReportStatus("");
      renderContentReportTypes();
      const modal = document.getElementById("content-report-modal");
      if (!modal) return;
      modal.classList.remove("hidden");
      modal.classList.add("flex");
    }

    function openContentReportFromDetail() {
      const modal = document.getElementById("word-detail-modal");
      const id = (modal && modal.dataset) ? Number(modal.dataset.wordId) : 0;
      if (id) openContentReportById(id);
    }

    function closeContentReport() {
      const modal = document.getElementById("content-report-modal");
      if (!modal) return;
      modal.classList.add("hidden");
      modal.classList.remove("flex");
    }

    function contentReportPayload() {
      if (!contentReportContext || typeof LeapContentReport === "undefined") return null;
      const comment = document.getElementById("content-report-comment");
      return LeapContentReport.build({
        wordId: contentReportContext.wordId,
        label: contentReportContext.label,
        type: contentReportType,
        comment: comment ? comment.value : ""
      });
    }

    function copyContentReport() {
      const payload = contentReportPayload();
      if (!payload) return;
      const lines = [payload.body, "", `ページ: ${payload.page}`, `環境: ${navigator.userAgent}`];
      const text = lines.join("\n");
      const done = () => showToast("文面をコピーしました。ご意見箱に貼り付けて送れます");
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text));
      } else {
        fallbackCopy(text);
      }
    }

    async function submitContentReport() {
      const payload = contentReportPayload();
      if (!payload) return;
      if (!supabaseClient) {
        setContentReportStatus("接続できないため送信できません。「コピー」をご利用ください。", "error");
        return;
      }
      if (contentReportSubmitting) return;
      contentReportSubmitting = true;
      const btn = document.getElementById("content-report-submit");
      if (btn) { btn.disabled = true; btn.textContent = "送信中…"; }
      try {
        const { data, error } = await supabaseClient.rpc("submit_feedback", {
          p_category: payload.category,
          p_body: payload.body,
          p_rating: null,
          p_page: payload.page,
          p_subject: payload.subject,
          p_contact: "",
          p_client_token: feedbackClientToken(),
          p_honeypot: ""
        });
        if (error) throw error;
        if (!data || data.ok !== true) {
          const code = data && data.error;
          if (code === "rate_limited") throw new Error("送信が集中しています。しばらくしてからもう一度お試しください。");
          throw new Error("送信できませんでした。時間をおいてもう一度お試しください。");
        }
        setContentReportStatus("報告を送りました。ありがとうございます！", "ok");
        showToast("データの誤りを報告しました");
        const comment = document.getElementById("content-report-comment");
        if (comment) comment.value = "";
        setTimeout(() => { if (contentReportContext) closeContentReport(); }, 900);
      } catch (err) {
        console.warn("[content-report] submit", err);
        const raw = String((err && err.message) || "");
        const friendly = /Failed to fetch|NetworkError|Load failed/i.test(raw)
          ? "通信できませんでした。電波の良い場所でもう一度お試しください。"
          : (raw || "送信できませんでした。");
        setContentReportStatus(friendly, "error");
      } finally {
        contentReportSubmitting = false;
        if (btn) { btn.disabled = false; btn.textContent = "送信する"; }
      }
    }

    function openMockFeedback() {
      const exam = (mockReport && mockReport.exam) || (mockLocalReport && mockLocalReport.exam) || null;
      const title = (exam && exam.title) ? exam.title : "全国一斉模試";
      openFeedbackModal({ page: `模試: ${title}` });
    }

    function initCommunityUi() {
      communitySeen = readCommunitySeen();
      renderFeedbackCategories();
      renderFeedbackRating();
      updateFeedbackCount();
      loadCommunityAnnouncements();
    }

    // ===== 設定・その他シート =====
    function openSettingsModal() {
      const modal = document.getElementById("settings-modal");
      if (!modal) return;
      updateTtsSpeedUI();
      modal.classList.remove("hidden");
      modal.classList.add("flex");
    }
    // ===== 使い方ガイド =====
    function openGuideModal() {
      const modal = document.getElementById("guide-modal");
      if (!modal) return;
      modal.classList.remove("hidden");
      modal.classList.add("flex");
    }
    function closeGuideModal() {
      const modal = document.getElementById("guide-modal");
      if (!modal) return;
      modal.classList.add("hidden");
      modal.classList.remove("flex");
    }

    function closeSettingsModal() {
      const modal = document.getElementById("settings-modal");
      if (!modal) return;
      modal.classList.add("hidden");
      modal.classList.remove("flex");
    }

    // ===== バックアップ（JSON 書き出し／復元） =====
    const LEAP_BACKUP_APP_ID = "LEAP_QUIZ_BACKUP";
    const LEAP_BACKUP_KEY_PREFIX = "LEAP_";

    function leapBackupKeys() {
      const keys = [];
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.indexOf(LEAP_BACKUP_KEY_PREFIX) === 0) keys.push(k);
        }
      } catch (e) {}
      return keys.sort();
    }

    function exportUserDataJSON() {
      const keys = {};
      leapBackupKeys().forEach(k => { keys[k] = localStorage.getItem(k); });
      const payload = {
        app: LEAP_BACKUP_APP_ID,
        appVer: typeof APP_VER !== "undefined" ? APP_VER : "",
        exportedAt: new Date().toISOString(),
        keys: keys
      };
      try {
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `LEAP_backup_${getTodayString().replace(/-/g, "")}_${Date.now()}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        showToast(`📦 ${Object.keys(keys).length} 件のデータを書き出しました`);
      } catch (e) {
        console.error("[backup] export", e);
        showAlert({ title: "書き出せませんでした", message: "この端末ではファイル保存に対応していない可能性があります。", icon: "💾" });
      }
    }

    async function importUserDataJSON(event) {
      const input = event && event.target;
      const file = input && input.files && input.files[0];
      if (!file) return;
      try {
        const data = JSON.parse(await file.text());
        if (!data || data.app !== LEAP_BACKUP_APP_ID || !data.keys || typeof data.keys !== "object") {
          throw new Error("invalid_backup");
        }
        const entries = Object.keys(data.keys).filter(k => /^LEAP_[A-Z0-9_]+$/.test(k));
        if (!entries.length) throw new Error("no_keys");
        const ok = await showConfirm({
          title: "学習データを復元しますか？",
          message: `${entries.length} 件の保存データで、この端末の進捗を上書きします。\n（書き出し日: ${data.exportedAt ? String(data.exportedAt).slice(0, 10) : "不明"}）\n必要なら先に「進捗を書き出す」でバックアップしてください。`,
          okText: "復元する",
          cancelText: "やめる",
          icon: "💾",
          danger: true
        });
        if (!ok) return;
        entries.forEach(k => {
          const v = data.keys[k];
          if (typeof v === "string") localStorage.setItem(k, v);
        });
        showToast("✅ 復元しました。再読み込みします");
        setTimeout(() => window.location.reload(), 900);
      } catch (e) {
        console.warn("[backup] import", e);
        showAlert({
          title: "復元できませんでした",
          message: "このアプリの「進捗を書き出す」で作成した JSON を選んでください（形式が違うか、読み取れませんでした）。",
          icon: "💾"
        });
      } finally {
        if (input) input.value = "";
      }
    }

    // ===== システム診断ビュー =====
    function leapFormatBytes(bytes) {
      const n = Number(bytes) || 0;
      if (n < 1024) return `${n} B`;
      if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
      return `${(n / 1024 / 1024).toFixed(2)} MB`;
    }

    function renderSystemDiagnostics() {
      const body = document.getElementById("system-diag-body");
      if (!body) return;
      let keyCount = 0;
      let bytes = 0;
      let leapKeyCount = 0;
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          const v = localStorage.getItem(k) || "";
          keyCount++;
          bytes += (String(k).length + v.length) * 2;
          if (k && k.indexOf(LEAP_BACKUP_KEY_PREFIX) === 0) leapKeyCount++;
        }
      } catch (e) {}
      const user = cloudState && cloudState.user;
      const cloudText = !CLOUD_ENABLED
        ? "未設定（ローカルのみ）"
        : user
          ? `ログイン中${cloudState.syncing ? "・同期中" : cloudState.lastSyncedAt ? "・同期済み" : ""}`
          : "設定済み・未ログイン";
      const isKobun = currentSubject === "kobun";
      const wordCount = (isKobun ? KOBUN_SOURCE : LEAP_SOURCE || []).length;
      const partLines = (PARTS || []).map(p => {
        const n = (ALL_WORDS || []).filter(w => typeof w.id === "number" && w.id >= p.start && w.id <= p.end).length;
        return `${p.name}: ${n}語${n === 0 ? "（追加予定）" : ""}`;
      }).join(" ／ ");
      const rows = [
        ["アプリ版", typeof APP_VER !== "undefined" ? APP_VER : "-"],
        ["localStorage", `${keyCount} キー（LEAP ${leapKeyCount} 件）・約 ${leapFormatBytes(bytes)}`],
        ["クラウド", cloudText],
        ["対象ゾーン", `${isKobun ? "古文" : "LEAP"}（${wordCount} 語）`],
        ["Part 収録", partLines || "-"]
      ];
      body.innerHTML = rows.map(([label, value]) => `<div class="flex items-start justify-between gap-3 py-1 border-b border-slate-200/60"><span class="font-bold text-slate-500 shrink-0">${escapeHtml(label)}</span><span class="text-right break-all">${escapeHtml(String(value))}</span></div>`).join("")
        + `<div id="diag-sw-caches" class="pt-1 text-slate-400">SW キャッシュ: 確認中…</div>`;
      const setCacheText = (text) => {
        const el = document.getElementById("diag-sw-caches");
        if (el) el.textContent = `SW キャッシュ: ${text}`;
      };
      if (window.caches && caches.keys) {
        caches.keys()
          .then(list => setCacheText(list.length ? list.join(", ") : "なし"))
          .catch(() => setCacheText("取得できません"));
      } else {
        setCacheText("非対応");
      }
    }

    // ===== 自分の詳細（フレンド詳細と同じシートを自分のデータで表示） =====
    function openSelfDetail() {
      const selfProfile = {
        display_name: cloudDisplayName(),
        friend_code: (cloudState.profile && cloudState.profile.friend_code) || "LOCAL",
        equipped_avatar: userData.equippedAvatar,
        equipped_frame: userData.equippedFrame,
        prefix: userData.prefix,
        suffix: userData.suffix,
        quick_stats: buildCloudQuickStats(userData, unlockedAchievements)
      };
      const selfFriend = {
        userId: cloudState.user ? cloudState.user.id : "self",
        profile: selfProfile,
        progress: { user_data: userData, achievements: unlockedAchievements, share_detailed_logs: true }
      };
      cloudState.activeFriendId = null;
      cloudState.viewingSelf = true;
      renderFriendDetail(selfFriend);
      const removeBtn = document.getElementById("friend-detail-remove");
      if (removeBtn) removeBtn.classList.add("hidden");
      const modal = document.getElementById("friend-detail-modal");
      if (modal) { modal.classList.remove("hidden"); modal.classList.add("flex"); }
    }

    // ===== サービス内フレンド共有 =====
    const SHARE_SEEN_KEY = "LEAP_SHARED_RESULTS_SEEN_V1";
    const SHARE_MAX = 20;
    let shareResultSelection = new Set();

    function getSeenShareIds() {
      try {
        const arr = JSON.parse(localStorage.getItem(SHARE_SEEN_KEY) || "[]");
        return Array.isArray(arr) ? arr : [];
      } catch (e) { return []; }
    }

    function markSharesSeen(ids) {
      if (!ids || !ids.length) return;
      try {
        const seen = new Set(getSeenShareIds());
        ids.forEach((id) => seen.add(id));
        localStorage.setItem(SHARE_SEEN_KEY, JSON.stringify(Array.from(seen).slice(-300)));
      } catch (e) {}
    }

    // フレンドの user_progress に入っている共有結果のうち、自分宛てのものを集める
    function collectFriendShares() {
      const mine = cloudState.user ? cloudState.user.id : "";
      if (!mine) return [];
      const rows = [];
      (cloudState.friends || []).forEach((friend) => {
        const data = friend.progress && friend.progress.user_data;
        const list = data && Array.isArray(data.sharedResults) ? data.sharedResults : [];
        list.forEach((entry) => {
          if (!entry || !entry.id) return;
          const to = Array.isArray(entry.to) ? entry.to : [];
          if (to.length && to.indexOf(mine) < 0) return;
          rows.push({ entry, friend });
        });
      });
      rows.sort((x, y) => String(y.entry.at || "").localeCompare(String(x.entry.at || "")));
      return rows;
    }

    function renderShareResultFriendList() {
      const wrap = document.getElementById("share-result-friends");
      if (!wrap) return;
      if (!cloudState.friends.length) {
        wrap.innerHTML = `<p class="text-[11px] text-slate-400 bg-white border border-dashed border-slate-300 rounded-xl p-4 text-center">共有できるフレンドがいません。</p>`;
        return;
      }
      wrap.innerHTML = cloudState.friends.map((f) => {
        const checked = shareResultSelection.has(f.userId);
        return `<label class="flex items-center gap-3 bg-white border ${checked ? "border-emerald-300 ring-1 ring-emerald-200" : "border-slate-200"} rounded-xl px-3 py-2.5 cursor-pointer transition">
          <input type="checkbox" ${checked ? "checked" : ""} onchange="toggleShareResultFriend('${f.userId}', this.checked)" class="w-4 h-4 accent-emerald-600 shrink-0">
          ${friendAvatarHtml(f.profile, "w-9 h-9")}
          <span class="min-w-0 flex-1">
            <span class="block text-xs font-extrabold text-slate-900 truncate">${escapeHtml(friendTitle(f.profile))}</span>
            <span class="block text-[10px] text-slate-400">Lv.${cloudNum(friendQuickStats(f).level) || 1}</span>
          </span>
        </label>`;
      }).join("");
    }

    function openShareResultModal() {
      if (!CLOUD_ENABLED || !cloudState.user) {
        // B5: 未ログイン時は従来のURL挑戦状（一方向共有）にフォールバックする
        showToast("ログインしていないため、URLの挑戦状をコピーします");
        shareResult("copy");
        return;
      }
      const open = () => {
        if (!cloudState.friends.length) {
          showAlert({ title: "フレンドがいません", message: "先にフレンドを追加すると、結果をサービス内で共有できます。", icon: "👥" });
          openFriends("friends");
          return;
        }
        shareResultSelection = new Set(cloudState.friends.map(f => f.userId));
        renderShareResultFriendList();
        const modal = document.getElementById("share-result-modal");
        if (modal) { modal.classList.remove("hidden"); modal.classList.add("flex"); }
      };
      if (!cloudState.friends.length) {
        loadSocialData().then(() => { renderSocial(); open(); }).catch(() => open());
      } else {
        open();
      }
    }

    function closeShareResultModal() {
      const modal = document.getElementById("share-result-modal");
      if (modal) { modal.classList.add("hidden"); modal.classList.remove("flex"); }
    }

    function toggleShareResultFriend(uid, checked) {
      if (checked) shareResultSelection.add(uid);
      else shareResultSelection.delete(uid);
      renderShareResultFriendList();
    }

    async function sendResultShare() {
      const to = Array.from(shareResultSelection);
      if (!to.length) { showToast("共有するフレンドを選んでください"); return; }
      const total = quizState.questions ? quizState.questions.length : 0;
      const accuracy = total > 0 ? Math.round((quizState.correctCount / total) * 100) : 0;
      const entry = {
        id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        at: new Date().toISOString(),
        to,
        subject: currentSubject,
        range: {
          start: examRunning ? 0 : selectedRange.start,
          end: examRunning ? 0 : selectedRange.end,
          label: examRunning ? examRangeLabel() : selectedRange.label
        },
        correct: quizState.correctCount,
        total,
        accuracy,
        combo: quizState.maxCombo,
        score: typeof quizState.score === "number" ? quizState.score : 0,
        title: getFullTitle(),
        exam: examRunning ? { grade: examGradeFor(accuracy).grade, partId: examPartId } : null
      };
      // B5: ログイン中は friend_battles を作成して「同じ問題で対戦・結果返送付き」の挑戦状にする
      // （SQL 未適用や失敗時は従来の共有結果だけが届く）
      const battleByUser = {};
      if (!examRunning && typeof LeapFriendBattles !== "undefined" && supabaseClient && cloudState.user) {
        const ids = (quizState.questions || [])
          .map(q => (q && q.word && isFinite(Number(q.word.id))) ? Number(q.word.id) : null)
          .filter(id => id !== null);
        const times = quizState.answerTimes || {};
        const elapsed = Math.max(1, Object.keys(times).reduce((sum, k) => sum + (Number(times[k]) || 0), 0) || 0);
        if (ids.length) {
          for (const friendId of to) {
            try {
              const payload = LeapFriendBattles.buildCreatePayload(
                cloudState.user.id, friendId, currentSubject, entry.range.label, ids
              );
              const ins = await supabaseClient.from("friend_battles").insert(payload).select().single();
              if (ins && ins.error) continue;
              const row = ins && ins.data;
              if (!row) continue;
              battleByUser[friendId] = row.id;
              const sub = await supabaseClient.rpc("submit_friend_battle_result", {
                p_battle_id: row.id,
                p_score: quizState.correctCount,
                p_elapsed: elapsed
              });
              let finalRow = row;
              if (sub && !sub.error && sub.data) finalRow = Array.isArray(sub.data) ? sub.data[0] : sub.data;
              cloudState.battles = [finalRow, ...(cloudState.battles || [])];
            } catch (e) {}
          }
        }
      }
      if (Object.keys(battleByUser).length) entry.battleByUser = battleByUser;
      if (!Array.isArray(userData.sharedResults)) userData.sharedResults = [];
      userData.sharedResults.unshift(entry);
      if (userData.sharedResults.length > SHARE_MAX) userData.sharedResults = userData.sharedResults.slice(0, SHARE_MAX);
      saveUserData();
      closeShareResultModal();
      const pushed = await cloudPush("share");
      const withBattle = Object.keys(battleByUser).length > 0;
      showToast(withBattle
        ? (pushed ? "⚔️ 同じ問題で対戦できる挑戦状を送りました" : "挑戦状を保存しました。同期されるとフレンドに届きます")
        : (pushed ? "👥 フレンドに結果を共有しました" : "結果を保存しました。同期されるとフレンドに届きます"));
    }

    function renderSharedResults() {
      const wrap = document.getElementById("social-shares-list");
      if (!wrap) return;
      const rows = collectFriendShares();
      if (!rows.length) {
        wrap.innerHTML = `<div class="bg-white border border-dashed border-slate-300 rounded-2xl p-6 text-center"><p class="text-2xl">📥</p><p class="text-xs font-bold text-slate-600 mt-2">共有された結果はまだありません</p><p class="text-[11px] text-slate-400 mt-1">結果画面の「フレンドに共有」から送れます。</p></div>`;
        return;
      }
      wrap.innerHTML = rows.map(({ entry, friend }) => {
        const p = friend.profile || {};
        const subj = entry.subject === "kobun" ? "kobun" : "leap";
        const start = cloudNum(entry.range && entry.range.start);
        const end = cloudNum(entry.range && entry.range.end);
        const isExam = !!(entry.exam && entry.exam.grade);
        const baseLabel = (entry.range && entry.range.label) || `ID: ${start}〜${end}`;
        const label = isExam ? `🎓 到達度テスト ・ ${baseLabel} ・ 判定${entry.exam.grade}` : baseLabel;
        const mine = cloudState.user ? cloudState.user.id : "";
        const battleId = (entry.battleByUser && mine) ? entry.battleByUser[mine] : null;
        const battle = battleId && typeof LeapFriendBattles !== "undefined"
          ? (cloudState.battles || []).map(raw => LeapFriendBattles.normalize(raw)).find(b => String(b.id) === String(battleId))
          : null;
        let actionHtml = `<button type="button" onclick="${isExam ? `startExamChallenge('${subj}', ${entry.exam.partId === null || entry.exam.partId === undefined ? "null" : Number(entry.exam.partId)})` : `startSharedResultChallenge('${subj}', ${start}, ${end})`}" class="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl transition cursor-pointer">${isExam ? "🎓 同じ範囲でテストに挑戦" : "⚔️ 同じ範囲で挑戦する"}</button>`;
        if (battle) {
          const o = LeapFriendBattles.outcomeFor(battle, mine);
          if (LeapFriendBattles.canPlay(battle, mine)) {
            const n = battle.question_ids.length || 10;
            actionHtml = `<button type="button" onclick="startFriendBattle('${escapeHtml(battle.id)}')" class="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl transition cursor-pointer">⚔️ 同じ問題で対戦する（${n}問・結果返送つき）</button>`;
          } else if (o.status === "completed") {
            const resLabel = o.result === "win" ? "🏆 勝利" : o.result === "lose" ? "😢 敗北" : "🤝 引き分け";
            actionHtml = `<div class="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-[11px] font-bold text-slate-700">対戦結果: ${resLabel}（あなた ${o.myScore ?? 0} - ${o.oppScore ?? 0} 相手）</div>`;
          } else if (o.playedMine && !o.playedOpp) {
            actionHtml = `<div class="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-[11px] font-bold text-slate-500">⚔️ 同じ問題で挑戦済みです（相手の結果待ち）</div>`;
          }
        }
        return `<div class="bg-white border border-slate-200 rounded-2xl p-3 shadow-sm space-y-2">
          <div class="flex items-center gap-2">
            ${friendAvatarHtml(p, "w-9 h-9")}
            <div class="min-w-0 flex-1">
              <p class="text-xs font-extrabold text-slate-900 truncate">${escapeHtml(friendTitle(p))} さんの結果</p>
              <p class="text-[10px] text-slate-400 truncate">${escapeHtml(label)} ・ ${formatCloudTime(entry.at)}</p>
            </div>
            <span class="text-[10px] font-bold bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded-full shrink-0">${subj === "kobun" ? "古文" : "LEAP"}${isExam ? " 🎓" : ""}</span>
          </div>
          <div class="grid grid-cols-3 gap-2 text-center">
            <div class="bg-slate-50 border border-slate-100 rounded-xl py-1.5"><p class="text-[9px] text-slate-400 font-bold">スコア</p><p class="text-sm font-extrabold text-slate-900 tabular-nums">${cloudNum(entry.correct)}/${cloudNum(entry.total)}</p></div>
            <div class="bg-slate-50 border border-slate-100 rounded-xl py-1.5"><p class="text-[9px] text-slate-400 font-bold">正答率</p><p class="text-sm font-extrabold text-emerald-700 tabular-nums">${cloudNum(entry.accuracy)}%</p></div>
            <div class="bg-slate-50 border border-slate-100 rounded-xl py-1.5"><p class="text-[9px] text-slate-400 font-bold">最大コンボ</p><p class="text-sm font-extrabold text-amber-600 tabular-nums">${cloudNum(entry.combo)}</p></div>
          </div>
          ${actionHtml}
        </div>`;
      }).join("");
    }

    function startSharedResultChallenge(subject, start, end) {
      const subj = subject === "kobun" ? "kobun" : "leap";
      if (subj !== currentSubject) {
        applySubject(subj, { silent: true });
        loadPartSelection();
      }
      const source = subj === "kobun" ? KOBUN_SOURCE : LEAP_SOURCE;
      const s = Number(start);
      const e = Number(end);
      const pool = source.filter(w => Number(w.id) >= s && Number(w.id) <= e);
      if (!pool.length) { showToast("挑戦できる単語がありません"); return; }
      isDailyMode = false;
      isWeakMode = false;
      selectedRange = { start: s, end: e, label: `フレンドの挑戦状（ID: ${s}〜${e}）` };
      questionLimit = Math.min(pool.length, 10);
      startQuizWithPool(pool, { forceNormalMode: true, forceNormalStyle: true });
    }

    function fallbackCopy(text) {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.left = "-9999px";
        ta.style.top = "0";
        ta.setAttribute("readonly", "");
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        ta.setSelectionRange(0, 99999);
        const successful = document.execCommand("copy");
        document.body.removeChild(ta);
        if (successful) {
          showToast("挑戦状テキストとURLをコピーしました！");
        } else {
          showToast("コピーに失敗しました");
        }
      } catch (e) {
        console.error("fallbackCopy error:", e);
        showToast("コピーに失敗しました");
      }
    }

    // 挑戦状URL受領時の自動復元
    let incomingChallengeRange = null;
    let incomingChallengeExam = null;

    function checkIncomingChallenge() {
      const params = new URLSearchParams(window.location.search);
      // 新形式 ?r=...（短縮）と旧形式 ?res=... の両方に対応
      if (!params.get("r") && !params.get("res")) return;

      const d = parseSharedParam();
      if (!d) return;

      // ゾーン情報（z）があれば、その世界に切り替えてから範囲を復元する
      if (d.z && SUBJECTS[d.z] && d.z !== currentSubject) {
        if (applySubject(d.z, { silent: true })) loadPartSelection();
      }

      const range = getDataIdRange();
      const rs = d.rs || range.start;
      const re = Math.min(d.re || range.end, range.end);
      const rl = d.rl || `ID: ${rs}〜${re}`;

      incomingChallengeRange = {
        start: rs,
        end: re,
        label: rl
      };
      selectedRange = incomingChallengeRange;
      incomingChallengeExam = d.ex ? { partId: (d.ep === null || d.ep === undefined) ? null : Number(d.ep) } : null;

      try {
        const totalQ = d.t || d.tq || 10;
        document.getElementById("result-header-label").textContent = "CHALLENGE FROM FRIEND";
        document.getElementById("result-title-name").textContent = `称号: 【${d.t2 || d.t || "挑戦者"}】`;
        document.getElementById("result-score").innerHTML = `${d.s || 0}/${totalQ}<span class="text-xs font-normal text-slate-500">問</span>`;
        document.getElementById("result-accuracy").innerHTML = `${d.a || 0}<span class="text-xs font-normal text-slate-500">%</span>`;
        document.getElementById("result-combo").innerHTML = `${d.c || 0}<span class="text-xs font-normal text-slate-500">回</span>`;

        const challengeBadge = document.getElementById("result-challenge-badge");
        if (challengeBadge) {
          challengeBadge.textContent = d.ex
            ? `🔥 友達からの挑戦状！🎓 到達度テスト（${rl}）`
            : `🔥 友達からの挑戦状！出題範囲: ${rl}`;
          challengeBadge.classList.remove("hidden");
        }

        // 挑戦画面では結果カードのスコア類のみ表示する
        const mistakesSec = document.getElementById("result-mistakes-section");
        if (mistakesSec) mistakesSec.classList.add("hidden");
        const summarySec = document.getElementById("result-summary-section");
        if (summarySec) summarySec.classList.add("hidden");
        const dailyBadgeEl = document.getElementById("result-daily-badge");
        if (dailyBadgeEl) dailyBadgeEl.classList.add("hidden");
        const historyCmp = document.getElementById("result-history-compare");
        if (historyCmp) historyCmp.classList.add("hidden");
        ["result-player-level", "result-exp-earned"].forEach((id) => {
          const el = document.getElementById(id);
          if (el) el.textContent = "";
        });

        const earnedCoinsBox = document.getElementById("result-earned-coins").parentElement;
        if (earnedCoinsBox) earnedCoinsBox.classList.add("hidden");

        document.getElementById("result-action-buttons").classList.add("hidden");
        document.getElementById("result-challenge-action").classList.remove("hidden");

        navigate("screen-result");
      } catch (err) {
        console.warn("Failed to parse challenge url parameter", err);
      }
    }

    function acceptChallenge() {
      if (incomingChallengeExam) {
        const partId = incomingChallengeExam.partId;
        incomingChallengeExam = null;
        startExamChallenge(currentSubject, partId);
        return;
      }
      if (incomingChallengeRange) selectedRange = incomingChallengeRange;
      isWeakMode = false;
      startQuiz();
    }

    // 共有URL用の短いラウンドトリップ復元（新規）
    function parseSharedParam() {
      const params = new URLSearchParams(window.location.search);
      const resParam = params.get("r");
      if (!resParam) return null;
      try {
        const jsonStr = safeAtob(resParam);
        return JSON.parse(jsonStr);
      } catch (err) {
        console.warn("Failed to parse short shared param", err);
        return null;
      }
    }

    // ユーティリティ
    function shuffleArray(arr) {
      const copy = [...arr];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    }

    let toastHideTimer = null;
    function showToast(msg) {
      const toast = document.getElementById("toast");
      if (!toast) return;
      toast.textContent = msg;
      toast.classList.remove("opacity-0", "pointer-events-none");
      toast.classList.add("opacity-100");
      if (toastHideTimer) clearTimeout(toastHideTimer);
      toastHideTimer = setTimeout(() => {
        toastHideTimer = null;
        toast.classList.remove("opacity-100");
        toast.classList.add("opacity-0", "pointer-events-none");
      }, 2000);
    }
