/* ============================================================
   単語辞典：本誌ビュー（LEAP 本誌／古文単語330 の見開き風）
   ------------------------------------------------------------
   ・「見開き1組＝1ページ」として扱い、紙面ページ（pageIndex）で位置を覚える
   ・768px 以上は見開き（左4語＋右4語）、未満は片面（4語）
   ・ページめくりは短いスライド＋フェードのみ（演出OFF/reduced-motion では即時）
   ============================================================ */
(function (root) {
  const MIN_SWIPE = 45;
  const PER_PAGE = 4;
  const FLIP_MS = 160;
  const POS_KEY = "LEAP_DICT_BOOK_POS_V1";
  const KOBUN_POS_KEY = "LEAP_KOBUN_DICT_BOOK_POS_V1";
  let list = [];
  let pageIndex = 0; // 紙面ページ（0 始まり・1ページ=4語）
  let currentId = null;
  let busy = false;
  let touchX = null;
  let flipTimer = null;
  let listening = false;
  let zone = "leap";

  function isWide() {
    try {
      return window.matchMedia("(min-width: 768px)").matches;
    } catch (e) {
      return (window.innerWidth || 0) >= 768;
    }
  }

  // 演出OFF（設定）と OS の reduced-motion ではアニメーションしない
  function motionOff() {
    try {
      const html = document.documentElement;
      if (html && html.classList.contains("leap-motion-off")) return true;
      return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    } catch (e) {
      return false;
    }
  }

  function isKobunWord(w) {
    if (!w) return zone === "kobun";
    return w.subject === "kobun" || typeof w.num === "number" || zone === "kobun";
  }

  function allWords() {
    const words = (typeof ALL_WORDS !== "undefined" && Array.isArray(ALL_WORDS)) ? ALL_WORDS : [];
    return words.slice().sort((a, b) => a.id - b.id);
  }

  function detailOf(w) {
    if (!w) return null;
    if (isKobunWord(w)) {
      if (typeof KOBUN_WORD_DETAILS !== "undefined" && KOBUN_WORD_DETAILS) {
        const d = KOBUN_WORD_DETAILS[String(w.id)] || KOBUN_WORD_DETAILS[w.id];
        if (d) return d;
      }
      return w.detail || null;
    }
    if (typeof LEAP_WORD_DETAILS === "undefined" || !LEAP_WORD_DETAILS) return null;
    return LEAP_WORD_DETAILS[String(w.id)] || LEAP_WORD_DETAILS[w.id] || null;
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  }

  function partsOfZone() {
    const parts = (typeof PARTS !== "undefined" && Array.isArray(PARTS)) ? PARTS : [];
    return parts;
  }

  function partOf(w) {
    const parts = partsOfZone();
    return parts.find((p) => w.id >= p.start && w.id <= p.end) || parts.find((p) => p.id === w.part) || null;
  }

  function partName(p) {
    if (!p) return "";
    if (zone === "kobun") return p.name || "";
    return p.desc ? (p.name + " ・ " + p.desc) : p.name;
  }

  function partTabLabel(p) {
    if (!p) return "";
    if (zone === "kobun") {
      const m = String(p.name || "").match(/^\d+章/);
      return m ? m[0] : ("第" + (p.id - 100) + "章");
    }
    return "Part " + p.id;
  }

  const POS_JA = { v: "動詞", vi: "自動詞", vt: "他動詞", n: "名詞", adj: "形容詞", adv: "副詞", prep: "前置詞", conj: "接続詞" };
  function posJa(w, d) {
    const tags = (d && Array.isArray(d.posTags)) ? d.posTags : [];
    const ja = tags.map((t) => POS_JA[t]).filter(Boolean);
    if (ja.length) return ja.join("・");
    const senses = (d && Array.isArray(d.senses)) ? d.senses : [];
    return senses.map((s) => POS_JA[s.tag] || s.tag).filter(Boolean).join("・");
  }

  function markSenseNumbers(text) {
    return esc(text).replace(/([①-⑳])/g, '<span class="db-sense-num">$1</span>');
  }

  function renderKobunEntry(w, d, isCurrent) {
    const rawNum = (w.num != null ? w.num : w.id);
    const num = String(rawNum).padStart(3, "0");
    const reading = w.reading || w.yomi || "";
    const kanji = (d && d.kanji) ? d.kanji : "";
    const posLine = [d && d.pos ? d.pos : "", d && d.form ? d.form : ""].filter(Boolean).join("・");
    const freq = Math.max(1, Math.min(3, Number(d && d.frequency) || 1));
    const stars = "★".repeat(freq);
    const sealTone = "db-kobun-seal--" + ((Number(rawNum) || 0) % 3);
    const senses = (d && Array.isArray(d.senses) && d.senses.length)
      ? d.senses
      : [{ mark: "", text: w.meaning || "" }];
    const senseHtml = senses.map((s) => {
      const mark = s.mark ? ('<span class="db-sense-num">' + esc(s.mark) + '</span>') : "";
      return '<p class="db-sense">' + mark + esc(s.text || "") + '</p>';
    }).join("");
    const notes = [];
    if (d && d.core) notes.push({ label: "コア", text: d.core });
    if (d && Array.isArray(d.notes)) {
      d.notes.forEach((n) => {
        if (typeof n === "string") notes.push({ label: "", text: n });
        else if (n) notes.push({ label: n.label || "", text: n.text || "" });
      });
    }
    const noteHtml = notes.map((n) =>
      '<p class="db-note">' + (n.label ? '<b>' + esc(n.label) + '：</b>' : "") + esc(n.text) + '</p>'
    ).join("");
    const examples = (d && Array.isArray(d.examples) && d.examples.length) ? d.examples : [];
    const exHtml = examples.length
      ? examples.map((ex, i) => {
          const sent = esc(ex.sentence || ex.plain || "").replace(/【(.+?)】/g, '<b class="db-hl">$1</b>');
          const ja = ex.ja ? ('<p class="db-ja">' + esc(ex.ja) + (ex.source ? '<span class="db-source">（' + esc(ex.source) + '）</span>' : "") + '</p>') : "";
          const note = ex.note ? ('<p class="db-ja db-kobun-exnote">' + esc(ex.note) + '</p>') : "";
          const mark = ex.mark || String.fromCharCode(0x2460 + i);
          return '<li><span class="db-kobun-exnum">' + esc(mark) + '</span><span class="db-en">' + sent + '</span>' + ja + note + '</li>';
        }).join("")
      : '<li class="db-empty">例文データはまだありません。</li>';

    return (
      '<article class="db-entry db-entry--kobun' + (isCurrent ? " db-entry--current" : "") + '">' +
        '<span class="db-kobun-seal ' + sealTone + '" aria-hidden="true"></span>' +
        '<button type="button" class="db-report" data-report-id="' + w.id + '" title="データの誤りを報告" aria-label="データの誤りを報告">🚩</button>' +
        '<div class="db-kobun-head">' +
          '<span class="db-kobun-num">' + num + '</span>' +
          '<span class="db-kobun-stars" title="重要度">' + stars + '</span>' +
          '<span class="db-word">' + esc(w.word) +
            '<button type="button" class="db-speak" data-speak-word="' + w.id + '" title="読みを聞く" aria-label="' + esc(w.word) + ' の読みを聞く">🔊</button>' +
          '</span>' +
          (kanji ? ('<span class="db-kobun-kanji">' + esc(kanji) + '</span>') : "") +
          (reading && reading !== w.word ? ('<span class="db-kobun-reading">読み：' + esc(reading) + '</span>') : "") +
          (posLine ? ('<span class="db-pos">' + esc(posLine) + '</span>') : "") +
        '</div>' +
        '<div class="db-kobun-body">' +
          '<div class="db-kobun-senses">' + senseHtml + '</div>' +
          '<ol class="db-kobun-examples">' + exHtml + '</ol>' +
          (noteHtml ? ('<div class="db-kobun-point"><span class="db-kobun-point-tag">POINT</span><div class="db-kobun-notes">' + noteHtml + '</div></div>') : "") +
        '</div>' +
      '</article>'
    );
  }

  function renderEntry(w, d, isCurrent) {
    if (isKobunWord(w)) return renderKobunEntry(w, d, isCurrent);
    const ipa = (d && d.ipa) || w.ipa || "";
    const senses = (d && Array.isArray(d.senses) && d.senses.length)
      ? d.senses
      : [{ tag: "", text: w.meaning || "" }];
    const notes = (d && Array.isArray(d.notes)) ? d.notes : [];
    const examples = (d && Array.isArray(d.examples) && d.examples.length) ? d.examples : [];
    const num = String(w.num != null ? w.num : w.id).padStart(3, "0");

    const senseHtml = senses.map((s) => {
      const tag = s.tag ? ('<span class="db-postag">' + esc(s.tag) + '</span>') : "";
      return '<p class="db-sense">' + tag + markSenseNumbers(s.text || "") + '</p>';
    }).join("");

    const noteHtml = notes.map((n) => '<p class="db-note">' + esc(n) + '</p>').join("");

    const exHtml = examples.length
      ? examples.map((ex, i) => {
          const en = esc(ex.en || "").replace(/【(.+?)】/g, '<b class="db-hl">$1</b>');
          const ja = ex.ja ? ('<p class="db-ja">' + esc(ex.ja) + '</p>') : "";
          const mark = String.fromCharCode(0x2460 + i);
          return '<li><span class="db-exnum">' + mark + '</span><span class="db-en">' + en + '</span>' + ja + '</li>';
        }).join("")
      : '<li class="db-empty">例文データはまだありません。</li>';

    return (
      '<article class="db-entry' + (isCurrent ? " db-entry--current" : "") + '">' +
        '<button type="button" class="db-report" data-report-id="' + w.id + '" title="データの誤りを報告" aria-label="データの誤りを報告">🚩</button>' +
        '<div class="db-entry-cols">' +
          '<div class="db-col-left">' +
            '<span class="db-numbox">' + num + '</span>' +
            '<h3 class="db-word">' + esc(w.word) +
              '<button type="button" class="db-speak" data-speak-word="' + w.id + '" title="発音を聞く" aria-label="' + esc(w.word) + ' の発音を聞く">🔊</button>' +
            '</h3>' +
            (ipa ? ('<p class="db-ipa">[' + esc(ipa) + ']</p>') : "") +
            '<p class="db-pos">' + esc(posJa(w, d)) + '</p>' +
          '</div>' +
          '<div class="db-col-mid">' +
            '<div class="db-senses">' + senseHtml + '</div>' +
            (noteHtml ? ('<div class="db-notes">' + noteHtml + '</div>') : "") +
          '</div>' +
          '<div class="db-col-right">' +
            '<ol class="db-examples">' + exHtml + '</ol>' +
          '</div>' +
        '</div>' +
      '</article>'
    );
  }

  function renderKobunPage(words, side, pageNum) {
    const first = words[0];
    const p = first ? partOf(first) : null;
    let html = '<div class="db-page-inner db-page-inner--kobun db-page-inner--' + side + '">';
    html += '<div class="db-kobun-ribbon"><span>古文単語330 読解必修語</span>' + (p ? '<b>' + esc(partTabLabel(p)) + '</b>' : '') + '</div>';
    html += '<div class="db-kobun-entries">';
    words.forEach((w) => {
      html += renderEntry(w, detailOf(w), currentId != null && w.id === currentId);
    });
    if (!words.length) {
      html += '<p class="db-empty-page">このページには単語がありません。</p>';
    }
    html += '</div>';
    html += '<p class="db-pagenum db-pagenum--' + side + '">' + pageNum + '</p>';
    html += '</div>';
    return html;
  }

  function renderKobunBlankPage(side) {
    const p = list.length ? partOf(list[list.length - 1]) : null;
    return '<div class="db-page-inner db-page-inner--kobun db-page-inner--' + side + '">' +
      '<div class="db-kobun-ribbon"><span>古文単語330 読解必修語</span>' + (p ? '<b>' + esc(partTabLabel(p)) + '</b>' : '') + '</div>' +
      '</div>';
  }

  function renderPage(words, side, pageNum) {
    if (zone === "kobun") return renderKobunPage(words, side, pageNum);
    const isRight = side === "right";
    let lastPart = null;
    let html = '<div class="db-page-inner db-page-inner--' + side + '">';
    if (isRight) html += '<p class="db-runhead">' + (zone === "kobun" ? "古文単語330" : "Active Vocabulary（基幹語）") + '</p>';
    words.forEach((w) => {
      const p = partOf(w);
      if (p && (!lastPart || p.id !== lastPart.id)) {
        lastPart = p;
        html += '<div class="db-section"><span class="db-section-tab">' + esc(partName(p)) + '</span></div>';
      }
      html += renderEntry(w, detailOf(w), currentId != null && w.id === currentId);
    });
    if (!words.length) {
      html += '<p class="db-empty-page">このページには単語がありません。</p>';
    }
    html += '<p class="db-pagenum db-pagenum--' + side + '">' + pageNum + '</p>';
    if (isRight && lastPart) {
      html += '<div class="db-parttab">' + esc(partTabLabel(lastPart)) + '</div>';
    }
    html += '</div>';
    return html;
  }

  function perPage() {
    // 古文は縦書きの本誌に合わせて 1ページ2語（見開き4語）にする
    return zone === "kobun" ? 2 : PER_PAGE;
  }

  function totalPages() {
    return Math.max(1, Math.ceil(list.length / perPage()));
  }

  function viewStart() {
    // 見開き表示では左ページ（偶数インデックス）から見せる
    return isWide() ? pageIndex - (pageIndex % 2) : pageIndex;
  }

  function ensureOverlay() {
    let el = document.getElementById("dict-book");
    if (el) return el;
    el = document.createElement("div");
    el.id = "dict-book";
    el.className = "dict-book";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    el.setAttribute("aria-label", "本誌ビュー");
    el.innerHTML =
      '<div class="dict-book-shell">' +
        '<div class="dict-book-bar">' +
          '<div class="min-w-0">' +
            '<p class="dict-book-bar-title">LEAP 本誌ビュー</p>' +
            '<p id="dict-book-sub" class="dict-book-bar-sub"></p>' +
          '</div>' +
          '<button type="button" class="dict-book-close" onclick="closeDictBook()" aria-label="閉じる">✕</button>' +
        '</div>' +
        '<div id="dict-book-spread" class="dict-book-spread">' +
          '<div id="dict-book-left" class="dict-book-page dict-book-page--left"></div>' +
          '<div id="dict-book-right" class="dict-book-page dict-book-page--right"></div>' +
        '</div>' +
        '<div class="dict-book-nav">' +
          '<button type="button" id="dict-book-prev" class="dict-book-btn" onclick="dictBookStep(-1)">← 前のページ</button>' +
          '<span id="dict-book-counter" class="dict-book-counter"></span>' +
          '<button type="button" id="dict-book-next" class="dict-book-btn" onclick="dictBookStep(1)">次のページ →</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(el);
    // 各単語カードの🚩（データの誤り報告）。ページめくりに巻き込まない
    el.addEventListener("click", (ev) => {
      // 各単語カードの 🔊（発音を聞く）
      const speakBtn = (ev.target && ev.target.closest) ? ev.target.closest(".db-speak") : null;
      if (speakBtn) {
        ev.stopPropagation();
        root.dictBookSpeak(Number(speakBtn.getAttribute("data-speak-word")));
        return;
      }
      const btn = (ev.target && ev.target.closest) ? ev.target.closest(".db-report") : null;
      if (!btn) return;
      ev.stopPropagation();
      const id = Number(btn.getAttribute("data-report-id"));
      if (id && typeof root.openContentReportById === "function") root.openContentReportById(id);
    });
    const spread = el.querySelector("#dict-book-spread");
    spread.addEventListener("touchstart", (ev) => {
      touchX = ev.touches && ev.touches[0] ? ev.touches[0].clientX : null;
    }, { passive: true });
    spread.addEventListener("touchend", (ev) => {
      if (touchX == null) return;
      const t = ev.changedTouches && ev.changedTouches[0];
      const dx = t ? t.clientX - touchX : 0;
      touchX = null;
      if (Math.abs(dx) < MIN_SWIPE) return;
      root.dictBookStep(dx < 0 ? 1 : -1);
    }, { passive: true });
    return el;
  }

  function posKeyFor(z) {
    return z === "kobun" ? KOBUN_POS_KEY : POS_KEY;
  }

  function savePos() {
    try {
      const first = list[pageIndex * perPage()];
      localStorage.setItem(posKeyFor(zone), JSON.stringify({ id: first ? first.id : null }));
    } catch (e) {}
  }

  function loadPosId() {
    try {
      const raw = localStorage.getItem(posKeyFor(zone));
      if (!raw) return null;
      const o = JSON.parse(raw);
      return (o && o.id != null) ? Number(o.id) : null;
    } catch (e) {
      return null;
    }
  }

  function render() {
    const total = totalPages();
    if (pageIndex < 0) pageIndex = 0;
    if (pageIndex > total - 1) pageIndex = total - 1;
    const wide = isWide();
    const start = viewStart();
    const pp = perPage();
    const kobun = zone === "kobun";
    const firstWords = list.slice(start * pp, start * pp + pp);
    const secondWords = list.slice((start + 1) * pp, (start + 2) * pp);
    const left = document.getElementById("dict-book-left");
    const right = document.getElementById("dict-book-right");
    if (left) {
      // 縦書きの古文は右ページから左ページへ読む（右＝前のページ）
      if (wide && kobun && start + 1 >= total) {
        left.innerHTML = renderKobunBlankPage("left");
      } else {
        const leftPageWords = (wide && kobun) ? secondWords : firstWords;
        left.innerHTML = renderPage(leftPageWords, "left", (wide && kobun) ? start + 2 : start + 1);
      }
      left.style.display = "";
    }
    if (right) {
      if (wide) {
        const rightPageWords = kobun ? firstWords : secondWords;
        right.innerHTML = renderPage(rightPageWords, "right", kobun ? start + 1 : start + 2);
      } else {
        right.innerHTML = "";
      }
      right.style.display = wide ? "" : "none";
    }
    const bookTitle = document.querySelector("#dict-book .dict-book-bar-title");
    if (bookTitle) bookTitle.textContent = kobun ? "古文単語330 本誌ビュー" : "LEAP 本誌ビュー";
    const first = firstWords[0];
    const sub = document.getElementById("dict-book-sub");
    if (sub && first) sub.textContent = "No." + String(first.num != null ? first.num : first.id).padStart(3, "0") + " ・ " + first.word + " 〜";
    const counter = document.getElementById("dict-book-counter");
    if (counter) {
      const lastSingle = wide && kobun && start + 2 > total;
      counter.textContent = wide && !lastSingle
        ? "p." + (start + 1) + "–" + (start + 2) + " / 全" + total + "ページ"
        : "p." + (start + 1) + " / 全" + total + "ページ";
    }
    const prev = document.getElementById("dict-book-prev");
    const next = document.getElementById("dict-book-next");
    if (prev) prev.disabled = wide ? start <= 0 : pageIndex <= 0;
    if (next) next.disabled = wide ? (start + 2 > total - 1) : (pageIndex >= total - 1);
    if (left) left.scrollTop = 0;
    if (right) right.scrollTop = 0;
    savePos();
  }

  function flip(dir) {
    const spread = document.getElementById("dict-book-spread");
    const animate = !!spread && !motionOff();
    if (animate) {
      busy = true;
      spread.classList.remove("flip-next", "flip-prev");
      void spread.offsetWidth;
      spread.classList.add(dir > 0 ? "flip-next" : "flip-prev");
    }
    render();
    if (animate) {
      window.clearTimeout(flipTimer);
      flipTimer = window.setTimeout(() => {
        spread.classList.remove("flip-next", "flip-prev");
        busy = false;
      }, FLIP_MS);
    }
  }

  // 各単語カードの 🔊。LEAP は speakEnglish、古文は speakQuizWord（読み上げ）を使う。
  root.dictBookSpeak = function (id) {
    const words = list.length ? list : allWords();
    const w = words.find((x) => x.id === Number(id));
    if (!w || !w.word) return;
    if (isKobunWord(w)) {
      if (typeof root.speakQuizWord === "function") { root.speakQuizWord(w); return; }
      let text = String(w.reading || w.yomi || w.word || "");
      if (typeof LeapKobunReading !== "undefined" && LeapKobunReading && typeof LeapKobunReading.wordSpeechText === "function") {
        try { text = LeapKobunReading.wordSpeechText(w) || text; } catch (e) {}
      }
      if (typeof root.speakEnglish === "function") {
        root.speakEnglish(text, { lang: "ja-JP", rate: 1.0 });
        return;
      }
      if (typeof root.showToast === "function") root.showToast("この端末は読み上げに対応していません");
      return;
    }
    if (typeof root.speakEnglish === "function") {
      root.speakEnglish(w.word, { lang: "en-US", rate: 0.9 });
      return;
    }
    if (typeof root.showToast === "function") root.showToast("この端末は読み上げに対応していません");
  };

  root.dictBookStep = function (dir) {
    const total = totalPages();
    if (busy) return;
    if (isWide()) {
      const nextStart = viewStart() + (dir > 0 ? 2 : -2);
      if (nextStart < 0 || nextStart > total - 1) return;
      pageIndex = nextStart;
    } else {
      const next = pageIndex + (dir > 0 ? 1 : -1);
      if (next < 0 || next > total - 1) return;
      pageIndex = next;
    }
    flip(dir);
  };

  root.openDictBook = function (wordId) {
    zone = (typeof currentSubject !== "undefined" && currentSubject === "kobun") ? "kobun" : "leap";
    list = allWords();
    if (!list.length) return;
    const detailId = (typeof currentDetailWord !== "undefined" && currentDetailWord && currentDetailWord.id != null)
      ? Number(currentDetailWord.id)
      : null;
    const fallback = (detailId != null && list.some((w) => w.id === detailId)) ? detailId : loadPosId();
    const requested = (wordId != null) ? Number(wordId) : fallback;
    const found = list.findIndex((w) => w.id === requested);
    const wordIndex = found >= 0 ? found : 0;
    pageIndex = Math.floor(wordIndex / perPage());
    currentId = found >= 0 ? requested : null;
    const el = ensureOverlay();
    el.classList.toggle("dict-book--kobun", zone === "kobun");
    el.classList.add("is-open");
    document.body.style.overflow = "hidden";
    render();
    if (!listening) {
      document.addEventListener("keydown", onKey);
      window.addEventListener("resize", onResize);
      listening = true;
    }
  };

  root.openDictBookFromDetail = function () {
    root.openDictBook((typeof currentDetailWord !== "undefined" && currentDetailWord) ? currentDetailWord.id : null);
  };

  root.closeDictBook = function () {
    savePos();
    const el = document.getElementById("dict-book");
    if (el) el.classList.remove("is-open");
    document.body.style.overflow = "";
    document.removeEventListener("keydown", onKey);
    window.removeEventListener("resize", onResize);
    listening = false;
    window.clearTimeout(flipTimer);
    busy = false;
    const spread = document.getElementById("dict-book-spread");
    if (spread) spread.classList.remove("flip-next", "flip-prev");
  };

  // 幅が変わったら再描画（ページ位置は紙面ページのまま維持する）
  function onResize() {
    if (!document.getElementById("dict-book")) return;
    const el = document.getElementById("dict-book");
    if (!el || !el.classList.contains("is-open")) return;
    render();
  }

  function onKey(ev) {
    if (ev.key === "Escape") { root.closeDictBook(); return; }
    if (ev.key === "ArrowRight") { ev.preventDefault(); root.dictBookStep(1); }
    if (ev.key === "ArrowLeft") { ev.preventDefault(); root.dictBookStep(-1); }
  }
})(typeof window !== "undefined" ? window : globalThis);
