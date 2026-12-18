/* provides: 全国一斉模試（開催スケジュール・志望校エントリー・受験・成績表・共有リンク・端末内保存）
   requires: core.js（currentSubject / LEAP_SOURCE / KOBUN_SOURCE / navigate / showToast / showAlert / showConfirm）
             mock_schools_data.js（MOCK_UNIV_GROUPS / MOCK_FACULTIES / MOCK_TIER_LABELS）
             クラウド側の supabaseClient / cloudState / userData / quizState / startQuizWithPool 等。
             いずれも呼び出し時の参照のみで、読み込み順には依存しない。
   note: index.html のインライン JS から Stage 1 として切り出し（コードは無改変）。 */
    // ============================================================
    // 🏫 全国一斉模試（日時指定の時間割制）
    // ============================================================
    const MOCK_SCREEN_ID = "screen-mock-exam";
    const MOCK_DRAFT_KEY = "LEAP_MOCK_CHOICES_V1";
    const MOCK_JUDGE_THRESHOLDS = { 1: [63, 57, 50], 2: [60, 54, 47], 3: [56, 50, 44], 4: [52, 46, 40] };
    let mockExamsCache = [];
    let mockExamsError = "";
    let mockExamsLoaded = false;
    let mockSelectedExamId = null;
    let mockEntryChoices = [];
    let mockReport = null;
    let mockReportError = "";
    let mockMyResult = null;
    let mockLocalReport = null;
    let mockSubmitNote = "";
    let mockCountdownTimer = null;
    let mockCountdownPhase = "";
    let mockExamRunning = false;
    let mockExamCurrent = null;
    let mockExamStartedAt = 0;
    let mockLastMistakes = [];
    let mockBusy = false;
    let mockSchoolFilter = { category: "", tier: "", query: "" };
    let mockScheduleNote = "";
    let mockHomeSchedule = [];
    let mockHomeTimer = null;
    // 能力値推定（3PL/EAP）を Web Worker で行うための状態
    let mockAbilityWorker = null;
    let mockAbilitySeq = 0;
    const mockAbilityWaiters = {};
    const mockAbilityCache = {};
    const mockAbilityPending = {};

    const MOCK_LOCAL_RESULTS_KEY = "LEAP_MOCK_LOCAL_RESULTS_V1";
    const MOCK_HISTORY_KEY = "LEAP_MOCK_HISTORY_V1";
    const MOCK_HISTORY_MAX = 20;
    const MOCK_OFFLINE_EXAM_ID = "local-practice";

    // 全国集計に提出できる状態か（ログイン済み＋Supabase 設定済み）
    function mockIsReady() { return !!supabaseClient && !!(typeof cloudState !== "undefined" && cloudState && cloudState.user); }
    function mockCurrentExam() { return mockExamsCache.find(e => e.id === mockSelectedExamId) || null; }

    // 公開スケジュール RPC は受験時間外に question_ids を返さないため、問題数は question_count を使う
    function mockQuestionCount(exam) {
      const n = Number(exam && exam.question_count);
      if (Number.isFinite(n) && n > 0) return n;
      return Array.isArray(exam && exam.question_ids) ? exam.question_ids.length : 0;
    }

    // 未ログイン・オフライン時の受験結果（端末内保存）
    function mockLoadLocalResults() {
      try {
        const raw = JSON.parse(localStorage.getItem(MOCK_LOCAL_RESULTS_KEY) || "{}");
        return raw && typeof raw === "object" ? raw : {};
      } catch (e) { return {}; }
    }
    function mockLocalResult(examId) {
      const r = mockLoadLocalResults()[examId];
      return r && typeof r === "object" ? r : null;
    }
    function mockSaveLocalResult(examId, result) {
      try {
        const all = mockLoadLocalResults();
        all[examId] = result;
        localStorage.setItem(MOCK_LOCAL_RESULTS_KEY, JSON.stringify(all));
      } catch (e) {}
    }
    function mockClearLocalResult(examId) {
      try {
        const all = mockLoadLocalResults();
        if (!all[examId]) return;
        delete all[examId];
        localStorage.setItem(MOCK_LOCAL_RESULTS_KEY, JSON.stringify(all));
      } catch (e) {}
    }

    // ---- ホームの次回模試バナー ----
    // キャッシュ（模試画面を開いたとき）→ ホーム用の取得結果 → リマインド設定の順に探す
    function mockHomeCandidate() {
      const now = Date.now();
      const fromCache = (mockExamsCache || []).filter(e => e && !e.offline);
      const rows = fromCache.length ? fromCache : (mockHomeSchedule || []);
      const open = rows.find(e => mockPhase(e) === "open");
      if (open) return { id: open.id, title: open.title, start_at: open.start_at, end_at: open.end_at, phase: "open" };
      const before = rows.filter(e => mockPhase(e) === "before")
        .sort((a, b) => Date.parse(a.start_at) - Date.parse(b.start_at))[0];
      if (before) return { id: before.id, title: before.title, start_at: before.start_at, end_at: before.end_at, phase: "before" };
      // 起動直後などスケジュールが未取得でも、リマインド設定からは表示できる
      const reminders = Object.keys(mockLoadReminders()).map(k => mockLoadReminders()[k]).filter(Boolean);
      const openReminder = reminders.find(r => now >= Date.parse(r.start_at) && now <= Date.parse(r.end_at));
      if (openReminder) return { id: openReminder.examId, title: openReminder.title, start_at: openReminder.start_at, end_at: openReminder.end_at, phase: "open" };
      const soon = reminders.filter(r => Date.parse(r.start_at) > now)
        .sort((a, b) => Date.parse(a.start_at) - Date.parse(b.start_at))[0];
      if (soon) return { id: soon.examId, title: soon.title, start_at: soon.start_at, end_at: soon.end_at, phase: "before" };
      return null;
    }

    function mockRenderHomeBanner() {
      const el = document.getElementById("home-mock-banner");
      if (!el) return;
      const c = mockHomeCandidate();
      if (!c) { el.classList.add("hidden"); el.innerHTML = ""; return; }
      const open = c.phase === "open";
      const target = open ? Date.parse(c.end_at) : Date.parse(c.start_at);
      const countdown = Number.isFinite(target)
        ? (open ? `終了まで ${mockFormatCountdown(target - Date.now())}` : `開始まで ${mockFormatCountdown(target - Date.now())}`)
        : (open ? "受験受付中" : "開催予定");
      el.className = open
        ? "bg-rose-50 border border-rose-200 rounded-2xl p-4 shadow-sm"
        : "bg-indigo-50 border border-indigo-200 rounded-2xl p-4 shadow-sm";
      el.innerHTML = `<button type="button" onclick="navigate('screen-mock-exam')" class="w-full text-left flex items-center justify-between gap-3 cursor-pointer">
        <span class="min-w-0">
          <span class="block text-[10px] font-extrabold ${open ? "text-rose-700" : "text-indigo-700"}">${open ? "🏫 模試 受験受付中" : "🏫 次回の模試"}</span>
          <span class="block text-[12px] font-extrabold text-slate-800 truncate mt-0.5">${escapeHtml(c.title || "全国一斉模試")}</span>
          <span class="block text-[10px] ${open ? "text-rose-600" : "text-indigo-600"} tabular-nums mt-0.5">${escapeHtml(countdown)}</span>
        </span>
        <span class="shrink-0 text-[10px] font-bold px-2.5 py-1.5 rounded-lg ${open ? "bg-rose-600 text-white" : "bg-white text-indigo-700 border border-indigo-200"}">開く ›</span>
      </button>`;
      el.classList.remove("hidden");
    }

    // ホーム表示用に公開スケジュールを軽く取得する（模試画面の一覧・状態は変えない）。60秒ごとにカウントダウンを更新
    async function mockRefreshHomeBanner() {
      mockRenderHomeBanner();
      if (!mockHomeTimer && typeof setInterval === "function") {
        mockHomeTimer = setInterval(() => { if (!document.hidden) mockRenderHomeBanner(); }, 60000);
      }
      if (!supabaseClient || mockExamsLoaded || (mockHomeSchedule || []).length) return;
      try {
        const rpc = await supabaseClient.rpc("get_mock_exam_schedule");
        if (!rpc.error && Array.isArray(rpc.data)) {
          mockHomeSchedule = rpc.data;
          mockRenderHomeBanner();
        }
      } catch (e) {}
    }

    // ---- 成績履歴（模試ごとの得点・偏差値を端末に残して推移を見る） ----
    function mockLoadHistory() {
      try {
        const raw = JSON.parse(localStorage.getItem(MOCK_HISTORY_KEY) || "[]");
        return Array.isArray(raw) ? raw.filter(h => h && h.examId) : [];
      } catch (e) { return []; }
    }
    function mockWriteHistory(list) {
      try { localStorage.setItem(MOCK_HISTORY_KEY, JSON.stringify((list || []).slice(0, MOCK_HISTORY_MAX))); } catch (e) {}
    }

    // 同じ模試の記録は最新1件に置き換える（練習模試の再挑戦も推移として残る）
    function mockRecordHistory(exam, result) {
      if (!exam || !result) return null;
      const total = Math.max(1, Number(result.total) || 1);
      const score = Math.max(0, Number(result.score) || 0);
      const rep = mockReport || mockLocalReport;
      const devRaw = mockDeviationView(rep).dev;
      const entry = {
        examId: exam.id,
        title: exam.title || "模試",
        subject: exam.subject || currentSubject,
        date: result.submitted_at || new Date().toISOString(),
        score: score,
        total: total,
        accuracy: Math.round(score / total * 100),
        deviation: Number.isFinite(devRaw) ? devRaw : null,
        elapsed_sec: Math.max(0, Math.round(Number(result.elapsed_sec) || 0)),
        is_late: !!result.is_late,
        offline: !!exam.offline
      };
      const list = mockLoadHistory().filter(h => h.examId !== exam.id);
      list.unshift(entry);
      mockWriteHistory(list);
      return entry;
    }

    function mockBackfillHistory(exam, result) {
      if (!exam || !result) return;
      if (mockLoadHistory().some(h => h.examId === exam.id)) return;
      mockRecordHistory(exam, result);
    }

    function mockRenderHistoryCard(exam) {
      const list = mockLoadHistory();
      if (!list.length) return "";
      const currentId = exam ? exam.id : "";
      const best = list.reduce((a, b) => (b.accuracy > a.accuracy ? b : a), list[0]);
      const chrono = list.slice(0, 8).reverse();
      const bars = chrono.map(h => {
        const color = h.accuracy >= 80 ? "bg-emerald-500" : h.accuracy >= 60 ? "bg-amber-400" : "bg-rose-500";
        return `<div class="flex-1 flex flex-col items-center gap-0.5" title="${escapeHtml(h.title)} ${h.accuracy}%">
          <div class="w-full h-14 bg-slate-100 rounded-md flex items-end overflow-hidden">
            <span class="w-full ${color} rounded-md" style="height:${Math.max(6, Math.min(100, h.accuracy))}%"></span>
          </div>
          <span class="text-[9px] tabular-nums ${h.examId === currentId ? "font-extrabold text-slate-800" : "text-slate-400"}">${h.accuracy}</span>
        </div>`;
      }).join("");
      const rows = list.slice(0, 6).map(h => `<div class="flex items-center justify-between gap-2 text-[10px] bg-slate-50 border rounded-lg px-2.5 py-1.5 ${h.examId === currentId ? "border-indigo-200 ring-1 ring-indigo-100" : "border-slate-200"}">
        <span class="min-w-0 truncate"><span class="font-bold text-slate-700">${escapeHtml(h.title)}</span><span class="text-slate-400 ml-1">${escapeHtml(mockFormatDateTime(h.date))}</span></span>
        <span class="shrink-0 tabular-nums text-slate-600">${h.score}/${h.total} ・ ${h.accuracy}%${h.deviation === null || h.deviation === undefined ? "" : ` ・ 偏差値 ${h.deviation}`}</span>
      </div>`).join("");
      return `<div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-3">
        <div class="flex items-center justify-between gap-2">
          <p class="text-xs font-bold text-slate-700">📈 模試の成績履歴</p>
          <span class="text-[10px] font-extrabold px-2 py-0.5 rounded-full border text-slate-700 bg-slate-50 border-slate-300">自己ベスト ${best.accuracy}%</span>
        </div>
        <div class="flex items-end gap-1.5">${bars}</div>
        <p class="text-[10px] text-slate-400 leading-relaxed">左が古い記録、右が最新です。バーの数字は正答率（%）。同じ模試を受け直すと最新の記録に更新されます。</p>
        <div class="space-y-1.5">${rows}</div>
        <p class="text-[9px] text-slate-400">直近 ${Math.min(list.length, MOCK_HISTORY_MAX)} 件をこの端末に保存しています。</p>
      </div>`;
    }

    // ---- リマインド（開始24時間前から1日1回お知らせ） ----
    const MOCK_REMINDERS_KEY = "LEAP_MOCK_REMINDERS_V1";
    const MOCK_REMINDER_SEEN_KEY = "LEAP_MOCK_REMINDER_SEEN_V1";
    const MOCK_NOTES_KEY = "LEAP_MOCK_NOTES_V1";

    function mockLoadJsonObject(key) {
      try {
        const raw = JSON.parse(localStorage.getItem(key) || "{}");
        return raw && typeof raw === "object" ? raw : {};
      } catch (e) { return {}; }
    }
    function mockWriteJsonObject(key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
    }

    function mockLoadReminders() { return mockLoadJsonObject(MOCK_REMINDERS_KEY); }
    function mockReminderFor(examId) {
      const r = mockLoadReminders()[examId];
      return r && typeof r === "object" ? r : null;
    }

    function toggleMockReminder(examId) {
      const exam = mockExamsCache.find(e => e.id === (examId || mockSelectedExamId));
      if (!exam) return;
      if (exam.offline) { showToast("練習模試はいつでも受けられるため、リマインドは不要です"); return; }
      const all = mockLoadReminders();
      if (all[exam.id]) {
        delete all[exam.id];
        mockWriteJsonObject(MOCK_REMINDERS_KEY, all);
        showToast("⏰ リマインドを解除しました");
      } else {
        all[exam.id] = {
          examId: exam.id, title: exam.title,
          start_at: exam.start_at, end_at: exam.end_at,
          created: new Date().toISOString()
        };
        mockWriteJsonObject(MOCK_REMINDERS_KEY, all);
        showToast("⏰ 開始24時間前からお知らせします");
      }
      renderMockExamScreen();
    }

    function mockTodayKey() {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    }

    // 起動時に呼ぶ。開始24時間前〜終了までで、その日まだ知らせていない回をトーストで通知する
    function mockCheckReminders() {
      const all = mockLoadReminders();
      const ids = Object.keys(all);
      if (!ids.length) return;
      const seen = mockLoadJsonObject(MOCK_REMINDER_SEEN_KEY);
      const today = mockTodayKey();
      const due = [];
      let changed = false;
      ids.forEach(id => {
        const r = all[id];
        if (!r) { delete all[id]; changed = true; return; }
        const start = Date.parse(r.start_at);
        const end = Date.parse(r.end_at);
        // 終了して1日以上たった回は自動で片付ける
        if (Number.isFinite(end) && Date.now() > end + 86400000) { delete all[id]; changed = true; return; }
        if (!Number.isFinite(start)) return;
        const msToStart = start - Date.now();
        const open = Date.now() >= start && (!Number.isFinite(end) || Date.now() <= end);
        if (((msToStart > 0 && msToStart <= 86400000) || open) && seen[id] !== today) due.push(r);
      });
      if (changed) mockWriteJsonObject(MOCK_REMINDERS_KEY, all);
      if (!due.length) return;
      due.forEach(r => { seen[r.examId] = today; });
      mockWriteJsonObject(MOCK_REMINDER_SEEN_KEY, seen);
      const first = due[0];
      const start = Date.parse(first.start_at);
      const label = Date.now() >= start ? "受験受付中です" : `開始まで ${mockFormatCountdown(start - Date.now())}`;
      const extra = due.length > 1 ? `（ほか ${due.length - 1}件）` : "";
      showToast(`⏰ リマインド: 「${first.title}」${label}${extra}`);
    }

    // ---- 振り返りメモ（模試ごとに端末保存） ----
    function mockNoteFor(examId) {
      const n = mockLoadJsonObject(MOCK_NOTES_KEY)[examId];
      return n && typeof n.text === "string" && n.text ? n : null;
    }

    function saveMockNote(examId) {
      const exam = mockExamsCache.find(e => e.id === (examId || mockSelectedExamId));
      if (!exam) return;
      const el = document.getElementById("mock-note-input");
      const text = String(el ? el.value : "").slice(0, 500).trim();
      const all = mockLoadJsonObject(MOCK_NOTES_KEY);
      if (!text) {
        delete all[exam.id];
        mockWriteJsonObject(MOCK_NOTES_KEY, all);
        showToast("振り返りメモを削除しました");
      } else {
        all[exam.id] = { text: text, updated: new Date().toISOString() };
        mockWriteJsonObject(MOCK_NOTES_KEY, all);
        showToast("📝 振り返りメモを保存しました");
      }
      renderMockExamScreen();
    }

    function deleteMockNote(examId) {
      const id = examId || mockSelectedExamId;
      if (!id) return;
      const all = mockLoadJsonObject(MOCK_NOTES_KEY);
      if (!all[id]) return;
      delete all[id];
      mockWriteJsonObject(MOCK_NOTES_KEY, all);
      showToast("振り返りメモを削除しました");
      renderMockExamScreen();
    }

    function mockRenderNoteCard(exam) {
      if (!exam) return "";
      const note = mockNoteFor(exam.id);
      return `<div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-2">
        <div class="flex items-center justify-between gap-2">
          <p class="text-xs font-bold text-slate-700">📝 振り返りメモ</p>
          <span class="text-[10px] text-slate-400">${note ? `更新 ${mockFormatDateTime(note.updated)}` : "未記入"}</span>
        </div>
        <p class="text-[10px] text-slate-400 leading-relaxed">次回に向けた反省や作戦を残せます（500字まで・この端末に保存）。</p>
        <textarea id="mock-note-input" maxlength="500" rows="3" placeholder="例: 時間配分は良かったが Part 3 の語彙が弱い。次は例文で覚え直す。" class="w-full p-2.5 border border-slate-300 rounded-xl text-[11px] leading-relaxed bg-white">${escapeHtml(note ? note.text : "")}</textarea>
        <div class="flex gap-2">
          <button type="button" onclick="saveMockNote('${escapeHtml(exam.id)}')" class="flex-1 py-2 bg-slate-900 hover:bg-slate-700 text-white text-[11px] font-bold rounded-xl transition cursor-pointer">メモを保存</button>
          ${note ? `<button type="button" onclick="deleteMockNote('${escapeHtml(exam.id)}')" class="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 text-[11px] font-bold rounded-xl transition cursor-pointer">削除</button>` : ""}
        </div>
      </div>`;
    }

    // ---- 時間配分ログ（answers の sec から組み立てる） ----
    function mockFormatDuration(sec) {
      const s = Math.max(0, Math.round(Number(sec) || 0));
      if (s < 60) return `${s}秒`;
      return `${Math.floor(s / 60)}分${String(s % 60).padStart(2, "0")}秒`;
    }

    function mockBuildTimeAnalysis(exam, result) {
      const rows = mockAnswerWords(exam, result).filter(r => r.sec > 0);
      if (!rows.length) return null;
      const totalSec = rows.reduce((s, r) => s + r.sec, 0);
      const avg = totalSec / rows.length;
      const bySpeed = rows.slice().sort((a, b) => b.sec - a.sec);
      const third = Math.max(1, Math.ceil(rows.length / 3));
      const phases = [
        { label: "序盤", rows: rows.slice(0, third) },
        { label: "中盤", rows: rows.slice(third, third * 2) },
        { label: "終盤", rows: rows.slice(third * 2) }
      ].filter(p => p.rows.length).map(p => {
        const correct = p.rows.filter(r => r.correct).length;
        return {
          label: p.label,
          total: p.rows.length,
          correct: correct,
          rate: Math.round(correct / p.rows.length * 100),
          avg: Math.round(p.rows.reduce((s, r) => s + r.sec, 0) / p.rows.length)
        };
      });
      return {
        count: rows.length,
        totalSec: totalSec,
        avg: avg,
        slowest: bySpeed[0],
        fastest: bySpeed[bySpeed.length - 1],
        phases: phases,
        slowestRows: bySpeed.slice(0, 3)
      };
    }

    function mockRenderTimeCard(exam, result) {
      const t = mockBuildTimeAnalysis(exam, result);
      if (!t) return "";
      const phaseHtml = t.phases.map(p => `<div class="bg-slate-50 rounded-xl p-2 text-center">
        <p class="text-[10px] font-bold text-slate-400">${p.label}</p>
        <p class="text-base font-extrabold ${p.rate >= 80 ? "text-emerald-700" : p.rate >= 60 ? "text-amber-700" : "text-rose-700"} tabular-nums">${p.rate}<span class="text-[10px] text-slate-400">%</span></p>
        <p class="text-[9px] text-slate-400 tabular-nums">平均 ${mockFormatDuration(p.avg)}</p>
      </div>`).join("");
      const slowHtml = t.slowestRows.map(r => `<div class="flex items-center justify-between gap-2 text-[10px] bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5">
        <span class="min-w-0 truncate"><span class="font-bold text-slate-700">${escapeHtml(r.word.word)}</span> <span class="text-slate-400">${escapeHtml(mockPartLabel(exam, r.word.part))}</span></span>
        <span class="shrink-0 tabular-nums ${r.correct ? "text-emerald-700" : "text-rose-700"} font-bold">${mockFormatDuration(r.sec)} ${r.correct ? "正解" : "誤答"}</span>
      </div>`).join("");
      return `<div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-3">
        <div class="flex items-center justify-between gap-2">
          <p class="text-xs font-bold text-slate-700">⏱ 時間配分ログ</p>
          <span class="text-[10px] font-extrabold px-2 py-0.5 rounded-full border text-slate-700 bg-slate-50 border-slate-300">解答合計 ${mockFormatDuration(t.totalSec)}</span>
        </div>
        <div class="grid grid-cols-2 gap-2 text-[10px] text-slate-600 tabular-nums">
          <p class="bg-slate-50 rounded-lg px-2.5 py-1.5">1問あたり平均 <span class="font-extrabold text-slate-800">${mockFormatDuration(t.avg)}</span></p>
          <p class="bg-slate-50 rounded-lg px-2.5 py-1.5">最速 ${mockFormatDuration(t.fastest.sec)} ／ 最遅 ${mockFormatDuration(t.slowest.sec)}</p>
        </div>
        <div class="grid grid-cols-3 gap-2">${phaseHtml}</div>
        <div class="space-y-1.5">
          <p class="text-[10px] font-bold text-slate-500">時間がかかった問題</p>
          ${slowHtml}
        </div>
        <p class="text-[10px] text-slate-400 leading-relaxed">前半で時間を使いすぎると終盤の正答率が下がる傾向があります。制限時間 ${Math.round((Number(exam && exam.duration_sec) || 1500) / 60)} 分に対する余裕も意識しましょう。</p>
      </div>`;
    }

    // Supabase 未設定・通信不可でも模試を体験できるよう、端末内の単語から練習模試を作る
    function mockBuildOfflineExam() {
      const source = (currentSubject === "kobun") ? (KOBUN_SOURCE || []) : (LEAP_SOURCE || []);
      const ids = [];
      const count = 30;
      // Part（＝難易度）を均等に混ぜる
      const byPart = {};
      source.forEach(w => {
        if (!w || !Number.isFinite(Number(w.id))) return;
        const p = Number(w.part) || 0;
        (byPart[p] = byPart[p] || []).push(Number(w.id));
      });
      const partKeys = Object.keys(byPart).map(Number).sort((a, b) => a - b);
      if (partKeys.length) {
        const perPart = Math.max(1, Math.ceil(count / partKeys.length));
        partKeys.forEach(p => {
          const list = byPart[p];
          const step = Math.max(1, Math.floor(list.length / perPart));
          for (let i = 0; i < perPart && i * step < list.length && ids.length < count; i++) {
            ids.push(list[i * step]);
          }
        });
      } else if (source.length) {
        const step = Math.max(1, Math.floor(source.length / count));
        for (let i = 0; i < count && i * step < source.length; i++) {
          const w = source[i * step];
          if (w && Number.isFinite(Number(w.id))) ids.push(Number(w.id));
        }
      }
      const now = Date.now();
      return {
        id: MOCK_OFFLINE_EXAM_ID,
        title: "いつでも実力診断模試",
        subject: currentSubject,
        range_label: `${currentSubject === "kobun" ? "古文 全5章" : "Part 1〜5"} から均等に30問（難易度混成）`,
        question_ids: ids,
        question_count: ids.length,
        expected_rates: [],
        start_at: new Date(now - 86400000).toISOString(),
        end_at: new Date(now + 86400000 * 365).toISOString(),
        duration_sec: 1200,
        offline: true
      };
    }

    // 端末内採点用の簡易レポート（全国集計は行わない）
    // 能力値モデルは表示時に Web Worker で計算し、計算中はスケルトンを出す
    function mockBuildOfflineReport(result) {
      return {
        ok: true, local: true, offline: true,
        stats: null,
        me: { result: result, rank: null, percentile: null, deviation: null, model: null, provisional: true },
        groups: [], allGroups: []
      };
    }
    function mockGroupDef(gid) { return (MOCK_UNIV_GROUPS || {})[gid] || null; }
    function mockTierLabel(tier) { return (MOCK_TIER_LABELS || {})[Number(tier)] || ""; }

    // その回を受験済みか（端末内の結果、または成績履歴に記録があれば受験済み）
    function mockHasTaken(examId) {
      if (!examId) return false;
      return !!mockLocalResult(examId) || mockLoadHistory().some(h => h.examId === examId);
    }

    // 開催状況のバッジ。開催中でも受験済みなら「受験済み」を出す
    function mockExamBadge(exam) {
      const phase = mockPhase(exam);
      const taken = mockHasTaken(exam && exam.id);
      if (phase === "open") {
        return taken
          ? ["受験済み", "text-emerald-800 bg-emerald-50 border-emerald-300"]
          : ["受験受付中", "text-rose-800 bg-rose-50 border-rose-300"];
      }
      if (phase === "before") return ["開催前", "text-amber-800 bg-amber-50 border-amber-300"];
      return taken
        ? ["受験済み", "text-slate-600 bg-slate-100 border-slate-300"]
        : ["終了済み", "text-slate-600 bg-slate-100 border-slate-300"];
    }

    function mockPhase(exam) {
      if (!exam) return "closed";
      const now = Date.now();
      const start = Date.parse(exam.start_at);
      const end = Date.parse(exam.end_at);
      if (Number.isFinite(start) && now < start) return "before";
      if (Number.isFinite(end) && now > end) return "closed";
      return "open";
    }

    function mockFormatDateTime(value) {
      const d = new Date(value);
      if (isNaN(d.getTime())) return "-";
      return `${d.getMonth() + 1}/${d.getDate()}（${'日月火水木金土'[d.getDay()]}）${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    }

    function mockFormatCountdown(ms) {
      const total = Math.max(0, Math.floor(ms / 1000));
      const d = Math.floor(total / 86400);
      const h = Math.floor((total % 86400) / 3600);
      const m = Math.floor((total % 3600) / 60);
      const s = total % 60;
      const hms = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
      return d > 0 ? `${d}日 ${hms}` : hms;
    }

    function mockSaveDraft() {
      try { localStorage.setItem(MOCK_DRAFT_KEY, JSON.stringify({ examId: mockSelectedExamId, choices: mockEntryChoices })); } catch (e) {}
    }

    function mockLoadDraft(examId) {
      try {
        const raw = JSON.parse(localStorage.getItem(MOCK_DRAFT_KEY) || "null");
        if (raw && raw.examId === examId && Array.isArray(raw.choices)) {
          return raw.choices.filter(c => c && c.facultyId && c.groupId);
        }
      } catch (e) {}
      return [];
    }

    function mockChoiceFromFaculty(f) {
      const g = mockGroupDef(f.groupId) || {};
      return {
        facultyId: f.id, faculty: f.faculty, univ: f.univ, groupId: f.groupId,
        groupName: g.name || `${f.univ}（${f.faculty}）`,
        tier: String(g.tier || ""), category: g.category || ""
      };
    }

    function mockTheoryMeanForExam(exam) {
      const ids = Array.isArray(exam && exam.question_ids) ? exam.question_ids : [];
      const rates = Array.isArray(exam && exam.expected_rates) ? exam.expected_rates : [];
      if (!ids.length) return 50 * 0.55;
      let sum = 0;
      ids.forEach((id, i) => {
        let r = Number(rates[i]);
        if (!Number.isFinite(r) || r <= 0 || r > 1) {
          const st = (userData.wordStats || {})[id];
          if (st && Number(st.total) > 0) r = Math.min(0.95, Math.max(0.2, Number(st.correct) / Number(st.total)));
          else r = 0.55;
        }
        sum += r;
      });
      return sum;
    }

    function mockModelKey(result) {
      if (!result || !Array.isArray(result.answers)) return "";
      return result.answers.map(a => `${a && a.id}:${a && a.correct ? 1 : 0}`).join("|");
    }

    function mockModelFromEstimate(est) {
      if (!est) return null;
      return {
        deviation: est.deviation,
        lo: est.lo,
        hi: est.hi,
        se: Math.round(est.se * 100) / 100,
        theta: Math.round(est.theta * 100) / 100,
        scored: est.total
      };
    }

    function mockItemsForResult(result) {
      if (!result || !Array.isArray(result.answers) || !result.answers.length) return [];
      if (typeof LeapMockScore === "undefined") return [];
      const map = {};
      (ALL_WORDS || []).forEach(w => { map[w.id] = w; });
      return LeapMockScore.itemsFromAnswers(result.answers, map, (typeof LEAP_DIFFICULTY !== "undefined" ? LEAP_DIFFICULTY : null));
    }

    // 同期版（Worker 非対応・エラー時のフォールバック）
    function mockModelScore(result) {
      const key = mockModelKey(result);
      if (key && mockAbilityCache[key]) return mockAbilityCache[key];
      if (typeof LeapMockScore === "undefined") return null;
      const items = mockItemsForResult(result);
      if (!items.length) return null;
      return mockModelFromEstimate(LeapMockScore.estimateAbility(items));
    }

    function mockGetAbilityWorker() {
      if (mockAbilityWorker || typeof Worker === "undefined") return mockAbilityWorker;
      try {
        mockAbilityWorker = new Worker("./js/mock-worker.js");
        mockAbilityWorker.addEventListener("message", (e) => {
          const data = (e && e.data) || {};
          if (data.type !== "ABILITY_RESULT") return;
          const waiter = mockAbilityWaiters[data.requestId];
          if (!waiter) return;
          delete mockAbilityWaiters[data.requestId];
          if (data.ok) waiter.resolve(data);
          else waiter.reject(new Error(data.error || "worker failed"));
        });
        mockAbilityWorker.addEventListener("error", () => {
          Object.keys(mockAbilityWaiters).forEach(id => {
            const waiter = mockAbilityWaiters[id];
            delete mockAbilityWaiters[id];
            if (waiter) waiter.reject(new Error("worker error"));
          });
          try { mockAbilityWorker.terminate(); } catch (err) {}
          mockAbilityWorker = null;
        });
      } catch (err) {
        mockAbilityWorker = null;
      }
      return mockAbilityWorker;
    }

    // Worker で推定し、非対応・エラー・タイムアウト時は同期版に戻す
    function mockCalculateAbilityAsync(items) {
      return new Promise((resolve) => {
        const fallback = () => {
          try {
            resolve(typeof LeapMockScore !== "undefined" ? LeapMockScore.estimateAbility(items) : null);
          } catch (err) { resolve(null); }
        };
        const worker = mockGetAbilityWorker();
        if (!worker) { fallback(); return; }
        const requestId = String(++mockAbilitySeq);
        let settled = false;
        const finish = (fn) => { if (settled) return; settled = true; delete mockAbilityWaiters[requestId]; clearTimeout(timer); fn(); };
        const timer = setTimeout(() => finish(fallback), 2500);
        mockAbilityWaiters[requestId] = {
          resolve: (data) => { if (!settled) { delete mockAbilityWaiters[requestId]; resolve(data); settled = true; clearTimeout(timer); } },
          reject: () => finish(fallback)
        };
        try {
          worker.postMessage({ type: "CALCULATE_ABILITY", requestId: requestId, items: items });
        } catch (err) {
          finish(fallback);
        }
      });
    }

    // 結果の能力値モデルを Worker で計算し、終わったら描画し直す
    function mockScheduleAbilityModel(result) {
      const key = mockModelKey(result);
      if (!key || mockAbilityCache[key] || mockAbilityPending[key]) return;
      const items = mockItemsForResult(result);
      if (!items.length) return;
      mockAbilityPending[key] = true;
      mockCalculateAbilityAsync(items).then((est) => {
        const model = mockModelFromEstimate(est);
        if (model) mockAbilityCache[key] = model;
        delete mockAbilityPending[key];
        if (typeof renderMockExamScreen === "function") renderMockExamScreen();
      });
    }

    function mockMyModel() {
      const result = mockMyResult || (mockLocalReport && mockLocalReport.me && mockLocalReport.me.result) || null;
      const key = mockModelKey(result);
      if (key && mockAbilityCache[key]) return mockAbilityCache[key];
      if (key && mockAbilityPending[key]) return null;
      return mockModelScore(result);
    }

    // 偏差値の表示用（モデル推定があれば信頼区間つき）
    function mockDeviationView(rep) {
      const result = (rep && rep.me && rep.me.result) || mockMyResult || null;
      const serverRaw = rep && rep.me ? rep.me.deviation : null;
      const hasServerRaw = serverRaw !== null && serverRaw !== undefined && serverRaw !== "" && Number.isFinite(Number(serverRaw));
      const serverModel = (rep && rep.me && rep.me.model) || null;
      // サーバー集計があるときは、画面・履歴・画像のすべてで同じ値を優先する
      if (hasServerRaw || serverModel) {
        const serverDev = hasServerRaw ? Number(serverRaw) : Number(serverModel && serverModel.deviation);
        return {
          dev: Number.isFinite(serverDev) ? serverDev : null,
          model: serverModel,
          lo: serverModel ? serverModel.lo : null,
          hi: serverModel ? serverModel.hi : null
        };
      }
      const key = mockModelKey(result);
      const model = (key && mockAbilityCache[key])
        || ((key && mockAbilityPending[key]) ? null : mockMyModel());
      const dev = model ? model.deviation : null;
      return { dev: Number.isFinite(dev) ? dev : null, model: model, lo: model ? model.lo : null, hi: model ? model.hi : null };
    }

    // 答案を Part ごとに集計（難易度の内訳表示用）
    function mockPartStats(result) {
      const map = {};
      (ALL_WORDS || []).forEach(w => { map[w.id] = w; });
      const out = {};
      ((result && result.answers) || []).forEach(a => {
        const w = a ? map[a.id] : null;
        if (!w) return;
        const p = Number(w.part) || 0;
        if (!p) return;
        if (!out[p]) out[p] = { correct: 0, total: 0 };
        out[p].total += 1;
        if (a.correct) out[p].correct += 1;
      });
      return out;
    }

    function mockRenderDifficultyCard(rep) {
      const result = (rep && rep.me && rep.me.result) || null;
      if (!result) return "";
      const parts = mockPartStats(result);
      const rows = Object.keys(parts).map(Number).sort((a, b) => a - b).map(p => {
        const s = parts[p];
        const def = (typeof LEAP_DIFFICULTY !== "undefined" && LEAP_DIFFICULTY.parts[p]) || {};
        const pct = s.total ? Math.round(s.correct / s.total * 100) : 0;
        return `<div class="flex items-center gap-2 text-[10px]">
          <span class="w-14 shrink-0 font-bold text-slate-700">Part ${p}</span>
          <span class="shrink-0 text-slate-400 w-12">${escapeHtml(def.label || "")}</span>
          <span class="h-1.5 flex-1 bg-slate-200 rounded-full overflow-hidden"><span class="block h-full bg-indigo-400" style="width:${pct}%"></span></span>
          <span class="shrink-0 tabular-nums text-slate-600 w-14 text-right">${s.correct}/${s.total}</span>
        </div>`;
      }).join("");
      if (!rows) return "";
      return `<div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-2">
        <p class="text-xs font-bold text-slate-700">🧩 難易度別の内訳</p>
        ${rows}
        <p class="text-[10px] text-slate-400 leading-relaxed">Part ごとの難易度（基礎→難関）を重みとして採点しています。${escapeHtml(mockModelNote(rep))}</p>
      </div>`;
    }

    // 志望校ロードマップの志望校でも判定を出す（未ログイン・オフラインでも）
    function mockRenderRoadmapJudge(rep) {
      const rm = userData.roadmap;
      if (!rm || !rm.label) return "";
      const j = mockJudgeFor({ groupName: rm.label, tier: rm.tier, percentileWithin: null }, rep);
      const gap = mockJudgeGap({ tier: rm.tier }, rep);
      return `<div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-1">
        <p class="text-xs font-bold text-slate-700">🎯 志望校判定（ロードマップ）</p>
        <div class="border rounded-xl p-3 ${j.cls}">
          <div class="flex items-center justify-between gap-2"><p class="text-[11px] font-extrabold truncate">${escapeHtml(rm.label)}</p><span class="text-[11px] font-extrabold border rounded-md px-1.5 py-0.5 bg-white/70">${j.label}</span></div>
          <p class="text-[10px] mt-1">${escapeHtml(j.note)}</p>
          ${gap ? `<p class="text-[10px] font-extrabold mt-1">${escapeHtml(gap.label)}</p>` : ""}
        </div>
        <button type="button" onclick="openRoadmap()" class="w-full mt-1 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-[10px] font-bold rounded-lg cursor-pointer">ロードマップで今日の計画を見る</button>
      </div>`;
    }

    function mockModelNote(rep) {
      const v = mockDeviationView(rep);
      if (!v.model) return "";
      return `難易度つき採点（3PL/EAP）: 偏差値 ${v.dev}（目安 ${v.lo}–${v.hi}）／ 使用 ${v.model.scored} 問`;
    }

    // RPC が使えないときのフォールバック（難易度モデルがあればそれを使う）
    function mockBuildLocalReport(exam, result) {
      const total = Math.max(1, Number(result && result.total) || 1);
      const score = Number(result && result.score) || 0;
      const theory = mockTheoryMeanForExam(exam);
      const p = Math.min(0.95, Math.max(0.05, theory / total));
      const sd = Math.max(Math.sqrt(total * p * (1 - p)), Math.max(total * 0.06, 2));
      const legacy = Math.round(Math.min(75, Math.max(25, 50 + 10 * (score - theory) / sd)) * 10) / 10;
      const model = mockModelScore(result);
      return {
        ok: true, local: true,
        stats: {
          n: 1, n_all: 1, n_late: result && result.is_late ? 1 : 0, mean: score,
          trimmed_mean: score, theory_mean: Math.round(theory * 10) / 10,
          hybrid_mean: Math.round(theory * 10) / 10, sd_sample: 0,
          sd_effective: Math.round(sd * 100) / 100,
          provisional: !model, model: !!model, lo: model ? model.lo : null, hi: model ? model.hi : null
        },
        me: { result: result, rank: null, percentile: null, deviation: model ? model.deviation : legacy, model: model, provisional: !model },
        groups: [], allGroups: []
      };
    }

    // ---- 読み込み（ログイン不要） ----
    // 1) 未ログインでも読める公開スケジュール RPC（問題IDは受験時間内だけ返る）
    // 2) RPC 未適用ならログイン時のみ mock_exams を直接 SELECT
    // 3) どちらも無理なら端末内の練習模試を出す
    async function loadMockExams() {
      mockBusy = true;
      mockExamsError = "";
      mockScheduleNote = "";
      let rows = null;
      if (supabaseClient) {
        try {
          const rpc = await supabaseClient.rpc("get_mock_exam_schedule");
          if (!rpc.error && Array.isArray(rpc.data)) {
            rows = rpc.data;
          } else if (rpc.error && rpc.error.code === "PGRST202") {
            if (mockIsReady()) {
              const { data, error } = await supabaseClient.from("mock_exams")
                .select("*").order("start_at", { ascending: false }).limit(30);
              if (error) throw error;
              rows = Array.isArray(data) ? data : [];
            } else {
              mockScheduleNote = "公開スケジュール用 RPC が未適用のため、端末内の練習模試を表示しています（supabase/migration_mock_public.sql を実行すると全国模試が表示されます）。";
            }
          } else if (rpc.error) {
            throw rpc.error;
          }
        } catch (e) {
          console.warn("[mock] load exams", e);
          mockScheduleNote = (e && (e.code === "42P01" || /does not exist/i.test(String(e.message || ""))))
            ? "Supabase に模試スキーマがまだ適用されていません（supabase/schema.sql を実行してください）。端末内の練習模試を表示しています。"
            : "模試の開催予定を取得できませんでした（通信状況を確認してください）。端末内の練習模試を表示しています。";
        }
      }
      const real = Array.isArray(rows) ? rows : [];
      const practice = mockBuildOfflineExam();
      mockExamsCache = (practice.question_ids || []).length ? real.concat([practice]) : real;
      if (!real.length && !mockScheduleNote) {
        mockScheduleNote = supabaseClient
          ? "今は公開中の全国模試がないため、端末内の練習模試を表示しています。"
          : "Supabase 未設定のため、端末内の練習模試を表示しています。全国模試はオンライン時に表示されます。";
      }
      mockExamsLoaded = true;
      mockBusy = false;
      mockRenderHomeBanner();
      renderMockExamScreen();
    }

    // ---- 共有リンク（?mock=<examId>） ----
    let pendingMockExamId = "";

    function buildMockExamUrl(examId) {
      return `${window.location.origin}${window.location.pathname}?mock=${encodeURIComponent(examId)}`;
    }

    async function shareMockExamLink(examId) {
      const id = examId || (mockCurrentExam() && mockCurrentExam().id);
      if (!id) return;
      const exam = mockExamsCache.find(e => e.id === id);
      const url = buildMockExamUrl(id);
      const title = exam ? `LEAP 全国一斉模試「${exam.title}」` : "LEAP 全国一斉模試";
      if (navigator.share) {
        try {
          await navigator.share({ title: "LEAP 全国一斉模試", text: `${title}に挑戦しよう！`, url });
          return;
        } catch (e) {
          if (e && e.name === "AbortError") return;
        }
      }
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(url);
        } else {
          window.prompt("このリンクを共有してください", url);
          return;
        }
        showToast("模試リンクをコピーしました");
      } catch (e) {
        window.prompt("このリンクを共有してください", url);
      }
    }

    // 共有リンクで開かれたときは、ログイン状態が整うまで少し待ってから模試を開く
    function checkMockExamLink() {
      let params;
      try { params = new URLSearchParams(window.location.search); } catch (e) { return; }
      const id = params.get("mock");
      if (!id) return;
      pendingMockExamId = id;
      // 再読み込みで再実行されないよう URL からは取り除く
      try {
        params.delete("mock");
        const q = params.toString();
        history.replaceState(history.state, "", window.location.pathname + (q ? `?${q}` : "") + window.location.hash);
      } catch (e) {}
    }

    // 共有リンクはログイン不要で開く（Supabase のクライアント初期化だけ待つ）
    function scheduleLinkedMockExam(attempt) {
      const n = attempt || 0;
      if (!pendingMockExamId) return;
      if (typeof supabaseClient !== "undefined" && supabaseClient) {
        openLinkedMockExam();
        return;
      }
      if (n < 8) {
        setTimeout(() => scheduleLinkedMockExam(n + 1), 700);
      } else {
        showToast("模試ページを開きます（端末内の練習模試を表示します）");
        pendingMockExamId = "";
        navigate("screen-mock-exam");
      }
    }

    async function openLinkedMockExam() {
      const id = pendingMockExamId;
      if (!id) return;
      pendingMockExamId = "";
      navigate("screen-mock-exam");
      try { await loadMockExams(); } catch (e) {}
      if (!mockExamsCache.some(e => e.id === id)) {
        showToast("この模試は終了したか、公開されていません");
        return;
      }
      await selectMockExam(id);
    }

    async function selectMockExam(id) {
      mockSelectedExamId = id;
      mockReport = null;
      mockReportError = "";
      mockMyResult = null;
      mockLocalReport = null;
      mockSubmitNote = "";
      mockEntryChoices = mockLoadDraft(id);
      const exam = mockCurrentExam();
      const local = mockLocalResult(id);
      if (local) {
        // 未ログイン・オフラインで保存した記録（ログイン中はクラウド結果を優先）
        mockMyResult = local;
        mockLocalReport = mockBuildOfflineReport(local);
      }
      renderMockExamScreen();
      if (!exam || exam.offline || !mockIsReady()) {
        if (local && exam && !exam.offline) {
          mockSubmitNote = "この端末に保存された記録です。ログインすると全国集計に提出できます。";
          renderMockExamScreen();
        }
        return;
      }
      try {
        const uid = cloudState.user.id;
        const [entryRes, resultRes] = await Promise.all([
          supabaseClient.from("mock_exam_entries").select("*").eq("exam_id", id).eq("user_id", uid).maybeSingle(),
          supabaseClient.from("mock_exam_results").select("*").eq("exam_id", id).eq("user_id", uid).maybeSingle()
        ]);
        if (entryRes.data && Array.isArray(entryRes.data.choices)) mockEntryChoices = entryRes.data.choices;
        if (resultRes.data) {
          mockMyResult = resultRes.data;
          mockLocalReport = null;
          mockClearLocalResult(id);
        } else if (local) {
          mockMyResult = local;
          mockLocalReport = mockBuildOfflineReport(local);
          mockSubmitNote = "端末に保存された記録があります。下の「全国集計に提出する」から提出できます。";
        } else {
          mockMyResult = null;
          mockLocalReport = null;
        }
      } catch (e) {
        console.warn("[mock] select exam", e);
      }
      await refreshMockReport(id);
      const latest = mockMyResult || (mockReport && mockReport.me && mockReport.me.result) || null;
      if (latest && exam) mockBackfillHistory(exam, latest);
      renderMockExamScreen();
    }

    async function refreshMockReport(id) {
      if (!mockIsReady()) return;
      try {
        const { data, error } = await supabaseClient.rpc("get_mock_exam_report", { p_exam_id: id });
        if (error) throw error;
        const rep = typeof data === "string" ? JSON.parse(data) : data;
        if (!rep || rep.ok === false) throw new Error((rep && rep.error) || "report_failed");
        mockReport = rep;
        mockReportError = "";
        mockLocalReport = null;
        if (rep.me && rep.me.result) mockMyResult = rep.me.result;
        if (Array.isArray(rep.me && rep.me.choices) && rep.me.choices.length) {
          mockEntryChoices = rep.me.choices;
          mockSaveDraft();
        }
      } catch (e) {
        console.warn("[mock] report", e);
        mockReport = null;
        mockReportError = "サーバー集計を取得できませんでした（schema.sql の RPC 適用を確認してください）。";
        const exam = mockCurrentExam();
        if (exam && mockMyResult && !(mockLocalReport && mockLocalReport.offline)) mockLocalReport = mockBuildLocalReport(exam, mockMyResult);
      }
    }

    // ---- エントリー操作 ----
    function mockSchoolCategories() {
      const list = [];
      (MOCK_FACULTIES || []).forEach(f => {
        const g = mockGroupDef(f.groupId) || {};
        if (g.category && !list.includes(g.category)) list.push(g.category);
      });
      return list;
    }

    function mockSchoolFilterMatch(f) {
      const g = mockGroupDef(f.groupId) || {};
      const flt = mockSchoolFilter || {};
      if (flt.category && g.category !== flt.category) return false;
      if (flt.tier && String(g.tier) !== String(flt.tier)) return false;
      const q = String(flt.query || "").trim().toLowerCase();
      if (q) {
        const hay = `${f.univ} ${f.faculty} ${g.name || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    }

    function mockSchoolFilteredFaculties() {
      return (MOCK_FACULTIES || []).filter(mockSchoolFilterMatch);
    }

    function mockSchoolUnivs(facs) {
      const list = [];
      (facs || []).forEach(f => { if (!list.includes(f.univ)) list.push(f.univ); });
      return list;
    }

    function mockFacultyOptions(facs) {
      return facs.map(f => {
        const g = mockGroupDef(f.groupId) || {};
        return `<option value="${escapeHtml(f.id)}">${escapeHtml(f.faculty)}（${escapeHtml(g.name || "")}）</option>`;
      }).join("");
    }

    // 絞り込み条件に合わせて「大学」「学部」セレクトを作り直す
    function renderMockSchoolSelectors(keepUniv) {
      const univSel = document.getElementById("mock-univ-select");
      const facSel = document.getElementById("mock-faculty-select");
      if (!univSel || !facSel) return;
      const facs = mockSchoolFilteredFaculties();
      const univs = mockSchoolUnivs(facs);
      const countEl = document.getElementById("mock-filter-count");
      if (countEl) countEl.textContent = `${univs.length}大学 ・ ${facs.length}学部`;
      if (!univs.length) {
        univSel.innerHTML = `<option value="">条件に合う大学がありません</option>`;
        facSel.innerHTML = `<option value="">絞り込み条件を変えてください</option>`;
        return;
      }
      const prev = keepUniv || univSel.value;
      const selected = univs.includes(prev) ? prev : univs[0];
      univSel.innerHTML = univs.map(u => `<option value="${escapeHtml(u)}"${u === selected ? " selected" : ""}>${escapeHtml(u)}</option>`).join("");
      facSel.innerHTML = mockFacultyOptions(facs.filter(f => f.univ === selected));
    }

    function renderMockFacultySelect() {
      const univSel = document.getElementById("mock-univ-select");
      const facSel = document.getElementById("mock-faculty-select");
      if (!univSel || !facSel) return;
      facSel.innerHTML = mockFacultyOptions(mockSchoolFilteredFaculties().filter(f => f.univ === univSel.value));
    }

    function onMockSchoolFilterChange() {
      const cat = document.getElementById("mock-filter-category");
      const tier = document.getElementById("mock-filter-tier");
      const q = document.getElementById("mock-filter-query");
      mockSchoolFilter = {
        category: cat ? cat.value : "",
        tier: tier ? tier.value : "",
        query: q ? q.value : ""
      };
      renderMockSchoolSelectors();
    }

    function clearMockSchoolFilter() {
      mockSchoolFilter = { category: "", tier: "", query: "" };
      const cat = document.getElementById("mock-filter-category");
      const tier = document.getElementById("mock-filter-tier");
      const q = document.getElementById("mock-filter-query");
      if (cat) cat.value = "";
      if (tier) tier.value = "";
      if (q) q.value = "";
      renderMockSchoolSelectors();
    }

    function addMockChoice() {
      const univSel = document.getElementById("mock-univ-select");
      const facSel = document.getElementById("mock-faculty-select");
      if (!univSel || !facSel) return;
      const faculty = (MOCK_FACULTIES || []).find(f => f.id === facSel.value);
      if (!faculty) return;
      if (mockEntryChoices.length >= 5) { showToast("志望校は5つまでです"); return; }
      if (mockEntryChoices.some(c => c.facultyId === faculty.id)) { showToast("同じ学部がすでに登録されています"); return; }
      mockEntryChoices.push(mockChoiceFromFaculty(faculty));
      mockSaveDraft();
      renderMockExamScreen();
    }

    function removeMockChoice(index) {
      mockEntryChoices = mockEntryChoices.filter((_, i) => i !== index);
      mockSaveDraft();
      renderMockExamScreen();
    }

    async function saveMockEntry() {
      const exam = mockCurrentExam();
      if (!exam) return;
      if (mockEntryChoices.length === 0) {
        showAlert({ title: "志望校を選んでください", message: "第1志望から1つ以上登録してください。", icon: "🏫" });
        return;
      }
      mockSaveDraft();
      if (!mockIsReady() || exam.offline) {
        showToast(exam.offline ? "🎯 練習模試では志望校エントリーは不要です" : "📝 志望校をこの端末に保存しました（ログインで全国集計へ）");
        renderMockExamScreen();
        return;
      }
      mockBusy = true;
      try {
        const { error } = await supabaseClient.from("mock_exam_entries").upsert({
          exam_id: exam.id,
          user_id: cloudState.user.id,
          choices: mockEntryChoices,
          updated_at: new Date().toISOString()
        }, { onConflict: "exam_id,user_id" });
        if (error) throw error;
        mockSaveDraft();
        showToast("📝 志望校をエントリーしました");
        await refreshMockReport(exam.id);
      } catch (e) {
        console.warn("[mock] save entry", e);
        showAlert({
          title: "エントリーできませんでした",
          message: "通信状況を確認するか、supabase/schema.sql の模試テーブルが適用されているか確認してください。",
          icon: "☁️"
        });
      } finally {
        mockBusy = false;
        renderMockExamScreen();
      }
    }

    // ---- 受験 ----
    function mockPoolForExam(exam) {
      const source = (exam && exam.subject === "kobun") ? KOBUN_SOURCE : LEAP_SOURCE;
      const map = new Map(source.map(w => [Number(w.id), w]));
      return ((exam && exam.question_ids) || []).map(id => map.get(Number(id))).filter(Boolean);
    }

    // ---- 弱点分析（解答ログから Part 別正答率・誤答を組み立てる） ----
    function mockPartLabel(exam, part) {
      const n = Number(part);
      if (!Number.isFinite(n)) return "その他";
      if ((exam && exam.subject === "kobun") || n >= 100) return `${n - 100}章`;
      return `Part ${n}`;
    }

    // answers（[{ id, correct, sec }]）を単語データへ引き直す。全国集計・端末保存のどちらでも使える
    function mockAnswerWords(exam, result) {
      const source = (exam && exam.subject === "kobun") ? (KOBUN_SOURCE || []) : (LEAP_SOURCE || []);
      const map = new Map(source.map(w => [Number(w.id), w]));
      return ((result && Array.isArray(result.answers)) ? result.answers : [])
        .map(a => {
          const w = map.get(Number(a && a.id));
          if (!w) return null;
          return { word: w, correct: !!(a && a.correct), sec: Math.max(0, Number(a && a.sec) || 0) };
        })
        .filter(Boolean);
    }

    function mockBuildWeaknessAnalysis(exam, result) {
      const rows = mockAnswerWords(exam, result);
      if (!rows.length) return null;
      const partMap = new Map();
      rows.forEach(r => {
        const key = String(r.word.part == null ? "?" : r.word.part);
        if (!partMap.has(key)) partMap.set(key, { part: r.word.part, total: 0, correct: 0 });
        const p = partMap.get(key);
        p.total++;
        if (r.correct) p.correct++;
      });
      const partRows = Array.from(partMap.values())
        .map(p => Object.assign({}, p, { rate: Math.round(p.correct / p.total * 100) }))
        .sort((a, b) => a.rate - b.rate || b.total - a.total);
      const missed = rows.filter(r => !r.correct);
      return {
        rows: rows,
        partRows: partRows,
        missed: missed,
        accuracy: Math.round((rows.length - missed.length) / rows.length * 100)
      };
    }

    function mockRenderWeaknessCard(exam, result) {
      const an = mockBuildWeaknessAnalysis(exam, result);
      if (!an) return "";
      const barColor = (rate) => rate >= 80 ? "bg-emerald-500" : rate >= 60 ? "bg-amber-400" : "bg-rose-500";
      const partHtml = an.partRows.map(p => `<div class="space-y-0.5">
        <div class="flex items-center justify-between text-[10px] font-bold text-slate-600">
          <span>${escapeHtml(mockPartLabel(exam, p.part))}</span>
          <span class="tabular-nums">${p.correct}/${p.total} ・ ${p.rate}%</span>
        </div>
        <div class="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
          <span class="block h-1.5 rounded-full ${barColor(p.rate)}" style="width:${Math.max(4, Math.min(100, p.rate))}%"></span>
        </div>
      </div>`).join("");
      const missHtml = an.missed.slice(0, 12).map(r => `<div class="flex items-start justify-between gap-2 bg-rose-50/60 border border-rose-100 rounded-lg px-2.5 py-1.5">
        <div class="min-w-0">
          <p class="text-[11px] font-extrabold text-slate-800 truncate">${escapeHtml(r.word.word)}<span class="text-[9px] text-slate-400 ml-1">#${r.word.id}</span></p>
          ${(typeof wordIpa === "function" && wordIpa(r.word)) ? `<p class="text-[9px] text-slate-400 tracking-wide truncate">[${escapeHtml(wordIpa(r.word))}]</p>` : ""}
          <p class="text-[10px] text-slate-500 truncate">${escapeHtml(r.word.meaning || "")}</p>
        </div>
        <span class="shrink-0 text-[9px] font-bold text-rose-700">${escapeHtml(mockPartLabel(exam, r.word.part))}</span>
      </div>`).join("");
      const weakest = an.partRows[0];
      const advice = weakest
        ? `${mockPartLabel(exam, weakest.part)} が最も弱い領域です（${weakest.correct}/${weakest.total}問正解）。この範囲を重点的に復習しましょう。`
        : "";
      return `<div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-3">
        <div class="flex items-center justify-between gap-2">
          <p class="text-xs font-bold text-slate-700">🔍 弱点分析レポート</p>
          <span class="text-[10px] font-extrabold px-2 py-0.5 rounded-full border text-slate-700 bg-slate-50 border-slate-300">解答 ${an.rows.length}問</span>
        </div>
        <p class="text-[11px] text-slate-600 font-bold">${an.missed.length ? `誤答 ${an.missed.length}問 ・ 分野別の正答率は下記のとおりです。` : "全問正解です。弱点は見つかりませんでした。"}</p>
        ${an.partRows.length > 1 ? `<div class="space-y-2">${partHtml}</div>` : `<div class="space-y-2">${partHtml}</div>`}
        ${advice ? `<p class="text-[11px] text-slate-700 font-bold bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 leading-relaxed">💡 ${escapeHtml(advice)}</p>` : ""}
        ${an.missed.length ? `<div class="space-y-1.5">
          <p class="text-[10px] font-bold text-slate-500">間違えた単語（${an.missed.length}問${an.missed.length > 12 ? "・先頭12件" : ""}）</p>
          ${missHtml}
          ${an.missed.length > 12 ? `<p class="text-[10px] text-slate-400">ほか ${an.missed.length - 12} 語は「🔥 間違いを復習」から確認できます。</p>` : ""}
        </div>` : ""}
      </div>`;
    }

    async function startMockExam() {
      let exam = mockCurrentExam();
      if (!exam) return;
      if (mockPhase(exam) !== "open") {
        showAlert({ title: "受験時間外です", message: "受験できるのは開始時刻から終了時刻までです。", icon: "⏰" });
        return;
      }
      // 公開スケジュール RPC は開始前 question_ids を返さないため、受験開始時に取り直す
      if (!exam.offline && !(Array.isArray(exam.question_ids) && exam.question_ids.length) && supabaseClient && !mockBusy) {
        await loadMockExams();
        exam = mockCurrentExam() || exam;
      }
      // 受験済みチェックは全国集計の回だけ（練習模試は何度でも挑戦可）
      if (mockMyResult && !exam.offline && mockIsReady()) {
        showAlert({ title: "この回は受験済みです", message: "1人1回までの受験です。成績表を確認してください。", icon: "✅" });
        return;
      }
      if (mockIsReady() && !exam.offline && mockEntryChoices.length === 0) {
        showAlert({ title: "志望校が未登録です", message: "先に第1志望を登録してエントリーしてください。", icon: "🏫" });
        return;
      }
      // 未保存のまま受験しても志望校別集計に入るよう、開始前にエントリーを確定する（ログイン時のみ）
      if (mockIsReady() && !exam.offline) {
        try {
          await supabaseClient.from("mock_exam_entries").upsert({
            exam_id: exam.id,
            user_id: cloudState.user.id,
            choices: mockEntryChoices,
            updated_at: new Date().toISOString()
          }, { onConflict: "exam_id,user_id" });
        } catch (e) {
          console.warn("[mock] pre-start entry save", e);
        }
      }
      const pool = mockPoolForExam(exam);
      if (!pool.length) {
        showAlert({ title: "問題が見つかりません", message: "この回の問題IDに対応する単語データがありません。", icon: "🔍" });
        return;
      }
      const minutes = Math.round((Number(exam.duration_sec) || 1500) / 60);
      const ok = await showConfirm({
        title: "模試を開始しますか？",
        message: `${exam.title}\n${pool.length}問 ・ 制限時間 ${minutes}分。\n開始するとタイマーは止まりません。終了時刻を過ぎた提出は参考記録になります。\n${mockIsReady() && !exam.offline ? "結果は全国集計に提出されます。" : "ログインしていないため、結果はこの端末に保存されます（全国順位・偏差値は出ません）。"}`,
        okText: "開始する",
        cancelText: "やめる",
        icon: "🏫",
        danger: false
      });
      if (!ok) return;
      if (exam.subject && exam.subject !== currentSubject) applySubject(exam.subject, { silent: true });
      mockExamCurrent = exam;
      mockExamStartedAt = Date.now();
      mockLastMistakes = [];
      mockLocalReport = null;
      mockSubmitNote = "";
      startQuizWithPool(pool, {
        mockExam: true,
        forceNormalStyle: true,
        durationSec: Number(exam.duration_sec) || 1500,
        mockQuestionCount: pool.length
      });
    }

    async function submitMockExamResult(exam, score, total, elapsedSec, answers, isLate) {
      if (!exam) return;
      mockSubmitNote = "";
      const payload = {
        score: Math.max(0, Math.round(Number(score) || 0)),
        total: Math.max(1, Math.round(Number(total) || 1)),
        elapsed_sec: Math.max(0, Math.round(Number(elapsedSec) || 0)),
        answers: Array.isArray(answers) ? answers : [],
        is_late: !!isLate,
        submitted_at: new Date().toISOString()
      };
      // 未ログイン・オフライン・練習模試は端末に保存する
      if (!mockIsReady() || exam.offline) {
        mockSaveLocalResult(exam.id, payload);
        mockMyResult = payload;
        mockLocalReport = mockBuildOfflineReport(payload);
        mockSubmitNote = exam.offline
          ? "練習模試の結果をこの端末に保存しました。"
          : "結果をこの端末に保存しました。ログインすると全国集計に提出できます。";
        mockRecordHistory(exam, payload);
        renderMockExamScreen();
        return;
      }
      try {
        const { error } = await supabaseClient.from("mock_exam_results").insert({
          exam_id: exam.id,
          user_id: cloudState.user.id,
          score: payload.score,
          total: payload.total,
          elapsed_sec: payload.elapsed_sec,
          answers: payload.answers,
          is_late: payload.is_late
        });
        if (error) {
          if (error.code === "23505") {
            mockSubmitNote = "この回はすでに受験済みのため、今回の記録は保存されていません（参考記録）。";
          } else {
            throw error;
          }
        } else {
          mockSubmitNote = isLate ? "終了時刻を過ぎた提出のため、参考記録（is_late）として保存しました。" : "";
          mockMyResult = payload;
          mockLocalReport = null;
          mockClearLocalResult(exam.id);
          showToast("📮 模試の成績を提出しました");
        }
      } catch (e) {
        console.warn("[mock] submit", e);
        mockSaveLocalResult(exam.id, payload);
        mockMyResult = payload;
        mockLocalReport = mockBuildOfflineReport(payload);
        mockSubmitNote = "成績を提出できませんでした（通信エラー）。結果をこの端末に保存しました。";
      }
      await refreshMockReport(exam.id);
      mockRecordHistory(exam, mockMyResult || payload);
      renderMockExamScreen();
    }

    // 未ログイン時に端末へ保存した記録を、ログイン後に全国集計へ提出する
    async function resubmitLocalMockResult() {
      const exam = mockCurrentExam();
      if (!exam || exam.offline) { showToast("提出できる記録がありません"); return; }
      const local = mockLocalResult(exam.id);
      if (!local) { showToast("提出できる記録がありません"); return; }
      if (!mockIsReady()) { showToast("ログインすると提出できます"); navigate("screen-social"); return; }
      mockSubmitNote = "";
      await submitMockExamResult(exam, local.score, local.total, local.elapsed_sec, local.answers, local.is_late);
    }

    // 保存済みの解答ログから誤答の単語を復元する（再読み込み後・別端末の記録でも復習できる）
    function mockSavedMistakes() {
      const exam = mockCurrentExam();
      const rep = mockReport || mockLocalReport;
      const result = mockMyResult || (rep && rep.me && rep.me.result) || null;
      if (!exam || !result) return [];
      return mockAnswerWords(exam, result).filter(r => !r.correct).map(r => r.word);
    }

    // 直近の受験で間違えた単語。無ければ保存済みの成績から組み立てる
    function mockMistakePool() {
      const live = (mockLastMistakes || []).filter(w => w && w.word);
      return live.length ? live : mockSavedMistakes();
    }

    function reviewMockMistakes() {
      const pool = mockMistakePool();
      if (!pool.length) { showToast("復習する誤答はありません"); return; }
      startQuizWithPool(pool, { forceNormalMode: true, forceNormalStyle: true, questionCount: pool.length });
    }

    // 模試の誤答を苦手単語（忘却曲線の復習対象）へまとめて登録する
    function registerMockMistakesToWeak() {
      const words = mockMistakePool();
      if (!words.length) { showToast("登録する誤答はありません"); return; }
      if (!userData.weakWords) userData.weakWords = {};
      const today = getTodayString();
      const nextDate = addDaysToDate(today, 1);
      let added = 0;
      words.forEach(w => {
        const cur = userData.weakWords[w.id];
        if (!cur) added++;
        userData.weakWords[w.id] = {
          id: w.id,
          word: w.word,
          meaning: w.meaning,
          count: (cur && Number(cur.count) || 0) + 1,
          stage: 1,
          nextReview: nextDate,
          lastReviewed: today,
          source: "mock"
        };
        if (userData.graduatedWords) delete userData.graduatedWords[w.id];
      });
      saveUserData();
      cloudPushSoon("quiz");
      showToast(`🔥 ${words.length}語を苦手に登録しました${added ? `（新規 ${added}語）` : ""}`);
      if (typeof updateUI === "function") updateUI();
    }

    // ---- 表示 ----
    function mockRenderExamList() {
      const wrap = document.getElementById("mock-exam-list");
      if (!wrap) return;
      const note = mockScheduleNote
        ? `<p class="text-[10px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 leading-relaxed">${escapeHtml(mockScheduleNote)}</p>`
        : "";
      const practice = mockExamsCache.find(e => e && e.offline);
      const practiceHtml = practice
        ? `<button type="button" onclick="selectMockExam('${practice.id}')" class="w-full text-left border rounded-xl px-3 py-2.5 transition cursor-pointer ${practice.id === mockSelectedExamId ? "border-indigo-400 bg-indigo-50" : "border-emerald-200 bg-emerald-50 hover:bg-emerald-100"}">
            <span class="flex items-center justify-between gap-2">
              <span class="text-[12px] font-extrabold text-emerald-900 truncate">🎯 ${escapeHtml(practice.title)}</span>
              <span class="shrink-0 text-[9px] font-extrabold border rounded-full px-1.5 py-0.5 text-emerald-800 bg-white border-emerald-300">ログイン不要</span>
            </span>
            <span class="block text-[10px] text-emerald-700 mt-0.5 truncate">${escapeHtml(practice.range_label || "")} ・ ${mockQuestionCount(practice)}問 ・ いつでも受験可</span>
            <span class="block text-[10px] text-emerald-600/80 mt-0.5">結果はこの端末に保存（全国集計なし）</span>
          </button>`
        : "";
      if (mockExamsError) {
        wrap.innerHTML = note + practiceHtml + `<p class="text-[11px] text-rose-600 leading-relaxed">${escapeHtml(mockExamsError)}</p>`;
        return;
      }
      const others = mockExamsCache.filter(e => e && !e.offline);
      if (!others.length) {
        wrap.innerHTML = note + practiceHtml + `<p class="text-[11px] text-slate-400">${mockBusy ? "読み込み中..." : "開催予定の全国模試はありません。"}</p>`;
        return;
      }
      const now = Date.now();
      const upcoming = others.filter(e => Date.parse(e.end_at) >= now)
        .sort((a, b) => Date.parse(a.start_at) - Date.parse(b.start_at));
      const past = others.filter(e => Date.parse(e.end_at) < now)
        .sort((a, b) => Date.parse(b.start_at) - Date.parse(a.start_at));
      wrap.innerHTML = note + practiceHtml + upcoming.concat(past).slice(0, 7).map(e => {
        const badge = mockExamBadge(e);
        const on = e.id === mockSelectedExamId;
        return `<button type="button" onclick="selectMockExam('${e.id}')" class="w-full text-left border rounded-xl px-3 py-2.5 transition cursor-pointer ${on ? "border-indigo-400 bg-indigo-50" : "border-slate-200 bg-slate-50 hover:bg-white"}">
          <span class="flex items-center justify-between gap-2">
            <span class="text-[12px] font-extrabold text-slate-800 truncate">${escapeHtml(e.title)}</span>
            <span class="shrink-0 text-[9px] font-extrabold border rounded-full px-1.5 py-0.5 ${badge[1]}">${badge[0]}</span>
          </span>
          <span class="block text-[10px] text-slate-500 mt-0.5 truncate">${escapeHtml(e.range_label || "")} ・ ${mockQuestionCount(e)}問</span>
          <span class="block text-[10px] text-slate-400 mt-0.5">${mockFormatDateTime(e.start_at)} 〜 ${mockFormatDateTime(e.end_at)}${mockReminderFor(e.id) ? ` ・ <span class="text-amber-700 font-bold">⏰ リマインド設定済み</span>` : ""}</span>
        </button>`;
      }).join("");
    }

    function mockRenderStatus(exam) {
      const status = document.getElementById("mock-exam-status");
      if (!status) return;
      const badge = mockExamBadge(exam);
      const minutes = Math.round((Number(exam.duration_sec) || 1500) / 60);
      status.innerHTML = `<div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-2">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <p class="text-sm font-extrabold text-slate-900">${escapeHtml(exam.title)}</p>
            <p class="text-[11px] text-slate-500 mt-0.5">${escapeHtml(exam.range_label || "")} ・ ${mockQuestionCount(exam)}問 ・ ${minutes}分</p>
          </div>
          <span class="shrink-0 text-[10px] font-extrabold border rounded-full px-2 py-0.5 ${badge[1]}">${badge[0]}</span>
        </div>
        <p class="text-[11px] text-slate-500">${mockFormatDateTime(exam.start_at)} 〜 ${mockFormatDateTime(exam.end_at)}</p>
        <p id="mock-countdown" class="text-xs font-extrabold text-slate-800 tabular-nums">-</p>
        <p class="text-[10px] text-slate-400 leading-relaxed">開始前はカウントダウンと志望校登録。期間内は${minutes}分の制限時間で受験できます。終了時刻を過ぎた提出は参考記録（is_late）になります。</p>
        ${mockIsReady() ? "" : `<p class="text-[10px] text-indigo-800 bg-indigo-50 border border-indigo-200 rounded-lg px-2 py-1.5 leading-relaxed">ログインなしでも受験できます。${exam.offline ? "この練習模試の結果は端末に保存されます。" : "結果は端末に保存され、ログインすると全国集計に提出できます。"}</p>`}
        ${exam.offline ? "" : `<div class="flex flex-wrap gap-1.5">
          <button type="button" onclick="shareMockExamLink('${exam.id}')" class="inline-flex items-center gap-1 px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-[11px] font-bold rounded-lg transition cursor-pointer">🔗 この模試のリンクを共有</button>
          <button type="button" onclick="toggleMockReminder('${exam.id}')" class="inline-flex items-center gap-1 px-3 py-1.5 ${mockReminderFor(exam.id) ? "bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-800" : "bg-white hover:bg-slate-50 border-slate-300 text-slate-700"} border text-[11px] font-bold rounded-lg transition cursor-pointer">${mockReminderFor(exam.id) ? "⏰ リマインド解除" : "⏰ リマインド設定"}</button>
        </div>`}
      </div>`;
    }

    function mockRenderEntrySection(exam) {
      const wrap = document.getElementById("mock-entry-section");
      if (!wrap) return;
      if (exam && exam.offline) {
        wrap.innerHTML = `<div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-1">
          <p class="text-xs font-bold text-slate-700">🎯 練習模試について</p>
          <p class="text-[11px] text-slate-500 leading-relaxed">端末内の単語から30問を出題します。志望校エントリーや全国順位はありません。結果はこの端末に保存されます。</p>
        </div>`;
        return;
      }
      const signedIn = mockIsReady();
      const facs = Array.isArray(MOCK_FACULTIES) ? MOCK_FACULTIES : [];
      if (!facs.length) {
        wrap.innerHTML = `<p class="text-[11px] text-rose-600">志望校マスタが読み込まれていません（mock_schools_data.js）。</p>`;
        return;
      }
      const locked = mockPhase(exam) === "closed";
      const lastUniv = mockEntryChoices.length ? mockEntryChoices[mockEntryChoices.length - 1].univ : "";
      const catOpts = mockSchoolCategories().map(c => `<option value="${escapeHtml(c)}"${mockSchoolFilter.category === c ? " selected" : ""}>${escapeHtml(c)}</option>`).join("");
      const tierOpts = [1, 2, 3, 4].map(t => `<option value="${t}"${String(mockSchoolFilter.tier) === String(t) ? " selected" : ""}>${escapeHtml(mockTierLabel(t))}</option>`).join("");
      const rows = mockEntryChoices.map((c, i) => `<div class="flex items-center gap-2 text-[11px] bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5">
        <span class="w-5 h-5 rounded-full bg-slate-900 text-white text-[10px] font-extrabold flex items-center justify-center shrink-0">${i + 1}</span>
        <span class="min-w-0 flex-1 truncate"><span class="font-bold text-slate-800">${escapeHtml(c.univ)}</span> ${escapeHtml(c.faculty)}</span>
        <span class="text-[9px] text-slate-400 shrink-0">${escapeHtml(c.groupName || "")}</span>
        ${locked ? "" : `<button type="button" onclick="removeMockChoice(${i})" class="text-slate-400 hover:text-rose-600 shrink-0 cursor-pointer">✕</button>`}
      </div>`).join("");
      wrap.innerHTML = `<div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-3">
        <div class="flex items-center justify-between gap-2">
          <p class="text-xs font-bold text-slate-700">志望校エントリー（第1〜第5志望）</p>
          <span class="text-[10px] font-bold text-slate-500">${mockEntryChoices.length}/5</span>
        </div>
        ${locked ? "" : `<div class="space-y-2">
          <div class="rounded-xl border border-slate-200 bg-slate-50 p-2.5 space-y-2">
            <p class="text-[10px] font-bold text-slate-500">🔎 大学を絞り込む</p>
            <input id="mock-filter-query" type="search" value="${escapeHtml(mockSchoolFilter.query)}" oninput="onMockSchoolFilterChange()" placeholder="大学名・学部名で検索（例: 工芸繊維）" class="w-full p-2 border border-slate-300 rounded-lg text-[11px] font-bold bg-white placeholder:font-normal">
            <div class="grid grid-cols-2 gap-2">
              <select id="mock-filter-category" onchange="onMockSchoolFilterChange()" class="w-full p-2 border border-slate-300 rounded-lg text-[11px] font-bold bg-white cursor-pointer">
                <option value="">すべてのカテゴリ</option>${catOpts}
              </select>
              <select id="mock-filter-tier" onchange="onMockSchoolFilterChange()" class="w-full p-2 border border-slate-300 rounded-lg text-[11px] font-bold bg-white cursor-pointer">
                <option value="">すべての難易度</option>${tierOpts}
              </select>
            </div>
            <div class="flex items-center justify-between gap-2">
              <span id="mock-filter-count" class="text-[10px] text-slate-400 tabular-nums"></span>
              <button type="button" onclick="clearMockSchoolFilter()" class="text-[10px] font-bold text-slate-500 hover:text-slate-900 transition cursor-pointer shrink-0">条件をクリア</button>
            </div>
          </div>
          <select id="mock-univ-select" onchange="renderMockFacultySelect()" class="w-full p-2.5 border border-slate-300 rounded-xl text-xs font-bold bg-white cursor-pointer"></select>
          <select id="mock-faculty-select" class="w-full p-2.5 border border-slate-300 rounded-xl text-xs font-bold bg-white cursor-pointer"></select>
          <button type="button" onclick="addMockChoice()" class="w-full py-2 bg-slate-900 hover:bg-slate-700 text-white text-[11px] font-bold rounded-xl transition cursor-pointer">＋ 志望校に追加</button>
        </div>`}
        <div class="space-y-1.5">${rows || `<p class="text-[11px] text-slate-400">まだ登録がありません。第1志望から追加してください。</p>`}</div>
        ${signedIn ? "" : `<p class="text-[10px] text-indigo-800 bg-indigo-50 border border-indigo-200 rounded-lg px-2 py-1.5 leading-relaxed">ログインなしでもエントリーと受験ができます（この端末に保存）。ログインすると全国集計の判定対象になります。</p>`}
        ${locked ? `<p class="text-[10px] text-slate-400">エントリーの受付は終了しました。</p>` : `<button type="button" onclick="saveMockEntry()" class="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold rounded-xl transition cursor-pointer">${signedIn ? "この内容でエントリーする" : "この端末に保存する"}</button>`}
        <p class="text-[10px] text-slate-400 leading-relaxed">集計・判定は「大学×文理（groupId）」単位。第1〜第5志望まで登録できます。</p>
      </div>`;
      if (!locked) renderMockSchoolSelectors(lastUniv);
    }

    function mockRenderActionSection(exam) {
      const wrap = document.getElementById("mock-action-section");
      if (!wrap) return;
      const phase = mockPhase(exam);
      const result = mockMyResult || (mockReport && mockReport.me && mockReport.me.result) || null;
      const minutes = Math.round((Number(exam.duration_sec) || 1500) / 60);
      const signedIn = mockIsReady();
      const offline = !!exam.offline;
      let html = "";
      if (result && !offline) {
        html = `<div class="bg-emerald-50 border border-emerald-200 rounded-xl p-4 space-y-1">
          <p class="text-xs font-extrabold text-emerald-900">✅ この回は受験済みです</p>
          <p class="text-[11px] text-emerald-700">${result.is_late ? "参考記録（終了時刻超過）" : "正規受験"} ・ 得点 ${Number(result.score) || 0}/${Number(result.total) || 0}</p>
          <p class="text-[10px] text-emerald-600">${signedIn ? "成績表は下に表示しています。" : "端末に保存した記録です。ログイン後に「全国集計に提出する」から提出できます。"}</p>
        </div>`;
      } else if (phase === "before") {
        html = `<div class="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
          <p class="text-xs font-bold text-slate-700">開始前です</p>
          <p class="text-[11px] text-slate-500 leading-relaxed">志望校（第1〜第5）を登録して待ちましょう。開始時刻になると受験ボタンが有効になります。</p>
        </div>`;
      } else if (phase === "open") {
        const needsEntry = signedIn && !offline && mockEntryChoices.length === 0;
        const disabled = mockBusy || needsEntry;
        html = `<div class="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
          <p class="text-xs font-bold text-slate-700">受験受付中</p>
          <p class="text-[11px] text-slate-500 leading-relaxed">${mockQuestionCount(exam)}問 ／ 制限時間 ${minutes}分。途中退出しても制限時間は進みます。</p>
          ${needsEntry ? `<p class="text-[11px] font-bold text-rose-600">先に志望校を1つ以上登録してください。</p>` : ""}
          ${signedIn ? "" : `<p class="text-[10px] text-indigo-800 bg-indigo-50 border border-indigo-200 rounded-lg px-2 py-1.5 leading-relaxed">ログインなしで受験できます。${offline ? "採点結果はこの端末に保存されます。" : "結果は端末に保存され、あとでログインすると全国集計に提出できます。"}</p>`}
          <button type="button" onclick="startMockExam()" ${disabled ? "disabled" : ""} class="w-full py-3.5 ${disabled ? "bg-slate-300 text-white cursor-not-allowed" : "bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"} font-bold rounded-xl transition">🏫 模試を開始する</button>
        </div>`;
      } else {
        html = `<div class="bg-slate-50 border border-slate-200 rounded-xl p-4"><p class="text-xs font-bold text-slate-600">この回の受験期間は終了しました</p><p class="text-[11px] text-slate-400 mt-1">結果の集計は終了後に確定します。</p></div>`;
      }
      wrap.innerHTML = html;
    }

    function mockJudgeFor(group, rep) {
      const stats = (rep && rep.stats) || {};
      const model = (rep && rep.me && rep.me.model) || null;
      const devRaw = rep && rep.me ? rep.me.deviation : null;
      // モデル推定があるときは信頼区間の下限で判定する（1回の出来で過大評価しない）
      const dev = model ? Number(model.lo) : ((devRaw === null || devRaw === undefined || devRaw === "") ? NaN : Number(devRaw));
      const provisional = !model && (!!stats.provisional || !!(group && group.provisional) || !!(rep && rep.local));
      if (!Number.isFinite(dev)) {
        return { label: "判定保留", cls: "text-slate-700 bg-slate-50 border-slate-300", note: "偏差値を算出できませんでした" };
      }
      if (provisional) {
        return {
          label: "判定保留（暫定）",
          cls: "text-amber-800 bg-amber-50 border-amber-300",
          note: `受験者数 N=${Number(stats.n) || 0}（5未満）のため参考値。データが増えると判定が安定します。`
        };
      }
      const tier = Number(group && group.tier) || Number((userData.roadmap || {}).tier) || 3;
      const classes = {
        A: "text-emerald-800 bg-emerald-50 border-emerald-300",
        B: "text-sky-800 bg-sky-50 border-sky-300",
        C: "text-amber-800 bg-amber-50 border-amber-300",
        D: "text-rose-800 bg-rose-50 border-rose-300"
      };
      const judged = (typeof LeapMockScore !== "undefined")
        ? LeapMockScore.judgeTier(tier, dev, { percentileWithin: group && group.percentileWithin })
        : null;
      const labels = ["A（合格圏）", "B（挑戦圏）", "C（要強化）", "D（基礎固め）"];
      const label = judged ? judged.label : labels[3];
      const grade = judged ? judged.grade : "D";
      return {
        label: label,
        cls: classes[grade] || classes.D,
        note: `tier ${tier}${mockTierLabel(tier) ? `（${mockTierLabel(tier)}）` : ""}基準 ／ 偏差値（下限）${Math.round(dev * 10) / 10}${model ? `（推定 ${model.deviation}）` : ""}`
      };
    }

    // 合格圏（A）まであと何ポイントの偏差値が必要か
    function mockJudgeGap(group, rep) {
      const model = rep && rep.me && rep.me.model;
      const raw = model ? model.lo : (rep && rep.me ? rep.me.deviation : null);
      if (raw === null || raw === undefined || raw === "") return null;
      const dev = Number(raw);
      if (!Number.isFinite(dev)) return null;
      const tier = Number(group && group.tier) || 3;
      const th = MOCK_JUDGE_THRESHOLDS[tier] || MOCK_JUDGE_THRESHOLDS[3];
      const need = Number(th[0]);
      const gap = Math.round((need - dev) * 10) / 10;
      if (gap > 0) return { gap: gap, need: need, label: `合格圏（A）まで あと偏差値 ${gap}` };
      return { gap: 0, need: need, label: "合格圏（A）に到達しています" };
    }

    function mockRenderReportSection(exam) {
      const wrap = document.getElementById("mock-report-section");
      if (!wrap) return;
      const rep = mockReport || mockLocalReport;
      const result = mockMyResult || (rep && rep.me && rep.me.result) || null;
      const parts = [];
      // 端末内採点などモデルが未計算なら Worker で推定し、計算中はスケルトンを表示する
      if (result && !(rep && rep.me && rep.me.model)) {
        mockScheduleAbilityModel(result);
        const key = mockModelKey(result);
        if (key && mockAbilityPending[key]) {
          wrap.innerHTML = `<div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-3" role="status" aria-live="polite">
            <p class="text-xs font-bold text-indigo-700">📊 能力値を多次元解析中...</p>
            <div class="grid grid-cols-3 gap-2"><div class="h-16 bg-slate-100 rounded-xl animate-pulse"></div><div class="h-16 bg-slate-100 rounded-xl animate-pulse"></div><div class="h-16 bg-slate-100 rounded-xl animate-pulse"></div></div>
            <div class="h-3 bg-slate-100 rounded-full animate-pulse"></div>
            <div class="h-3 w-2/3 bg-slate-100 rounded-full animate-pulse"></div>
          </div>`;
          return;
        }
      }

      // 端末内採点（未ログイン・オフライン・練習模試）
      if (rep && rep.offline && rep.me && rep.me.result) {
        const r = rep.me.result;
        const offTotal = Math.max(1, Number(r.total) || 1);
        const offScore = Number(r.score) || 0;
        const offAcc = Math.round(offScore / offTotal * 100);
        const offSec = Math.max(0, Number(r.elapsed_sec) || 0);
        const offMin = Math.floor(offSec / 60);
        const offRest = String(offSec % 60).padStart(2, "0");
        const view = mockDeviationView(rep);
        wrap.innerHTML = `<div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-3">
          <div class="flex items-center justify-between gap-2">
            <p class="text-xs font-bold text-slate-700">📝 端末内の採点結果</p>
            <span class="text-[10px] font-extrabold px-2 py-0.5 rounded-full border text-slate-700 bg-slate-50 border-slate-300">オフライン記録</span>
          </div>
          <div class="grid grid-cols-2 gap-2 text-center">
            <div class="bg-slate-50 rounded-xl p-2"><p class="text-[10px] font-bold text-slate-400">得点</p><p class="text-xl font-extrabold text-slate-900 tabular-nums">${offScore}<span class="text-[11px] text-slate-400">/${offTotal}</span></p></div>
            <div class="bg-slate-50 rounded-xl p-2"><p class="text-[10px] font-bold text-slate-400">正答率</p><p class="text-xl font-extrabold text-emerald-700 tabular-nums">${offAcc}<span class="text-[11px] text-slate-400">%</span></p></div>
            <div class="bg-indigo-50 rounded-xl p-2"><p class="text-[10px] font-bold text-indigo-500">偏差値</p><p class="text-xl font-extrabold text-indigo-700 tabular-nums">${view.dev === null ? "-" : view.dev}</p><p class="text-[9px] font-bold text-indigo-500">${view.model ? `目安 ${view.lo}–${view.hi}` : "参考"}</p></div>
            <div class="bg-slate-50 rounded-xl p-2"><p class="text-[10px] font-bold text-slate-400">所要時間</p><p class="text-xl font-extrabold text-indigo-700 tabular-nums">${offMin}<span class="text-[11px] text-slate-400">分${offRest}秒</span></p></div>
          </div>
          ${mockRenderDifficultyCard(rep)}
          ${mockRenderRoadmapJudge(rep)}
          ${mockRenderWeaknessCard(exam, r)}
          ${mockRenderTimeCard(exam, r)}
          ${mockRenderNoteCard(exam)}
          ${mockRenderHistoryCard(exam)}
          ${r.is_late ? `<p class="text-[10px] font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1">終了時刻を過ぎた提出のため参考記録です。</p>` : ""}
          <p class="text-[10px] text-slate-400 leading-relaxed">${exam && exam.offline ? "この端末だけで採点する診断模試です。偏差値・志望校判定は難易度つきの目安で、全国順位はログイン時に全国一斉模試へ提出すると表示されます。" : "ログインすると全国集計に提出でき、偏差値・順位・志望校判定が表示されます。"}</p>
          ${(!mockIsReady() && supabaseClient) ? `<button type="button" onclick="openAccount()" class="w-full py-2.5 bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-bold rounded-xl transition cursor-pointer">☁️ ログインして全国順位も見る</button>` : ""}
          ${mockSubmitNote ? `<p class="text-[11px] font-bold text-indigo-800 bg-indigo-50 border border-indigo-200 rounded-lg px-3 py-2">${escapeHtml(mockSubmitNote)}</p>` : ""}
          ${(mockIsReady() && exam && !exam.offline) ? `<button type="button" onclick="resubmitLocalMockResult()" class="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold rounded-xl transition cursor-pointer">☁️ 全国集計に提出する</button>` : ""}
          <div class="grid grid-cols-2 gap-2">
            <button type="button" onclick="downloadMockResultImage()" class="py-2.5 bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-800 text-[11px] font-bold rounded-xl transition cursor-pointer">📸 結果カードを保存</button>
            <button type="button" onclick="reviewMockMistakes()" class="py-2.5 bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold rounded-xl transition cursor-pointer">🔥 間違いを復習</button>
            <button type="button" onclick="registerMockMistakesToWeak()" class="col-span-2 py-2.5 bg-white hover:bg-rose-50 border border-rose-300 text-rose-700 text-[11px] font-bold rounded-xl transition cursor-pointer">🧠 間違えた単語を苦手に登録</button>
          </div>
        </div>`;
        return;
      }

      if (result) {
        const stats = (rep && rep.stats) || {};
        const my = (rep && rep.me) || {};
        const view = mockDeviationView(rep);
        const model = view.model;
        const provisional = !model && (!!stats.provisional || !!(rep && rep.local));
        const dev = view.dev === null ? "-" : view.dev;
        const total = Math.max(1, Number(result.total) || 1);
        const score = Number(result.score) || 0;
        const pct = (my.percentile === null || my.percentile === undefined) ? "-" : my.percentile;
        const rank = (my.rank === null || my.rank === undefined) ? "-" : my.rank;
        const n = Number(stats.n) || 0;
        const pctileText = pct === "-" ? "-" : Math.max(0, Math.round(100 - Number(pct)));
        parts.push(`<div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-3">
          <div class="flex items-center justify-between gap-2">
            <p class="text-xs font-bold text-slate-700">📊 成績表</p>
            <span class="text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${(provisional || (model && n < 5)) ? "text-amber-800 bg-amber-50 border-amber-300" : "text-emerald-800 bg-emerald-50 border-emerald-300"}">${provisional ? "暫定（データ不足・参考値）" : (model && n < 5 ? "難易度モデル採点（参考）" : "確定集計")}</span>
          </div>
          <div class="grid grid-cols-3 gap-2 text-center">
            <div class="bg-slate-50 rounded-xl p-2"><p class="text-[10px] font-bold text-slate-400">偏差値</p><p class="text-2xl font-extrabold text-indigo-700 tabular-nums">${dev}</p>${model ? `<p class="text-[9px] font-bold text-indigo-500">目安 ${model.lo}–${model.hi}</p>` : ""}</div>
            <div class="bg-slate-50 rounded-xl p-2"><p class="text-[10px] font-bold text-slate-400">順位</p><p class="text-2xl font-extrabold text-slate-900 tabular-nums">${rank}<span class="text-xs font-bold text-slate-400">位</span></p><p class="text-[10px] text-slate-400">/ ${n}人</p></div>
            <div class="bg-slate-50 rounded-xl p-2"><p class="text-[10px] font-bold text-slate-400">上位</p><p class="text-2xl font-extrabold text-emerald-700 tabular-nums">${pctileText}<span class="text-xs font-bold text-slate-400">%</span></p></div>
          </div>
          <div class="flex items-center justify-between text-[11px] font-bold text-slate-600 bg-slate-50 rounded-lg px-3 py-2">
            <span>得点 ${score} / ${total}（${Math.round(score / total * 100)}%）</span>
            <span>${result.is_late ? "参考記録（is_late）" : "正規受験"}</span>
          </div>
          <div class="grid grid-cols-2 gap-x-2 gap-y-1 text-[10px] text-slate-500 leading-relaxed">
            <p>受験者数 N=<span class="font-bold text-slate-700">${n}</span>${Number(stats.n_late) ? `（参考記録 ${stats.n_late}件を除く）` : ""}</p>
            <p>集計単位: 全体</p>
            <p>平均 ${stats.mean} ／ トリム平均 ${stats.trimmed_mean}</p>
            <p>理論平均 ${stats.theory_mean} ／ 実効SD ${stats.sd_effective}${model ? " ／ 難易度モデル採点" : ""}</p>
          </div>
          ${mockSubmitNote ? `<p class="text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">${escapeHtml(mockSubmitNote)}</p>` : ""}
          ${rep && rep.local ? `<p class="text-[10px] text-rose-600">サーバー集計に接続できないため、理論平均だけを使った参考値を表示しています。</p>` : ""}
          <div class="grid grid-cols-2 gap-2">
            <button type="button" onclick="downloadMockResultImage()" class="py-2.5 bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-800 text-[11px] font-bold rounded-xl transition cursor-pointer">📸 結果カードを保存</button>
            <button type="button" onclick="reviewMockMistakes()" class="py-2.5 bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold rounded-xl transition cursor-pointer">🔥 間違いを復習</button>
            <button type="button" onclick="registerMockMistakesToWeak()" class="col-span-2 py-2.5 bg-white hover:bg-rose-50 border border-rose-300 text-rose-700 text-[11px] font-bold rounded-xl transition cursor-pointer">🧠 間違えた単語を苦手に登録</button>
          </div>
          ${(!mockIsReady() && supabaseClient) ? `<button type="button" onclick="openAccount()" class="w-full py-2.5 bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-bold rounded-xl transition cursor-pointer">☁️ ログインして順位も確定させる</button>` : ""}
          <button type="button" onclick="openMockFeedback()" class="w-full py-2 bg-white hover:bg-slate-50 border border-slate-200 text-slate-600 text-[10px] font-bold rounded-xl transition cursor-pointer">📮 この模試の感想を送る</button>
        </div>`);
        parts.push(mockRenderDifficultyCard(rep));
        parts.push(mockRenderRoadmapJudge(rep));
      } else {
        parts.push(`<div class="bg-white p-4 rounded-xl border border-dashed border-slate-300 text-center"><p class="text-2xl">🗓️</p><p class="text-xs font-bold text-slate-600 mt-1">まだ受験結果がありません</p><p class="text-[11px] text-slate-400 mt-0.5">受験期間内に挑戦すると、偏差値・順位・志望校判定が表示されます。</p></div>`);
      }

      if (result) parts.push(mockRenderWeaknessCard(exam, result));
      if (result) parts.push(mockRenderTimeCard(exam, result));
      if (result) parts.push(mockRenderNoteCard(exam));
      if (result) parts.push(mockRenderHistoryCard(exam));

      if (mockReportError && !result) {
        parts.push(`<p class="text-[11px] text-rose-600">${escapeHtml(mockReportError)}</p>`);
      }

      const groups = (rep && rep.groups) || [];
      if (groups.length) {
        parts.push(`<div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-2">
          <p class="text-xs font-bold text-slate-700">🎯 志望校判定</p>
          ${groups.map(g => {
            const j = mockJudgeFor(g, rep);
            const gap = mockJudgeGap(g, rep);
            return `<div class="border rounded-xl p-3 space-y-1 ${j.cls}">
              <div class="flex items-center justify-between gap-2">
                <p class="text-[11px] font-extrabold truncate">${escapeHtml(g.groupName || g.groupId)}</p>
                <span class="shrink-0 text-[11px] font-extrabold border rounded-md px-1.5 py-0.5 bg-white/70">${j.label}</span>
              </div>
              <p class="text-[10px] font-bold">集計単位: ${escapeHtml(g.unitLabel || "全体")} ／ 受験者数 N=${Number(g.applicants) || 0}</p>
              <p class="text-[10px]">志望者平均 ${g.avgScore === null || g.avgScore === undefined ? "-" : g.avgScore} ／ 志望者内 ${g.myRank === null || g.myRank === undefined ? "-" : g.myRank}位${g.percentileWithin === null || g.percentileWithin === undefined ? "" : `（上位${Math.max(0, Math.round(100 - Number(g.percentileWithin)))}%）`}</p>
              <p class="text-[10px] opacity-80">${j.note}</p>
              ${gap ? `<p class="text-[10px] font-extrabold bg-white/70 rounded-md px-1.5 py-1">${gap.gap > 0 ? "🎯 " : "✅ "}${escapeHtml(gap.label)}<span class="font-normal opacity-70">（A基準 偏差値${gap.need}）</span></p>` : ""}
            </div>`;
          }).join("")}
          <p class="text-[10px] text-slate-400 leading-relaxed">判定は偏差値・志望者内順位・大学tierの組み合わせ。N&lt;5 は「判定保留（暫定）」です。</p>
        </div>`);
      }

      const all = (rep && rep.allGroups) || [];
      if (all.length) {
        parts.push(`<div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-2">
          <p class="text-xs font-bold text-slate-700">🏫 全大学×文理群の目安一覧（${all.length}群）</p>
          <div class="space-y-2 max-h-72 overflow-y-auto">
            ${all.map((g, i) => {
              const cat = (mockGroupDef(g.groupId) || {}).category || g.category || "その他";
              const prevDef = i > 0 ? (mockGroupDef(all[i - 1].groupId) || {}) : {};
              const prevCat = i > 0 ? (prevDef.category || all[i - 1].category || "その他") : "";
              const head = cat !== prevCat ? `<p class="text-[10px] font-extrabold text-slate-500 pt-1">${escapeHtml(cat)}</p>` : "";
              return head + `<div class="flex items-center justify-between gap-2 text-[10px] bg-slate-50 border border-slate-100 rounded-lg px-2.5 py-1.5">
              <span class="min-w-0 truncate font-bold text-slate-700">${escapeHtml(g.groupName || g.groupId)}</span>
              <span class="shrink-0 text-slate-500 tabular-nums">志望 ${Number(g.applicants) || 0}人 ／ 平均 ${g.avgScore === null || g.avgScore === undefined ? "-" : g.avgScore}${g.provisional ? "（参考）" : ""}</span>
            </div>`;
            }).join("")}
          </div>
        </div>`);
      }

      wrap.innerHTML = parts.join("");
    }

    function startMockCountdown(exam) {
      stopMockCountdown();
      const tick = () => {
        const el = document.getElementById("mock-countdown");
        if (!el) return;
        const phase = mockPhase(exam);
        if (phase === "before") el.textContent = `⏳ 開始まで ${mockFormatCountdown(Date.parse(exam.start_at) - Date.now())}`;
        else if (phase === "open") el.textContent = `🔴 終了まで ${mockFormatCountdown(Date.parse(exam.end_at) - Date.now())}`;
        else el.textContent = "終了済み";
        if (mockCountdownPhase && phase !== mockCountdownPhase) {
          mockCountdownPhase = phase;
          renderMockExamScreen();
        } else {
          mockCountdownPhase = phase;
        }
      };
      tick();
      mockCountdownTimer = setInterval(tick, 1000);
    }

    function stopMockCountdown() {
      if (mockCountdownTimer) { clearInterval(mockCountdownTimer); mockCountdownTimer = null; }
    }

    function renderMockExamScreen() {
      const notice = document.getElementById("mock-auth-notice");
      const main = document.getElementById("mock-main");
      if (!notice || !main) return;
      // ログインしていなくても受験できる（全国集計への提出だけがログイン限定）
      notice.className = "";
      main.classList.remove("hidden");
      if (mockIsReady()) {
        notice.innerHTML = `<p class="text-[11px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2 leading-relaxed">✅ ログイン中：結果は全国集計に提出され、偏差値・順位・志望校判定が確定します。</p>`;
      } else if (supabaseClient) {
        notice.innerHTML = `<div class="bg-indigo-50 border border-indigo-200 rounded-2xl p-4 space-y-2">
          <p class="text-sm font-bold text-indigo-900">🚀 ログインなしで受験できます</p>
          <p class="text-[11px] text-indigo-800 leading-relaxed">模試の受験・採点・復習はこのまま使えます。ログインすると結果が全国集計に提出され、偏差値・順位・志望校判定が表示されます。</p>
          <button type="button" onclick="openAccount()" class="px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold rounded-xl transition cursor-pointer">ログインして全国集計に参加</button>
        </div>`;
      } else {
        notice.innerHTML = `<div class="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-1">
          <p class="text-sm font-bold text-amber-900">🎯 いつでも実力診断模試</p>
          <p class="text-[11px] text-amber-800 leading-relaxed">この端末では Supabase が未設定のため全国集計は使えませんが、Part 1〜5 を均等に混ぜた診断模試（30問・20分）を受験できます。難易度つき採点で偏差値・志望校判定の目安が出ます。</p>
        </div>`;
      }
      if (!mockExamsLoaded && !mockBusy) loadMockExams();
      mockRenderExamList();
      const exam = mockCurrentExam();
      const detail = document.getElementById("mock-exam-detail");
      if (!exam) {
        if (detail) detail.classList.add("hidden");
        return;
      }
      if (detail) detail.classList.remove("hidden");
      mockRenderStatus(exam);
      mockRenderEntrySection(exam);
      mockRenderActionSection(exam);
      mockRenderReportSection(exam);
      startMockCountdown(exam);
    }

    // 結果カード（html2canvas）に模試成績を流し込んで保存する
    async function downloadMockResultImage() {
      const exam = mockCurrentExam();
      const rep = mockReport || mockLocalReport;
      if (!exam || !rep || !rep.me || !rep.me.result) { showToast("成績表がまだありません"); return; }
      const card = document.getElementById("result-share-card");
      if (!card || typeof html2canvas !== "function") { showToast("この端末では画像生成に対応していません"); return; }
      const result = rep.me.result;
      const total = Math.max(1, Number(result.total) || 1);
      const score = Number(result.score) || 0;
      const accuracy = Math.round(score / total * 100);
      const setText = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
      setText("shc-kicker", "MOCK EXAM RESULT");
      setText("shc-title", getFullTitle());
      setText("shc-title-note", exam.title || "全国一斉模試");
      setText("shc-level", `Lv.${userData.level}`);
      setText("shc-player-title", getFullTitle());
      const devView = mockDeviationView(rep);
      setText("shc-exp", `偏差値 ${devView.dev === null ? "-" : devView.dev}`);
      setText("shc-rate", String(accuracy));
      setText("shc-rate-small", String(accuracy));
      setText("shc-score", String(score));
      setText("shc-score-total", `/${total}`);
      setText("shc-combo", "-");
      setText("shc-coins", result.is_late ? "参考記録" : "正規受験");
      setText("shc-range", `${exam.range_label || exam.title || ""}${rep.stats ? `・N=${rep.stats.n || 0}` : ""}`);
      setText("shc-date", getTodayString().replace(/-/g, "."));
      const avatar = document.getElementById("shc-avatar");
      if (avatar) applyFrameStyle(avatar, userData.equippedFrame, "shc-avatar-tile");
      const delta = document.getElementById("shc-delta");
      if (delta) delta.className = "shc-delta shc-hidden";
      const streak = document.getElementById("shc-streak");
      if (streak) streak.classList.add("shc-hidden");
      const list = document.getElementById("shc-mistakes");
      if (list) list.innerHTML = "";
      const mistakePool = mockMistakePool();
      const mistakes = mistakePool.slice(0, 6);
      const wrap = document.getElementById("shc-mistakes-wrap");
      if (wrap) wrap.classList.toggle("shc-hidden", mistakes.length === 0);
      setText("shc-mistakes-count", mistakes.length ? `${mistakePool.length} 語` : "");
      mistakes.forEach(w => {
        if (!list) return;
        const li = document.createElement("li");
        li.className = "shc-mistake";
        li.innerHTML = `<span class="shc-mistake-word">${escapeHtml(w.word)}<span class="shc-mistake-id">#${w.id}</span></span>`
          + `<span class="shc-mistake-meaning">${escapeHtml(w.meaning || "")}</span>`;
        list.appendChild(li);
      });
      showToast("スクリーンショットを生成中...");
      try {
        if (document.fonts && document.fonts.ready) await document.fonts.ready;
        const canvas = await html2canvas(card, {
          scale: 2, backgroundColor: null, logging: false, useCORS: true,
          width: 440, height: card.offsetHeight, windowWidth: 440, windowHeight: card.offsetHeight
        });
        const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
        if (!blob) { showToast("結果カードを生成できませんでした"); return; }
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `LEAP_Mock_${Date.now()}.png`;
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
