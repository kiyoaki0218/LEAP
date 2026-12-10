/* ============================================================
   単語辞典：本誌ビュー（LEAP 本誌の見開き風）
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
  let list = [];
  let pageIndex = 0; // 紙面ページ（0 始まり・1ページ=4語）
  let currentId = null;
  let busy = false;
  let touchX = null;
  let flipTimer = null;
  let listening = false;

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

  function allWords() {
    const words = (typeof ALL_WORDS !== "undefined" && Array.isArray(ALL_WORDS)) ? ALL_WORDS : [];
    return words.filter((w) => w && w.subject !== "kobun").sort((a, b) => a.id - b.id);
  }

  function detailOf(w) {
    if (typeof LEAP_WORD_DETAILS === "undefined" || !LEAP_WORD_DETAILS || !w) return null;
    return LEAP_WORD_DETAILS[String(w.id)] || LEAP_WORD_DETAILS[w.id] || null;
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  }

  function partOf(w) {
    const parts = (typeof PARTS !== "undefined" && Array.isArray(PARTS)) ? PARTS : [];
    return parts.find((p) => w.id >= p.start && w.id <= p.end) || parts.find((p) => p.id === w.part) || null;
  }

  function partName(p) {
    if (!p) return "";
    return p.desc ? (p.name + " ・ " + p.desc) : p.name;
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

  function renderEntry(w, d, isCurrent) {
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

  function renderPage(words, side, pageNum) {
    const isRight = side === "right";
    let lastPart = null;
    let html = '<div class="db-page-inner db-page-inner--' + side + '">';
    if (isRight) html += '<p class="db-runhead">Active Vocabulary（基幹語）</p>';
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
      html += '<div class="db-parttab">Part ' + lastPart.id + '</div>';
    }
    html += '</div>';
    return html;
  }

  function totalPages() {
    return Math.max(1, Math.ceil(list.length / PER_PAGE));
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

  function savePos() {
    try {
      const first = list[pageIndex * PER_PAGE];
      localStorage.setItem(POS_KEY, JSON.stringify({ id: first ? first.id : null }));
    } catch (e) {}
  }

  function loadPosId() {
    try {
      const raw = localStorage.getItem(POS_KEY);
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
    const leftWords = list.slice(start * PER_PAGE, start * PER_PAGE + PER_PAGE);
    const rightWords = list.slice((start + 1) * PER_PAGE, (start + 2) * PER_PAGE);
    const left = document.getElementById("dict-book-left");
    const right = document.getElementById("dict-book-right");
    if (left) {
      left.innerHTML = renderPage(leftWords, "left", start + 1);
      left.style.display = "";
    }
    if (right) {
      right.innerHTML = wide ? renderPage(rightWords, "right", start + 2) : "";
      right.style.display = wide ? "" : "none";
    }
    const first = leftWords[0];
    const sub = document.getElementById("dict-book-sub");
    if (sub && first) sub.textContent = "No." + String(first.num != null ? first.num : first.id).padStart(3, "0") + " ・ " + first.word + " 〜";
    const counter = document.getElementById("dict-book-counter");
    if (counter) {
      counter.textContent = wide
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

  // 各単語カードの 🔊。読み上げ本体は index.html の speakEnglish（全画面共通）を使う。
  root.dictBookSpeak = function (id) {
    const words = list.length ? list : allWords();
    const w = words.find((x) => x.id === Number(id));
    if (!w || !w.word) return;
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
    list = allWords();
    if (!list.length) return;
    const fallback = (typeof currentDetailWord !== "undefined" && currentDetailWord && currentDetailWord.id != null)
      ? Number(currentDetailWord.id)
      : loadPosId();
    const requested = (wordId != null) ? Number(wordId) : fallback;
    const found = list.findIndex((w) => w.id === requested);
    const wordIndex = found >= 0 ? found : 0;
    pageIndex = Math.floor(wordIndex / PER_PAGE);
    currentId = found >= 0 ? requested : null;
    const el = ensureOverlay();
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
