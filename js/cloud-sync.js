/* provides: Supabase 認証・クラウド同期・フレンド（設定・OAuth ログイン・クラウド同期・共有・招待・フレンド比較）
   requires: core.js（currentSubject / LEAP_SOURCE / KOBUN_SOURCE / navigate / showToast / showAlert / showConfirm）
             supabase_config.js と Supabase JS v2 CDN（任意。未設定ならローカルのみで動作）
             mock-exam.js（scheduleLinkedMockExam）、index.html の userData / quizState / startQuizWithPool 等。
             いずれも呼び出し時の参照のみで、読み込み順には依存しない。
   note: index.html のインライン JS から Stage 2 として切り出し（コードは無改変）。 */
    // ============================================================
    // ☁️ Supabase: 認証・クラウド同期・フレンド
    // ============================================================
    // ▼▼ 設定: Supabase ダッシュボード → Project Settings → API の値をここへ ▼▼
    // 設定は supabase_config.js に集約（admin.html と共有）
    const SUPABASE_CONFIG = window.LEAP_SUPABASE_CONFIG || { url: "", anonKey: "" };
    // ▲▲ 未設定でもエラーにならず、従来のローカルモードで動作する ▲▲

    // プロバイダを増やすときはこの配列に追加するだけでログインボタンが増える。
    // LINE は Supabase の組み込みプロバイダではなく、Custom OAuth Provider「custom:line」として設定する。
    const OAUTH_PROVIDERS = [
      { id: "google", label: "Google でログイン", icon: "🔵", className: "bg-slate-900 hover:bg-slate-800 text-white" },
      { id: "custom:line", label: "LINE でログイン", icon: "💬", className: "bg-[#06C755] hover:bg-[#05b34c] text-white" }
    ];

    const CLOUD_META_KEY = "LEAP_CLOUD_META_V1";
    const CLOUD_SHARE_KEY = "LEAP_CLOUD_SHARE_DETAILS_V1";
    const CLOUD_NAME_KEY = "LEAP_CLOUD_DISPLAY_NAME_V1";
    const CLOUD_INVITE_KEY = "LEAP_PENDING_INVITE_V1";
    const GOAL_PENDING_KEY = "LEAP_FRIEND_GOALS_PENDING_V1";
    const GOAL_REWARDED_KEY = "LEAP_FRIEND_GOAL_REWARDS_V1";
    const BATTLE_REWARDED_KEY = "LEAP_FRIEND_BATTLE_REWARDS_V1";
    const PENDING_REALTIME_KEY = "LEAP_PENDING_REALTIME_ROOM_V1";
    const FRIEND_CODE_RE = /^LEAP-[A-Z0-9]{4}$/;
    // Disk IO を減らすための間引き
    //   書き込み: 内容が変わっていなければ送らない。自動同期は最短 20 秒あける。
    //   読み取り: フレンド一覧（大きい user_data）は 60 秒間は読み直さない。
    const CLOUD_PUSH_MIN_INTERVAL_MS = 20000;
    const CLOUD_SOCIAL_CACHE_MS = 60000;

    let supabaseClient = null;
    const SUPABASE_READY = !!(SUPABASE_CONFIG.url && SUPABASE_CONFIG.anonKey
      && window.supabase && typeof window.supabase.createClient === "function");
    if (SUPABASE_READY) {
      try {
        supabaseClient = window.supabase.createClient(SUPABASE_CONFIG.url, SUPABASE_CONFIG.anonKey, {
          auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "pkce" }
        });
      } catch (e) {
        console.warn("[cloud] Supabase の初期化に失敗しました", e);
        supabaseClient = null;
      }
    }
    const CLOUD_ENABLED = !!supabaseClient;

    const cloudState = {
      user: null,
      profile: null,
      shareDetailedLogs: true,
      viewingSelf: false,
      syncing: false,
      pendingPush: false,
      lastSyncedAt: "",
      socialTab: "friends",
      rankingMetric: "exp",
      rankingPeriod: "week",
      rankingScope: "friends",
      rankingPart: "",
      globalRows: [],
      globalKey: "",
      globalLoading: false,
      globalError: "",
      praiseReady: false,
      myPraises: [],
      seasonStatus: null,
      seasonFetchedAt: 0,
      seasonLoading: false,
      seasonError: "",
      friends: [],
      goals: [],
      battles: [],
      teamTeams: [],
      teamBattleLoadedFor: "",
      teamBattleLoading: false,
      teamBattleError: "",
      teamBattleFetchedAt: 0,
      teamPollTimer: null,
      realtimeRoom: null,
      realtimeChannel: null,
      realtimeChannelRoomId: "",
      realtimeStartedRoomId: "",
      realtimeTimer: null,
      realtimePollTimer: null,
      pendingRealtimeRoom: "",
      incoming: [],
      outgoing: [],
      progressMap: {},
      profileMap: {},
      activeFriendId: null,
      bootstrapFor: null,
      pendingInvite: "",
      lastPushAt: 0,
      pushedFingerprint: "",
      socialLoadedAt: 0
    };
    let cloudConflictResolver = null;
    let cloudPushTimer = null;

    function cloudNum(v) { return (typeof v === "number" && isFinite(v)) ? v : 0; }
    // 送る内容の指紋。前回の書き込みと同じならネットワークを使わない。
    function cloudPushFingerprint(input) {
      let text = "";
      try { text = JSON.stringify(input); } catch (e) { text = String(Date.now()); }
      let h = 5381;
      for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
      return text.length + ":" + h;
    }
    // escapeHtml は js/core.js に集約（重複を解消）
    function getLocalDisplayName() { try { return (localStorage.getItem(CLOUD_NAME_KEY) || "").trim(); } catch (e) { return ""; } }
    function cloudDisplayName() {
      const custom = getLocalDisplayName();
      if (custom) return custom.slice(0, 40);
      return (((userData && userData.prefix) || "") + ((userData && userData.suffix) || "")).slice(0, 40);
    }
    function formatCloudTime(iso) {
      if (!iso) return "";
      const d = new Date(iso);
      if (isNaN(d.getTime())) return "";
      return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    }
    // PostgREST は timestamptz を "...+00:00" で返し、保存値は "...Z" 形式になる。
    // 文字列比較では必ず不一致になるため、時刻として許容誤差つきで比較する。
    function sameCloudInstant(a, b) {
      const ta = Date.parse(a || "");
      const tb = Date.parse(b || "");
      if (isNaN(ta) || isNaN(tb)) return String(a || "") === String(b || "");
      return Math.abs(ta - tb) < 2000;
    }
    function savePendingInvite(code) {
      if (!code) return;
      try { localStorage.setItem(CLOUD_INVITE_KEY, String(code).toUpperCase()); } catch (e) {}
    }
    function takePendingInvite() {
      try {
        const code = localStorage.getItem(CLOUD_INVITE_KEY) || "";
        if (code) localStorage.removeItem(CLOUD_INVITE_KEY);
        return code;
      } catch (e) { return ""; }
    }
    function clearPendingInvite() {
      try { localStorage.removeItem(CLOUD_INVITE_KEY); } catch (e) {}
    }
    function readCloudMeta() { try { const m = JSON.parse(localStorage.getItem(CLOUD_META_KEY) || "null"); return (m && typeof m === "object") ? m : {}; } catch (e) { return {}; } }
    function writeCloudMeta(uid, at) { try { localStorage.setItem(CLOUD_META_KEY, JSON.stringify({ userId: uid, lastPushedAt: at })); } catch (e) {} }
    function persistShareFlag() { try { localStorage.setItem(CLOUD_SHARE_KEY, cloudState.shareDetailedLogs ? "1" : "0"); } catch (e) {} }
    function generateFriendCode() {
      const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
      let out = "";
      for (let i = 0; i < 4; i++) out += chars.charAt(Math.floor(Math.random() * chars.length));
      return "LEAP-" + out;
    }

    // 古文のマスター判定用オプション（通常4択＋例文。例文クイズが無い語は通常4択のみ）
    function wordStatusOpts(id) {
      const n = Number(id);
      if (!(n >= 10001)) return undefined;
      const w = (typeof KOBUN_SOURCE !== "undefined" && Array.isArray(KOBUN_SOURCE))
        ? KOBUN_SOURCE.find(x => Number(x.id) === n)
        : null;
      const d = (w && w.detail) || (typeof KOBUN_WORD_DETAILS !== "undefined" && KOBUN_WORD_DETAILS
        ? (KOBUN_WORD_DETAILS[String(n)] || KOBUN_WORD_DETAILS[n])
        : null);
      const list = (d && Array.isArray(d.examples)) ? d.examples : [];
      const hasContext = list.some(ex => ex && ex.quizEligible && ex.answer && ex.prompt && ex.prompt.includes("[ ____ ]"));
      return { kobun: true, hasContext: hasContext };
    }

    // ---- 集計（自分・フレンド共通） ----
    function tallyWordIds(ids, stats) {
      const map = stats || {};
      let unlearned = 0, weak = 0, learning = 0, settled = 0, mastered = 0, answered = 0, correct = 0;
      (ids || []).forEach((id) => {
        const s = map[id];
        const total = cloudNum(s && s.total);
        const cor = cloudNum(s && s.correct);
        const pct = total ? Math.round((cor / total) * 100) : 0;
        // 判定は辞典・学習記録と同じ LeapWordStatus.statusOf に揃える
        // （旧 mastered フラグなど、total が 0 でも状態を持つ記録を未学習にしない）
        const status = (typeof LeapWordStatus !== "undefined" && LeapWordStatus.statusOf)
          ? LeapWordStatus.statusOf(s, wordStatusOpts(id))
          : (!total ? "unlearned" : (cor >= 3 && pct >= 90 ? "settled" : (pct < 50 ? "weak" : (cor >= 1 ? "learning" : "weak"))));
        if (status === "unlearned") { unlearned += 1; return; }
        answered += total;
        correct += cor;
        if (status === "mastered") mastered += 1;
        else if (status === "settled") settled += 1;
        else if (status === "weak") weak += 1;
        else learning += 1;
      });
      const total = (ids || []).length;
      return {
        total, unlearned, weak, learning, settled, mastered, answered, correct,
        rate: total ? Math.round((mastered / total) * 100) : 0,
        accuracy: answered ? Math.round((correct / answered) * 100) : 0
      };
    }

    function computeProgressSummary(data) {
      const d = data || {};
      const stats = d.wordStats || {};
      const leap = tallyWordIds(LEAP_SOURCE.map(w => w.id), stats);
      const kobun = tallyWordIds(KOBUN_SOURCE.map(w => w.id), stats);
      const answered = (typeof LeapWordStatus !== "undefined" && LeapWordStatus.lifetimeAnswers)
        ? LeapWordStatus.lifetimeAnswers(d)
        : leap.answered + kobun.answered;
      const correct = leap.correct + kobun.correct;
      const total = leap.total + kobun.total;
      return {
        leap, kobun, answered, correct,
        total,
        masterRate: total ? Math.round(((leap.mastered + kobun.mastered) / total) * 100) : 0,
        accuracy: answered ? Math.round((correct / answered) * 100) : 0
      };
    }

    // 全国ランキング用の語→Part索引（ALL_WORDS から1回だけ作る）
    let wordPartIndexCache = null;
    function wordPartIndex() {
      if (!wordPartIndexCache && typeof LeapLeaderboard !== "undefined") {
        wordPartIndexCache = LeapLeaderboard.indexWords(typeof ALL_WORDS !== "undefined" ? ALL_WORDS : []);
      }
      return wordPartIndexCache || {};
    }

    function buildCloudQuickStats(data, ach) {
      const d = data || {};
      const summary = computeProgressSummary(d);
      const prefixCount = Array.isArray(d.purchasedPrefixes) ? d.purchasedPrefixes.length : 0;
      const suffixCount = Array.isArray(d.purchasedSuffixes) ? d.purchasedSuffixes.length : 0;
      const frameCount = Array.isArray(d.ownedFrames) ? d.ownedFrames.length : 0;
      const avatarCount = Array.isArray(d.ownedAvatars) ? d.ownedAvatars.length : 0;
      const itemsTotal = PREFIX_TITLES.length + SUFFIX_TITLES.length + FRAME_ITEMS.length + AVATAR_ITEMS.length;
      const itemsOwned = prefixCount + suffixCount + frameCount + avatarCount;
      const validAch = new Set((typeof ACHIEVEMENTS !== "undefined" && Array.isArray(ACHIEVEMENTS)) ? ACHIEVEMENTS.map(a => a.id) : []);
      const achievements = Array.isArray(ach) ? ach.filter(id => validAch.has(id)).length : 0;
      // 全国ランキングで使う公開集計（EXP・週間/月間EXP・学科/Part別の正誤）
      const extras = (typeof LeapLeaderboard !== "undefined")
        ? LeapLeaderboard.quickStatsExtras(d, wordPartIndex(), (typeof getTodayString === "function") ? getTodayString() : "")
        : {};
      return Object.assign({
        level: getLevelState(cloudNum(d.exp)).level,
        streak: cloudNum(d.streak),
        masterRate: summary.masterRate,
        masterRateLeap: summary.leap.rate,
        masterRateKobun: summary.kobun.rate,
        accuracy: summary.accuracy,
        answered: summary.answered,
        correct: summary.correct,
        maxCombo: cloudNum(d.maxComboEver),
        totalQuizzes: cloudNum(d.totalQuizzes),
        achievements,
        achievementsTotal: ACHIEVEMENTS.length,
        achievementRate: ACHIEVEMENTS.length ? Math.round((achievements / ACHIEVEMENTS.length) * 100) : 0,
        items: itemsOwned,
        itemsTotal,
        itemRate: itemsTotal ? Math.round((itemsOwned / itemsTotal) * 100) : 0,
        coins: cloudNum(d.coins),
        updatedAt: new Date().toISOString()
      }, extras);
    }

    function localHasProgress() {
      const stats = (userData && userData.wordStats) || {};
      return Object.keys(stats).length > 0 || cloudNum(userData.totalQuizzes) > 0
        || cloudNum(userData.coins) > 0 || (Array.isArray(unlockedAchievements) && unlockedAchievements.length > 0);
    }

    function progressHasData(data) {
      if (!data || typeof data !== "object") return false;
      const stats = data.wordStats || {};
      return Object.keys(stats).length > 0 || cloudNum(data.totalQuizzes) > 0 || cloudNum(data.coins) > 0;
    }

    // ---- プロフィール ----
    async function ensureCloudProfile() {
      const uid = cloudState.user.id;
      const { data, error } = await supabaseClient.from("profiles").select("*").eq("id", uid).maybeSingle();
      if (error) throw error;
      if (data) return data;
      let lastError = null;
      for (let attempt = 0; attempt < 6; attempt++) {
        const code = generateFriendCode();
        const { data: created, error: insertError } = await supabaseClient.from("profiles").insert({
          id: uid,
          friend_code: code,
          display_name: cloudDisplayName(),
          equipped_avatar: userData.equippedAvatar || "",
          equipped_frame: userData.equippedFrame || "",
          prefix: userData.prefix || "",
          suffix: userData.suffix || "",
          quick_stats: buildCloudQuickStats(userData, unlockedAchievements)
        }).select("*").single();
        if (!insertError && created) return created;
        lastError = insertError;
        // トリガー等で既に作成済みの場合は再取得
        const retry = await supabaseClient.from("profiles").select("*").eq("id", uid).maybeSingle();
        if (retry.data) return retry.data;
      }
      throw lastError || new Error("プロフィールを作成できませんでした");
    }

    // ---- クラウド読み書き ----
    async function cloudFetchProgress(uid) {
      const { data, error } = await supabaseClient.from("user_progress").select("*").eq("user_id", uid).maybeSingle();
      if (error) throw error;
      return data || null;
    }

    function applyCloudProgress(row) {
      if (!row || !row.user_data || typeof row.user_data !== "object") return;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(row.user_data));
        unlockedAchievements = Array.isArray(row.achievements) ? row.achievements.slice() : [];
        saveAchievements();
        loadUserData();
        sanitizeAchievements();
        updateUserUI();
        updateAchievementCount();
        cloudState.shareDetailedLogs = row.share_detailed_logs !== false;
        persistShareFlag();
        showToast("☁️ クラウドの学習データを復元しました");
      } catch (e) { console.warn("[cloud] apply", e); }
    }

    function mergeProgressData(localData, cloudData, localAch, cloudAch) {
      const a = (localData && typeof localData === "object") ? localData : {};
      const b = (cloudData && typeof cloudData === "object") ? cloudData : {};
      const merged = Object.assign({}, a);
      ["coins", "exp", "totalQuizzes", "totalAnswers", "totalCorrect", "dailyStreak", "maxComboEver", "dailyClears", "reviewClears", "streak", "readerRuns"].forEach((k) => {
        merged[k] = Math.max(cloudNum(a[k]), cloudNum(b[k]));
      });
      ["lastPlayDate", "lastDailyDate"].forEach((k) => {
        merged[k] = String(a[k] || "") > String(b[k] || "") ? a[k] : b[k];
      });
      merged.voiceEnabled = a.voiceEnabled !== undefined ? a.voiceEnabled : b.voiceEnabled;
      merged.prefix = a.prefix || b.prefix;
      merged.suffix = a.suffix || b.suffix;
      ["purchasedPrefixes", "purchasedSuffixes", "ownedFrames", "ownedAvatars"].forEach((k) => {
        merged[k] = Array.from(new Set([...(Array.isArray(a[k]) ? a[k] : []), ...(Array.isArray(b[k]) ? b[k] : [])]));
      });
      merged.equippedFrame = a.equippedFrame || b.equippedFrame;
      merged.equippedAvatar = a.equippedAvatar || b.equippedAvatar;

      // クラシックUI（初期版）の称号・ハイスコアも両端末で統合する
      const ac = (a.classic && typeof a.classic === "object") ? a.classic : {};
      const bc = (b.classic && typeof b.classic === "object") ? b.classic : {};
      merged.classic = {
        highScore: Math.max(cloudNum(ac.highScore), cloudNum(bc.highScore)),
        ownedTitles: Array.from(new Set([
          ...(Array.isArray(ac.ownedTitles) ? ac.ownedTitles : []),
          ...(Array.isArray(bc.ownedTitles) ? bc.ownedTitles : [])
        ])),
        equippedTitle: ac.equippedTitle || bc.equippedTitle
          || (typeof getClassicDefaultTitle === "function" ? getClassicDefaultTitle().name : "")
      };

      const as = a.wordStats || {}, bs = b.wordStats || {};
      const wordStats = {};
      new Set([...Object.keys(as), ...Object.keys(bs)]).forEach((id) => {
        const x = as[id] || { correct: 0, total: 0 };
        const y = bs[id] || { correct: 0, total: 0 };
        const useY = cloudNum(y.total) > cloudNum(x.total)
          || (cloudNum(y.total) === cloudNum(x.total) && cloudNum(y.correct) > cloudNum(x.correct));
        // 和英4択の別枠記録（jaToEnStats）は出題数の多い方を残す（旧データには無い）
        const ax2 = (x.jaToEnStats && typeof x.jaToEnStats === "object") ? x.jaToEnStats : { correct: 0, total: 0 };
        const by2 = (y.jaToEnStats && typeof y.jaToEnStats === "object") ? y.jaToEnStats : { correct: 0, total: 0 };
        const ja = cloudNum(by2.total) > cloudNum(ax2.total)
          ? { correct: cloudNum(by2.correct), total: cloudNum(by2.total) }
          : { correct: cloudNum(ax2.correct), total: cloudNum(ax2.total) };
        const mergedStat = useY
          ? { correct: cloudNum(y.correct), total: cloudNum(y.total) }
          : { correct: cloudNum(x.correct), total: cloudNum(x.total) };
        if (ja.total > 0) mergedStat.jaToEnStats = ja;
        // 分野別の記録（byStyle）も分野ごとに多い方を残して統合する
        const hasStyleData = (x.byStyle && typeof x.byStyle === "object") || (y.byStyle && typeof y.byStyle === "object");
        if (hasStyleData && typeof LeapWordStatus !== "undefined" && LeapWordStatus.byStyleOf) {
          const bx = LeapWordStatus.byStyleOf(x);
          const by = LeapWordStatus.byStyleOf(y);
          const mergedByStyle = {};
          LeapWordStatus.STYLES.forEach((style) => {
            const a1 = bx[style] || { correct: 0, total: 0 };
            const b1 = by[style] || { correct: 0, total: 0 };
            mergedByStyle[style] = cloudNum(b1.total) > cloudNum(a1.total)
              || (cloudNum(b1.total) === cloudNum(a1.total) && cloudNum(b1.correct) > cloudNum(a1.correct))
              ? { correct: cloudNum(b1.correct), total: cloudNum(b1.total) }
              : { correct: cloudNum(a1.correct), total: cloudNum(a1.total) };
          });
          mergedStat.byStyle = mergedByStyle;
        }
        if (x.mastered === true || y.mastered === true) mergedStat.mastered = true;
        if (x.styleMasterMigrated === true || y.styleMasterMigrated === true) mergedStat.styleMasterMigrated = true;
        // 旧データ同士を統合したときも、マスター語の英→日/和英に一度だけ定着タグを付ける
        if (typeof LeapWordStatus !== "undefined" && LeapWordStatus.ensureMasteredStyles) {
          LeapWordStatus.ensureMasteredStyles(mergedStat, wordStatusOpts(id));
        }
        wordStats[id] = mergedStat;
      });
      merged.wordStats = wordStats;
      const mergedStatCorrect = Object.values(wordStats).reduce((sum, st) => sum + cloudNum(st && st.correct), 0);
      merged.totalCorrect = Math.max(cloudNum(merged.totalCorrect), mergedStatCorrect);

      // 苦手単語（忘却曲線）は「後から復習した方」を正とする。以前は nextReview が早い方を
      // 採用していたため、復習を進めた端末の結果が別端末の古いデータで巻き戻っていた。
      const weakMerged = LeapCloudMerge.mergeWeak(a, b);
      merged.weakWords = weakMerged.weakWords;
      merged.graduatedWords = weakMerged.graduatedWords;
      // SM-2（忘却曲線）の状態も単語ごとに「後から復習した方」を正とする
      merged.sm2Data = LeapCloudMerge.mergeSM2(a.sm2Data, b.sm2Data);

      const al = a.dailyLog || {}, bl = b.dailyLog || {};
      const dailyLog = {};
      new Set([...Object.keys(al), ...Object.keys(bl)]).forEach((k) => {
        dailyLog[k] = Math.max(cloudNum(al[k]), cloudNum(bl[k]));
      });
      merged.dailyLog = dailyLog;

      // 日別の正解数（クエスト・ランキング用）も日付ごとに多い方を残す
      const acl = a.correctLog || {}, bcl = b.correctLog || {};
      const correctLog = {};
      new Set([...Object.keys(acl), ...Object.keys(bcl)]).forEach((k) => {
        correctLog[k] = Math.max(cloudNum(acl[k]), cloudNum(bcl[k]));
      });
      merged.correctLog = correctLog;

      // 日別EXP（週間ランキング）も日付ごとに多い方を残す（両端末の合計は二重計上しない）
      const ael = a.expLog || {}, bel = b.expLog || {};
      const expLog = {};
      new Set([...Object.keys(ael), ...Object.keys(bel)]).forEach((k) => {
        expLog[k] = Math.max(cloudNum(ael[k]), cloudNum(bel[k]));
      });
      merged.expLog = expLog;

      // 日別のクイズ完走数（クエスト用）も日付ごとに多い方を残す
      const aql = a.quizLog || {}, bql = b.quizLog || {};
      const quizLog = {};
      new Set([...Object.keys(aql), ...Object.keys(bql)]).forEach((k) => {
        quizLog[k] = Math.max(cloudNum(aql[k]), cloudNum(bql[k]));
      });
      merged.quizLog = quizLog;

      // クエスト（⑦）: 期間が新しい端末を正とし、同じ期間なら達成済みを和集合にする
      const aq = (a.quests && typeof a.quests === "object") ? a.quests : {};
      const bq = (b.quests && typeof b.quests === "object") ? b.quests : {};
      const mergeQuestBucket = (xDate, xList, yDate, yList) => {
        const xd = String(xDate || ""), yd = String(yDate || "");
        const date = xd >= yd ? xd : yd;
        const list = xd === yd
          ? [...(Array.isArray(xList) ? xList : []), ...(Array.isArray(yList) ? yList : [])]
          : (xd > yd ? xList : yList);
        const seen = new Set();
        const out = [];
        (Array.isArray(list) ? list : []).forEach((it) => {
          const id = it && it.id;
          if (!id || seen.has(id)) return;
          seen.add(id);
          out.push({ id: id, at: String((it && it.at) || "") });
        });
        return { date: date, list: out };
      };
      const qd = mergeQuestBucket(aq.dailyDate, aq.daily, bq.dailyDate, bq.daily);
      const qw = mergeQuestBucket(aq.weeklyStart, aq.weekly, bq.weeklyStart, bq.weekly);
      merged.quests = {
        dailyDate: qd.date,
        daily: qd.list,
        weeklyStart: qw.date,
        weekly: qw.list
      };

      const exams = [...(Array.isArray(a.examHistory) ? a.examHistory : []), ...(Array.isArray(b.examHistory) ? b.examHistory : [])];
      const seenExams = new Set();
      merged.examHistory = exams.filter((x) => {
        const key = [x && x.subject, x && x.range, x && x.date, x && x.correct, x && x.total].join("|");
        if (seenExams.has(key)) return false;
        seenExams.add(key);
        return true;
      }).slice(0, 20);

      const hist = [...(Array.isArray(a.scoreHistory) ? a.scoreHistory : []), ...(Array.isArray(b.scoreHistory) ? b.scoreHistory : [])];
      const seen = new Set();
      merged.scoreHistory = hist.filter((h) => {
        const key = [h && h.date, h && h.score, h && h.total, h && h.range].join("|");
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      }).slice(0, 5);

      const az = a.affixStats || {}, bz = b.affixStats || {};
      const affixStats = { rushBest: {}, memoryBest: {} };
      ["prefix", "suffix"].forEach((k) => {
        affixStats.rushBest[k] = Math.max(cloudNum((az.rushBest || {})[k]), cloudNum((bz.rushBest || {})[k]));
        const am = (az.memoryBest || {})[k];
        const bm = (bz.memoryBest || {})[k];
        const score = (m) => (!m || !cloudNum(m.moves)) ? Infinity : cloudNum(m.moves) * 10000 + cloudNum(m.seconds);
        affixStats.memoryBest[k] = score(am) <= score(bm) ? (am || { moves: 0, seconds: 0 }) : (bm || { moves: 0, seconds: 0 });
      });
      merged.affixStats = affixStats;

      const shared = [...(Array.isArray(a.sharedResults) ? a.sharedResults : []), ...(Array.isArray(b.sharedResults) ? b.sharedResults : [])];
      const seenShares = new Set();
      merged.sharedResults = shared.filter((s) => {
        if (!s || !s.id || seenShares.has(s.id)) return false;
        seenShares.add(s.id);
        return true;
      }).sort((x, y) => String(y.at || "").localeCompare(String(x.at || ""))).slice(0, 20);
      merged.level = getLevelState(merged.exp).level;

      const achievements = Array.from(new Set([
        ...(Array.isArray(localAch) ? localAch : []),
        ...(Array.isArray(cloudAch) ? cloudAch : [])
      ]));
      return { userData: merged, achievements };
    }

    function applyMergedData(merged, options) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(merged.userData));
        unlockedAchievements = merged.achievements;
        saveAchievements();
        loadUserData();
        sanitizeAchievements();
        updateUserUI();
        updateAchievementCount();
        if (!(options && options.silent)) showToast("🔀 端末とクラウドの学習データを統合しました");
      } catch (e) { console.warn("[cloud] merge", e); }
    }

    function applyMergedProgress(row) {
      const merged = mergeProgressData(userData, row.user_data, unlockedAchievements, row.achievements);
      applyMergedData(merged);
      cloudState.shareDetailedLogs = row.share_detailed_logs !== false;
      persistShareFlag();
    }

    // 他端末の更新を消さないよう、書き込み前にクラウドが新しければ取り込んで統合する
    async function mergeNewerCloudIntoLocal(uid) {
      try {
        const meta = readCloudMeta();
        const row = await cloudFetchProgress(uid);
        if (!row || !row.user_data) return false;
        const pushedByThisDevice = !!(meta.userId === uid && meta.lastPushedAt && sameCloudInstant(meta.lastPushedAt, row.client_updated_at));
        if (pushedByThisDevice) return false;
        const merged = mergeProgressData(userData, row.user_data, unlockedAchievements, row.achievements);
        applyMergedData(merged, { silent: true });
        return true;
      } catch (e) {
        console.warn("[cloud] pre-push merge", e);
        return false;
      }
    }

    async function cloudPush(reason) {
      if (!supabaseClient || !cloudState.user) return false;
      if (cloudState.syncing) { cloudState.pendingPush = true; return false; }
      cloudState.syncing = true;
      cloudState.lastSyncedAt = "";
      cloudState.lastPushAt = Date.now();
      renderCloudAccount();
      const uid = cloudState.user.id;
      const clientUpdatedAt = new Date().toISOString();
      try {
        // 前回書いた内容と同じなら、読み取りも書き込みもしない（Disk IO を減らす）。
        // 手動同期だけは押された合図として必ず書き込む。
        const before = cloudPushFingerprint({
          data: userData,
          achievements: unlockedAchievements,
          share: cloudState.shareDetailedLogs,
          name: cloudDisplayName(),
          code: (cloudState.profile && cloudState.profile.friend_code) || ""
        });
        if (reason !== "manual" && cloudState.pushedFingerprint === before) {
          cloudState.lastSyncedAt = new Date().toISOString();
          return true;
        }
        // 別端末で進めた復習を上書きしない（クラウドが新しければ先に統合する）
        await mergeNewerCloudIntoLocal(uid);
        const quick = buildCloudQuickStats(userData, unlockedAchievements);
        const code = (cloudState.profile && cloudState.profile.friend_code) || generateFriendCode();
        // トリガー未実行などでプロフィール行が無い場合でも落ちないよう upsert する
        const { error: profileError } = await supabaseClient.from("profiles").upsert({
          id: uid,
          friend_code: code,
          display_name: cloudDisplayName(),
          equipped_avatar: userData.equippedAvatar || "",
          equipped_frame: userData.equippedFrame || "",
          prefix: userData.prefix || "",
          suffix: userData.suffix || "",
          quick_stats: quick,
          updated_at: clientUpdatedAt
        }, { onConflict: "id" });
        if (profileError) throw profileError;

        const { error: progressError } = await supabaseClient.from("user_progress").upsert({
          user_id: uid,
          user_data: userData,
          achievements: unlockedAchievements,
          share_detailed_logs: cloudState.shareDetailedLogs,
          client_updated_at: clientUpdatedAt
        }, { onConflict: "user_id" });
        if (progressError) throw progressError;

        writeCloudMeta(uid, clientUpdatedAt);
        cloudState.pushedFingerprint = cloudPushFingerprint({
          data: userData,
          achievements: unlockedAchievements,
          share: cloudState.shareDetailedLogs,
          name: cloudDisplayName(),
          code: code
        });
        cloudState.lastSyncedAt = clientUpdatedAt;
        if (cloudState.profile) {
          cloudState.profile.friend_code = code;
          cloudState.profile.quick_stats = quick;
          cloudState.profile.display_name = cloudDisplayName();
        }
        if (reason === "manual") showToast("☁️ クラウドへ同期しました");
        return true;
      } catch (e) {
        console.warn("[cloud] push", e);
        if (reason === "manual") {
          showAlert({ title: "同期できませんでした", message: "通信状況と Supabase の設定を確認して、もう一度お試しください。\n（端末の学習データは失われていません）", icon: "☁️" });
        }
        return false;
      } finally {
        cloudState.syncing = false;
        renderCloudAccount();
        if (cloudState.pendingPush) {
          cloudState.pendingPush = false;
          setTimeout(() => cloudPush("auto"), 800);
        }
      }
    }

    function cloudPushSoon(reason) {
      if (!supabaseClient || !cloudState.user) return;
      clearTimeout(cloudPushTimer);
      // 連続する操作はまとめ、前回の書き込みから一定時間は空ける（Disk IO を減らす）
      const sinceLast = Date.now() - (cloudState.lastPushAt || 0);
      const wait = Math.max(600, CLOUD_PUSH_MIN_INTERVAL_MS - sinceLast);
      cloudPushTimer = setTimeout(() => {
        cloudPushTimer = null;
        cloudPush(reason || "auto");
      }, wait);
    }

    // タブを閉じる・裏に回すときは、待ち時間を無視して1回だけ書く（取りこぼし対策）
    function flushCloudPush() {
      if (!cloudPushTimer) return;
      clearTimeout(cloudPushTimer);
      cloudPushTimer = null;
      if (supabaseClient && cloudState.user) cloudPush("hide");
    }
    if (typeof window !== "undefined" && window.addEventListener) {
      window.addEventListener("pagehide", flushCloudPush);
      window.addEventListener("beforeunload", flushCloudPush);
      document.addEventListener("visibilitychange", function () {
        if (document.visibilityState === "hidden") flushCloudPush();
      });
    }

    // ---- 競合解決 ----
    function showCloudConflictDialog() {
      return new Promise((resolve) => {
        const modal = document.getElementById("cloud-conflict-modal");
        if (!modal) { resolve("merge"); return; }
        cloudConflictResolver = resolve;
        modal.classList.remove("hidden");
        modal.classList.add("flex");
      });
    }
    function resolveCloudConflict(choice) {
      const modal = document.getElementById("cloud-conflict-modal");
      if (modal) { modal.classList.add("hidden"); modal.classList.remove("flex"); }
      const resolve = cloudConflictResolver;
      cloudConflictResolver = null;
      if (resolve) resolve(choice || "merge");
    }

    // ---- 認証 ----
    async function bootstrapCloudUser() {
      if (!supabaseClient || !cloudState.user) return;
      const uid = cloudState.user.id;
      if (cloudState.bootstrapFor === uid) return;
      cloudState.bootstrapFor = uid;
      try {
        cloudState.profile = await ensureCloudProfile();
        const row = await cloudFetchProgress(uid);
        const meta = readCloudMeta();
        const alreadySynced = !!(row && meta.userId === uid && meta.lastPushedAt && sameCloudInstant(meta.lastPushedAt, row.client_updated_at));
        if (row) {
          cloudState.shareDetailedLogs = row.share_detailed_logs !== false;
          persistShareFlag();
        }
        const cloudHas = !!(row && progressHasData(row.user_data));
        if (cloudHas && localHasProgress() && !alreadySynced) {
          const choice = await showCloudConflictDialog();
          if (choice === "cloud") applyCloudProgress(row);
          else if (choice === "merge") applyMergedProgress(row);
        } else if (cloudHas) {
          applyCloudProgress(row);
        }
        await cloudPush("login");
        await loadSocialData(true);
        await claimGoalRewards(cloudState.goals).catch(() => {});
        await claimBattleRewards(cloudState.battles).catch(() => {});
        cleanAuthCallbackUrl();
        showToast("☁️ ログインしました。学習データを同期します");
        // OAuth リダイレクトを挟むと ?friend= が消えるため、保存しておいた招待を復元する
        if (!cloudState.pendingInvite) cloudState.pendingInvite = takePendingInvite();
        if (cloudState.pendingInvite) {
          const input = document.getElementById("friend-code-input");
          if (input && !input.value) input.value = cloudState.pendingInvite;
          cloudState.pendingInvite = "";
          clearPendingInvite();
          openFriends("friends");
        }
        // リアルタイム対戦（B2）の招待URL・保留中のルームがあれば参加する
        const pendingRoom = readRealtimeParam() || cloudState.pendingRealtimeRoom || takePendingRealtimeRoom();
        if (pendingRoom) {
          cloudState.pendingRealtimeRoom = "";
          clearPendingRealtimeRoom();
          joinRealtimeBattle(pendingRoom);
        }
      } catch (e) {
        console.warn("[cloud] bootstrap", e);
        // 次回の手動同期や再ログインで再試行できるようにガードを解放する
        cloudState.bootstrapFor = null;
        showToast("☁️ 同期の準備に失敗しました（ローカルデータはそのままです）");
      }
      renderCloudAccount();
      renderSocial();
    }

    async function cloudSignIn(provider) {
      if (!supabaseClient) {
        showAlert({ title: "クラウド未設定", message: "このアプリでは Supabase が未設定のため、ログインは利用できません。\n学習データは端末内に保存され、これまで通り遊べます。", icon: "☁️" });
        return;
      }
      const redirectTo = window.location.origin + window.location.pathname;
      const providerId = provider || "google";
      if (cloudState.pendingInvite) savePendingInvite(cloudState.pendingInvite);
      const { error } = await supabaseClient.auth.signInWithOAuth({
        provider: providerId,
        options: { redirectTo }
      });
      if (error) {
        const hint = providerId === "custom:line"
          ? "\n\nLINE ログインは Supabase の Authentication → Sign In / Providers → Custom OAuth Providers で「custom:line」を作成すると使えます（docs/SUPABASE_SETUP.md 参照）。"
          : "";
        showAlert({ title: "ログインできませんでした", message: "時間をおいて再度お試しください。\n" + (error.message || "") + hint, icon: "⚠️" });
      }
    }

    async function cloudSignOut() {
      if (!supabaseClient) return;
      const ok = await showConfirm({
        title: "ログアウトしますか？",
        message: "この端末の学習データは残ります。次回ログイン時に同期できます。",
        okText: "ログアウト",
        cancelText: "キャンセル",
        icon: "🚪"
      });
      if (!ok) return;
      try { await supabaseClient.auth.signOut(); } catch (e) {}
      cloudState.user = null;
      cloudState.profile = null;
      cloudState.bootstrapFor = null;
      cloudState.friends = [];
      cloudState.incoming = [];
      cloudState.outgoing = [];
      cloudState.progressMap = {};
      cloudState.profileMap = {};
      cloudState.lastSyncedAt = "";
      cloudState.socialLoadedAt = 0;
      cloudState.pushedFingerprint = "";
      cloudState.lastPushAt = 0;
      renderCloudAccount();
      renderSocial();
      showToast("ログアウトしました");
    }

    async function cloudSyncNow() {
      if (!supabaseClient || !cloudState.user) {
        showToast("ログインするとクラウド同期を使えます");
        openAccount();
        return;
      }
      await cloudPush("manual");
      await loadSocialData(true);
      renderCloudAccount();
      renderSocial();
    }

    // OAuth 失敗時（プロバイダ未設定・redirect URL 不一致など）は URL のエラーを画面で知らせる
    function checkAuthErrorParam() {
      try {
        const url = new URL(window.location.href);
        let desc = url.searchParams.get("error_description") || url.searchParams.get("error") || "";
        if (!desc && url.hash && url.hash.length > 1) {
          const hashParams = new URLSearchParams(url.hash.replace(/^#/, ""));
          desc = hashParams.get("error_description") || hashParams.get("error") || "";
        }
        if (!desc) return;
        let readable = String(desc).replace(/\+/g, " ");
        try { readable = decodeURIComponent(readable); } catch (e) {}
        showAlert({
          title: "ログインできませんでした",
          message: readable + "\n\nSupabase と各プロバイダーの設定は docs/SUPABASE_SETUP.md を確認してください。",
          icon: "⚠️"
        });
        ["error", "error_code", "error_description"].forEach(k => url.searchParams.delete(k));
        url.hash = "";
        history.replaceState(history.state, "", url.pathname + (url.search ? url.search : ""));
      } catch (e) {}
    }

    function cleanAuthCallbackUrl() {
      try {
        const url = new URL(window.location.href);
        let changed = false;
        if (url.searchParams.has("code")) { url.searchParams.delete("code"); changed = true; }
        if (url.hash && url.hash.indexOf("access_token") >= 0) { url.hash = ""; changed = true; }
        if (changed) history.replaceState(history.state, "", url.pathname + (url.search ? url.search : ""));
      } catch (e) {}
    }

    // ---- 招待・コピー ----
    function copyTextToClipboard(text) {
      return new Promise((resolve) => {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(() => resolve(true)).catch(() => resolve(fallbackCopyText(text)));
        } else {
          resolve(fallbackCopyText(text));
        }
      });
    }
    function fallbackCopyText(text) {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
        return true;
      } catch (e) { return false; }
    }
    async function copyFriendCode() {
      const code = cloudState.profile && cloudState.profile.friend_code;
      if (!code) { showToast("フレンドコードを取得中です"); return; }
      await copyTextToClipboard(code);
      showToast("フレンドコードをコピーしました");
    }
    async function shareFriendInvite() {
      const code = cloudState.profile && cloudState.profile.friend_code;
      if (!code) { showToast("フレンドコードを取得中です"); return; }
      const url = window.location.origin + window.location.pathname + "?friend=" + encodeURIComponent(code);
      if (navigator.share) {
        try {
          await navigator.share({ title: "LEAP Quiz フレンド招待", text: `フレンドコード ${code} で申請してね！`, url });
          return;
        } catch (e) {
          if (e && e.name === "AbortError") return;
        }
      }
      await copyTextToClipboard(url);
      showToast("招待リンクをコピーしました");
    }

    function checkFriendInviteParam() {
      try {
        const params = new URLSearchParams(window.location.search);
        const code = params.get("friend") || params.get("f");
        if (!code) return;
        cloudState.pendingInvite = String(code).toUpperCase();
        const input = document.getElementById("friend-code-input");
        if (input) input.value = cloudState.pendingInvite;
        if (cloudState.user) openFriends("friends");
        else showToast("☁️ フレンド招待を開きました。ログインすると申請できます");
      } catch (e) {}
    }

    function openAccount() {
      navigate("screen-social");
      renderCloudAccount();
      renderSocial();
      if (supabaseClient && cloudState.user) {
        loadSocialData().then(() => { renderCloudAccount(); renderSocial(); }).catch(() => {});
      }
    }
    function refreshSocial() {
      if (!supabaseClient || !cloudState.user) return;
      if (cloudState.rankingScope === "global") loadGlobalRanking(true);
      loadSeasonStatus(true);
      flushGoalProgress().catch(() => {}).then(() => loadSocialData(true)).then(() => ensureTeamBattleLoaded(true)).then(() => {
        return claimGoalRewards(cloudState.goals).catch(() => {})
          .then(() => claimBattleRewards(cloudState.battles)).catch(() => {})
          .then(() => {
            renderCloudAccount(); renderSocial(); showToast("最新の情報に更新しました");
          });
      }).catch(() => {
        showToast("更新できませんでした");
      });
    }
    function openLocalPrivacySettings() {
      showAlert({
        title: "公開範囲の初期設定",
        message: "公開範囲はログイン後の「設定」タブで変更できます。\n初期値は「詳細ログも公開」です。",
        icon: "⚙️"
      });
    }

    // ---- フレンド取得 ----
    // user_data は大きいので、短いあいだは読み直さない（Disk IO を減らす）。
    // 承認・解除など、すぐ反映したい操作のあとは loadSocialData(true) で強制取得する。
    async function loadSocialData(force) {
      if (!supabaseClient || !cloudState.user) return;
      if (!force && cloudState.socialLoadedAt
        && (Date.now() - cloudState.socialLoadedAt) < CLOUD_SOCIAL_CACHE_MS) return;
      const uid = cloudState.user.id;
      const { data: rows, error } = await supabaseClient.from("friendships").select("*");
      if (error) throw error;
      const all = Array.isArray(rows) ? rows : [];
      const accepted = all.filter(r => r.status === "accepted");
      const incoming = all.filter(r => r.status === "pending" && r.addressee_id === uid);
      const outgoing = all.filter(r => r.status === "pending" && r.requester_id === uid);
      const friendIds = Array.from(new Set(accepted.map(r => r.requester_id === uid ? r.addressee_id : r.requester_id)));
      const profileIds = Array.from(new Set([...friendIds, ...incoming.map(r => r.requester_id), ...outgoing.map(r => r.addressee_id)]));

      let profiles = [];
      if (profileIds.length) {
        const res = await supabaseClient.from("profiles").select("*").in("id", profileIds);
        if (!res.error) profiles = res.data || [];
      }
      let progress = [];
      if (friendIds.length) {
        const res = await supabaseClient.from("user_progress").select("*").in("user_id", friendIds);
        if (!res.error) progress = res.data || [];
      }

      cloudState.profileMap = {};
      profiles.forEach(p => { cloudState.profileMap[p.id] = p; });
      cloudState.progressMap = {};
      progress.forEach(r => { cloudState.progressMap[r.user_id] = r; });
      // 共同目標（S3）。SQL 未適用でもエラーを握りつぶして通常のフレンド機能は動かす
      let goals = [];
      try {
        const goalRes = await supabaseClient.from("friend_goals").select("*")
          .or(`creator_id.eq.${uid},partner_id.eq.${uid}`)
          .order("created_at", { ascending: false });
        if (!goalRes.error) goals = goalRes.data || [];
      } catch (e) { goals = []; }
      cloudState.goals = goals;
      // 非同期1対1対戦（B1）。SQL 未適用でもエラーを握りつぶす
      let battles = [];
      try {
        const battleRes = await supabaseClient.from("friend_battles").select("*")
          .or(`challenger_id.eq.${uid},opponent_id.eq.${uid}`)
          .order("created_at", { ascending: false })
          .limit(100);
        if (!battleRes.error) battles = battleRes.data || [];
      } catch (e) { battles = []; }
      cloudState.battles = battles;
      await loadPraises();
      const make = (row, otherId) => ({
        id: row.id,
        userId: otherId,
        profile: cloudState.profileMap[otherId] || null,
        progress: cloudState.progressMap[otherId] || null
      });
      cloudState.friends = accepted.map(r => make(r, r.requester_id === uid ? r.addressee_id : r.requester_id));
      cloudState.incoming = incoming.map(r => make(r, r.requester_id));
      cloudState.outgoing = outgoing.map(r => make(r, r.addressee_id));
      cloudState.socialLoadedAt = Date.now();
    }

    // ---- 表示 ----
    function renderCloudAccount() {
      const signedIn = !!(cloudState.user && supabaseClient);
      // ログイン・同期のたびに、管理者向けの未対応意見バナーを更新する
      if (typeof renderAdminFeedbackNotice === "function") renderAdminFeedbackNotice();
      const outEl = document.getElementById("cloud-signed-out");
      const inEl = document.getElementById("cloud-signed-in");
      if (outEl) outEl.classList.toggle("hidden", signedIn);
      if (inEl) inEl.classList.toggle("hidden", !signedIn);

      const btnState = document.getElementById("account-btn-state");
      if (btnState) {
        if (!CLOUD_ENABLED) btnState.textContent = "ローカルのみ";
        else if (signedIn) btnState.textContent = cloudState.syncing ? "同期中…" : "ログイン中";
        else btnState.textContent = "未ログイン";
        btnState.className = "text-[10px] font-extrabold px-2 py-0.5 rounded-full shrink-0 " +
          (signedIn ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-500");
      }

      // ログイン導線（ホーム・設定）: 未ログインのときだけ目立たせる
      const showCta = CLOUD_ENABLED && !signedIn;
      ["home-login-pill", "settings-login-cta"].forEach((id) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.classList.toggle("hidden", !showCta);
      });

      const note = document.getElementById("cloud-unavailable-note");
      if (note) {
        note.classList.toggle("hidden", CLOUD_ENABLED);
        note.textContent = "クラウド機能は未設定です。supabase_config.js に URL と anon key を設定すると有効になります。今の学習データは端末内に保存され、これまで通り遊べます。";
      }

      const wrap = document.getElementById("cloud-login-buttons");
      if (wrap && !wrap.dataset.rendered) {
        wrap.dataset.rendered = "1";
        wrap.innerHTML = OAUTH_PROVIDERS.map(p =>
          `<button type="button" onclick="cloudSignIn('${p.id}')" class="w-full py-3 font-bold rounded-xl text-sm transition flex items-center justify-center gap-2 cursor-pointer ${p.className || "bg-slate-900 hover:bg-slate-800 text-white"}"><span>${p.icon}</span><span>${p.label}</span></button>`
        ).join("") + `<p class="text-[10px] text-slate-400 text-center leading-relaxed">ログイン情報は認証のみに使用します。学習データはあなたのアカウントにのみ保存されます。<br>LINE ログインは Supabase 側のカスタムプロバイダー設定が必要です。</p>`;
      }

      if (!signedIn) return;
      const emailEl = document.getElementById("cloud-account-email");
      if (emailEl) emailEl.textContent = cloudState.user.email || cloudState.user.id.slice(0, 8);
      const av = document.getElementById("cloud-account-avatar");
      if (av) applyFrameStyle(av, userData.equippedFrame, "w-12 h-12 text-2xl");
      const codeEl = document.getElementById("cloud-friend-code");
      if (codeEl) codeEl.textContent = (cloudState.profile && cloudState.profile.friend_code) || "----";
      const statusEl = document.getElementById("cloud-sync-status");
      if (statusEl) {
        if (cloudState.syncing) statusEl.textContent = "☁️ 同期中…";
        else if (cloudState.lastSyncedAt) statusEl.textContent = "✅ 同期済み（" + formatCloudTime(cloudState.lastSyncedAt) + "）";
        else statusEl.textContent = "☁️ 未同期";
      }
      const nameInput = document.getElementById("cloud-display-name-input");
      if (nameInput && document.activeElement !== nameInput) nameInput.value = getLocalDisplayName() || cloudDisplayName();
      renderPrivacyButtons();
    }

    function renderPrivacyButtons() {
      const full = document.getElementById("share-detail-btn-full");
      const summary = document.getElementById("share-detail-btn-summary");
      const active = "flex-1 py-2 text-[11px] font-bold rounded-lg bg-white shadow-sm text-slate-900 transition cursor-pointer";
      const idle = "flex-1 py-2 text-[11px] font-bold rounded-lg text-slate-500 hover:text-slate-800 transition cursor-pointer";
      if (full) full.className = cloudState.shareDetailedLogs ? active : idle;
      if (summary) summary.className = cloudState.shareDetailedLogs ? idle : active;
    }

    function switchSocialTab(tab) {
      cloudState.socialTab = FRIENDS_TABS.indexOf(tab) >= 0 ? tab : "friends";
      renderSocial();
      if (cloudState.socialTab === "ranking") loadSeasonStatus(false);
      if (cloudState.socialTab === "battles") {
        startTeamBattlePolling();
        refreshTeamBattle();
        if (cloudState.realtimeRoom) refreshRealtimeRoom(cloudState.realtimeRoom.id);
      }
    }
    function friendQuickStats(friend) {
      const qs = (friend && friend.profile && friend.profile.quick_stats) || {};
      const progress = friend && friend.progress;
      // 進捗データがあるときは現在の実装で再計算し、古い quick_stats と実績一覧のずれを防ぐ
      if (progress && progress.user_data && typeof progress.user_data === "object") {
        const fresh = buildCloudQuickStats(progress.user_data, Array.isArray(progress.achievements) ? progress.achievements : []);
        if (qs && qs.updatedAt) fresh.updatedAt = qs.updatedAt;
        return fresh;
      }
      if (qs && Object.keys(qs).length) return qs;
      return buildCloudQuickStats({}, []);
    }

    function friendTitle(profile) {
      if (!profile) return "学習者";
      const t = [profile.prefix, profile.suffix].filter(Boolean).join("");
      return t || profile.display_name || "学習者";
    }

    function friendAvatarHtml(profile, sizeClass) {
      const frame = getFrameItem(profile && profile.equipped_frame);
      const avatar = AVATAR_ITEMS.find(a => a.id === (profile && profile.equipped_avatar));
      const emoji = (avatar && avatar.emoji) || frame.emoji || "🦉";
      return `<div class="${sizeClass || "w-12 h-12"} rounded-2xl flex items-center justify-center text-2xl shrink-0 ${frame.box}">${emoji}</div>`;
    }

    // ===== フレンド画面（ハブ） =====
    const FRIENDS_TABS = ["friends", "requests", "shares", "ranking", "battles"];

    // フレンド画面を開く。tab を省略したときは最後に見ていたタブ（不正なら friends）
    function openFriends(tab) {
      if (tab && FRIENDS_TABS.indexOf(tab) >= 0) cloudState.socialTab = tab;
      else if (FRIENDS_TABS.indexOf(cloudState.socialTab) < 0) cloudState.socialTab = "friends";
      navigate("screen-friends");
      renderSocial();
      if (cloudState.rankingScope === "global") loadGlobalRanking(false);
      if (cloudState.socialTab === "ranking") loadSeasonStatus(false);
      if (supabaseClient && cloudState.user) {
        flushCloudPush();
        flushGoalProgress().catch(() => {}).then(() => loadSocialData()).then(() => {
          return claimGoalRewards(cloudState.goals).catch(() => {})
            .then(() => claimBattleRewards(cloudState.battles)).catch(() => {})
            .then(() => (cloudState.socialTab === "battles" ? ensureTeamBattleLoaded(true) : Promise.resolve()))
            .then(() => {
              renderCloudAccount(); renderSocial();
            });
        }).catch(() => {});
      }
    }

    // ハブの自分のカード／未ログイン時のローカルプレビューを描く
    function renderFriendsHub() {
      const signedIn = !!cloudState.user;
      const out = document.getElementById("friends-signed-out");
      const hub = document.getElementById("friends-hub");
      if (out) out.classList.toggle("hidden", signedIn);
      if (hub) hub.classList.toggle("hidden", !signedIn);
      // userData は index.html のインライン JS 側で定義されるため、未定義でも落ちないようにする
      const ud = (typeof userData !== "undefined" && userData) ? userData : {};
      const level = (typeof getLevelState === "function") ? getLevelState(cloudNum(ud.exp)).level : 1;
      const title = (typeof getFullTitle === "function") ? getFullTitle() : "学習者";
      const localTitle = document.getElementById("friends-local-title");
      if (localTitle) localTitle.textContent = title;
      const localStats = document.getElementById("friends-local-stats");
      if (localStats) localStats.textContent = `Lv.${level} ・ 🔥 ${cloudNum(ud.streak)}日 ・ 🪙 ${cloudNum(ud.coins)}`;
      if (!signedIn) return;
      const avatarEl = document.getElementById("friends-self-avatar");
      if (avatarEl) {
        const frame = getFrameItem(ud.equippedFrame);
        const avatar = AVATAR_ITEMS.find(a => a.id === ud.equippedAvatar);
        avatarEl.textContent = (avatar && avatar.emoji) || frame.emoji || "🦉";
        avatarEl.className = "w-12 h-12 rounded-2xl flex items-center justify-center text-2xl shrink-0 " + frame.box;
      }
      const titleEl = document.getElementById("friends-self-title");
      if (titleEl) titleEl.textContent = title;
      const levelEl = document.getElementById("friends-self-level");
      if (levelEl) levelEl.textContent = `Lv.${level}`;
      const statsEl = document.getElementById("friends-self-stats");
      if (statsEl) statsEl.textContent = `🔥 ${cloudNum(ud.streak)}日 ・ 👥 ${cloudState.friends.length}人`;
      const codeEl = document.getElementById("friends-self-code");
      if (codeEl) codeEl.textContent = (cloudState.profile && cloudState.profile.friend_code) || "----";
    }

    // アカウント画面（同期・公開範囲）とフレンド画面（申請・共有・ランキング・対戦）の描画
    function renderSocial() {
      const signedIn = !!cloudState.user;
      renderFriendsHub();
      renderFriendsRanking();
      const tabIds = {
        friends: "social-tab-friends",
        requests: "social-tab-requests",
        shares: "social-tab-shares",
        ranking: "social-tab-ranking",
        battles: "social-tab-battles"
      };
      const panelIds = {
        friends: "social-panel-friends",
        requests: "social-panel-requests",
        shares: "social-panel-shares",
        ranking: "social-panel-ranking",
        battles: "social-panel-battles"
      };
      const activeTab = FRIENDS_TABS.indexOf(cloudState.socialTab) >= 0 ? cloudState.socialTab : "friends";
      const activeCls = "flex-1 py-2 text-[11px] font-bold rounded-lg bg-white shadow-sm text-slate-900 transition cursor-pointer whitespace-nowrap";
      const idleCls = "flex-1 py-2 text-[11px] font-bold rounded-lg text-slate-500 hover:text-slate-800 transition cursor-pointer whitespace-nowrap";
      Object.keys(tabIds).forEach((k) => {
        const el = document.getElementById(tabIds[k]);
        if (el) el.className = k === activeTab ? activeCls : idleCls;
        const panel = document.getElementById(panelIds[k]);
        if (panel) panel.classList.toggle("hidden", k !== activeTab);
      });
      const badge = document.getElementById("social-request-badge");
      if (badge) {
        badge.textContent = String(cloudState.incoming.length);
        badge.classList.toggle("hidden", cloudState.incoming.length === 0);
      }
      const shareRows = signedIn ? collectFriendShares() : [];
      // 「共有」タブを開いている間は既読扱いにする
      if (signedIn && activeTab === "shares") {
        markSharesSeen(shareRows.map(r => r.entry.id));
      }
      const seenShareIds = new Set(getSeenShareIds());
      const unseenShares = shareRows.filter(r => !seenShareIds.has(r.entry.id)).length;
      const shareBadge = document.getElementById("social-share-badge");
      if (shareBadge) {
        shareBadge.textContent = String(unseenShares);
        shareBadge.classList.toggle("hidden", unseenShares === 0);
      }
      // ハブの通知バッジ（申請＋未読の共有）
      const hubBadge = document.getElementById("friends-hub-badge");
      if (hubBadge) {
        const total = cloudState.incoming.length + unseenShares;
        hubBadge.textContent = String(total);
        hubBadge.classList.toggle("hidden", !signedIn || total === 0);
      }
      if (!signedIn) return;
      renderFriendsGoals();
      renderFriendsBattles();
      renderFriendList();
      renderRequestLists();
      renderSharedResults();
    }

    // ===== 共同目標（S3: 相互目標・共同クエスト） =====
    function readGoalPending() {
      try {
        const p = JSON.parse(localStorage.getItem(GOAL_PENDING_KEY) || "null");
        return {
          questions: cloudNum(p && p.questions),
          correct: cloudNum(p && p.correct)
        };
      } catch (e) { return { questions: 0, correct: 0 }; }
    }
    function writeGoalPending(p) {
      try { localStorage.setItem(GOAL_PENDING_KEY, JSON.stringify({ questions: cloudNum(p.questions), correct: cloudNum(p.correct) })); } catch (e) {}
    }
    function readGoalRewarded() {
      try {
        const a = JSON.parse(localStorage.getItem(GOAL_REWARDED_KEY) || "[]");
        return Array.isArray(a) ? a.map(String) : [];
      } catch (e) { return []; }
    }
    function writeGoalRewarded(ids) {
      try { localStorage.setItem(GOAL_REWARDED_KEY, JSON.stringify(Array.from(new Set(ids)).slice(-200))); } catch (e) {}
    }

    // 解答のたびに呼ぶ。通信はせず、端末内に差分をためて共同目標の更新時にまとめて送る
    function noteFriendGoalAnswer(isCorrect) {
      if (!cloudState.user) return;
      const p = readGoalPending();
      p.questions += 1;
      if (isCorrect) p.correct += 1;
      writeGoalPending(p);
    }

    function goalRowFromRpc(data, fallback) {
      if (Array.isArray(data)) return data[0] || null;
      if (data && typeof data === "object") return data;
      return fallback || null;
    }

    // ためた解答数・正解数と連続日数を friend_goals に反映する。
    // 進捗と達成判定はサーバーの advance_friend_goal() だけが行う（直接 UPDATE は不可）。
    async function flushGoalProgress() {
      if (!supabaseClient || !cloudState.user) return;
      if (typeof LeapFriendGoals === "undefined") return;
      const uid = cloudState.user.id;
      const pending = readGoalPending();
      const goals = Array.isArray(cloudState.goals) ? cloudState.goals : [];
      if (!goals.length) {
        if (pending.questions || pending.correct) writeGoalPending({ questions: 0, correct: 0 });
        return;
      }
      let failed = false;
      for (const raw of goals) {
        const g = LeapFriendGoals.normalize(raw);
        if (LeapFriendGoals.statusOf(g) !== "active") continue;
        let amount = 0;
        if (g.target_type === "questions") amount = pending.questions;
        else if (g.target_type === "correct") amount = pending.correct;
        else if (g.target_type === "streak") {
          const streak = (typeof userData !== "undefined" && userData) ? cloudNum(userData.streak) : 0;
          amount = streak;
        }
        if (!amount) continue;
        try {
          let remaining = amount;
          // 1回の RPC は最大100までなので、超える分は分割して送る
          let guard = 0;
          while (remaining > 0 && guard < 20) {
            guard += 1;
            const chunk = Math.min(100, remaining);
            const res = await supabaseClient.rpc("advance_friend_goal", {
              p_goal_id: g.id,
              p_amount: chunk
            });
            if (res && res.error) { failed = true; break; }
            const updated = goalRowFromRpc(res && res.data, null);
            if (updated) {
              Object.assign(raw, updated);
              const latest = LeapFriendGoals.normalize(updated);
              // 期限切れ・キャンセル・達成済みになったら、この目標への残り送信は止める
              if (LeapFriendGoals.statusOf(latest) !== "active") break;
              // streak は同じ値なら進まないので1回で終了
              if (g.target_type === "streak" && updated) break;
            }
            if (g.target_type === "streak") break;
            remaining -= chunk;
          }
        } catch (e) { failed = true; }
      }
      if (!failed) writeGoalPending({ questions: 0, correct: 0 });
    }

    // 達成した目標のコインを1人1回だけ付与する。
    // 付与の可否はサーバーの claim_friend_goal_reward() が行ロック付きで決める
    // （同じアカウントの複数端末で同時に呼んでも true は1回だけ。
    //  進捗が目標未満のまま completed にされていても false になる）。
    async function claimGoalRewards(goals) {
      if (!supabaseClient || !cloudState.user) return;
      if (typeof LeapFriendGoals === "undefined") return;
      const list = Array.isArray(goals) ? goals : [];
      const rewarded = readGoalRewarded();
      let earned = 0;
      let claimedAny = false;
      for (const raw of list) {
        const g = LeapFriendGoals.normalize(raw);
        if (!g.id) continue;
        if (rewarded.includes(g.id)) continue;
        // クライアント側の見た目で completed でも、達成の最終判定はサーバーが実データで行う
        if (!LeapFriendGoals.isCompleted(g)) continue;
        try {
          const res = await supabaseClient.rpc("claim_friend_goal_reward", { p_goal_id: g.id });
          if (res && res.error) continue;
          if (res && res.data === true) {
            rewarded.push(g.id);
            writeGoalRewarded(rewarded);
            earned += LeapFriendGoals.REWARD_COINS;
            claimedAny = true;
            raw.rewarded_creator = true;
          } else {
            // サーバーが「もう付与済み／未達成」と判断したら、この端末でも再試行しない
            rewarded.push(g.id);
            writeGoalRewarded(rewarded);
          }
        } catch (e) {}
      }
      if (claimedAny && earned > 0) {
        if (typeof userData !== "undefined" && userData) {
          userData.coins = cloudNum(userData.coins) + earned;
          if (typeof saveUserData === "function") saveUserData();
          showToast(`🎯 共同目標を達成！ ${earned} コインを受け取りました`);
        }
      }
    }

    function goalValueOptions(type) {
      const vals = (typeof LeapFriendGoals !== "undefined" && LeapFriendGoals.TARGET_PRESETS[type]) || [50, 100, 200];
      return vals.map(v => `<option value="${v}">${v}${LeapFriendGoals.TARGET_UNITS[type] || ""}</option>`).join("");
    }

    function updateGoalPresetOptions() {
      const typeEl = document.getElementById("friends-goal-type");
      const valEl = document.getElementById("friends-goal-value");
      if (!typeEl || !valEl) return;
      valEl.innerHTML = goalValueOptions(typeEl.value);
      if (typeEl.value === "streak") valEl.value = "7";
      else if (typeEl.value === "correct") valEl.value = "60";
      else valEl.value = "100";
    }

    async function createFriendGoal() {
      if (!supabaseClient || !cloudState.user) return;
      if (typeof LeapFriendGoals === "undefined") return;
      const partnerEl = document.getElementById("friends-goal-partner");
      const typeEl = document.getElementById("friends-goal-type");
      const valEl = document.getElementById("friends-goal-value");
      const partnerId = partnerEl ? partnerEl.value : "";
      if (!partnerId) { showToast("目標を立てるフレンドを選んでください"); return; }
      const type = typeEl ? typeEl.value : "questions";
      const value = Number(valEl ? valEl.value : 100) || 1;
      const payload = LeapFriendGoals.buildCreatePayload(cloudState.user.id, partnerId, type, value);
      try {
        const res = await supabaseClient.from("friend_goals").insert(payload).select().single();
        if (res && res.error) throw res.error;
        if (res && res.data) cloudState.goals = [res.data, ...(cloudState.goals || [])];
        showToast("🎯 共同目標を作成しました");
        renderSocial();
      } catch (e) {
        showAlert({ title: "共同目標を作成できませんでした", message: "SQL（supabase/migration_friend_goals.sql）が適用されているか確認してください。", icon: "🎯" });
      }
    }

    async function cancelFriendGoal(id) {
      if (!supabaseClient || !cloudState.user || !id) return;
      const ok = await showConfirm({ title: "共同目標をやめますか？", message: "この目標は取り消され、進捗は残りません。", okText: "やめる", icon: "🎯" });
      if (!ok) return;
      try {
        const res = await supabaseClient.rpc("cancel_friend_goal", { p_goal_id: id });
        if (res && res.error) throw res.error;
        if (res && res.data !== true) { showToast("この目標はやめられません"); return; }
        const g = (cloudState.goals || []).find(x => String(x.id) === String(id));
        if (g) g.status = "cancelled";
        renderSocial();
        showToast("共同目標をやめました");
      } catch (e) {
        showToast("更新できませんでした");
      }
    }

    // ===== 非同期1対1対戦（B1） =====
    function battleFriendName(userId) {
      if (cloudState.user && userId === cloudState.user.id) return "あなた";
      const f = (cloudState.friends || []).find(x => x.userId === userId);
      return f ? friendTitle(f.profile) : "フレンド";
    }

    function battleRangeOptions() {
      const out = [];
      const leapParts = (typeof LEAP_PARTS !== "undefined" && Array.isArray(LEAP_PARTS)) ? LEAP_PARTS : [];
      const kobunParts = (typeof KOBUN_PART_DEFS !== "undefined" && Array.isArray(KOBUN_PART_DEFS)) ? KOBUN_PART_DEFS : [];
      out.push({ value: "leap:all", label: "LEAP 全Part" });
      leapParts.forEach(p => out.push({ value: `leap:${p.id}`, label: `LEAP ${p.name}` }));
      out.push({ value: "kobun:all", label: "古文 全範囲" });
      kobunParts.forEach(p => out.push({ value: `kobun:${p.id}`, label: `古文 ${p.name}` }));
      return out;
    }

    function battlePartPool(subject, partId) {
      const source = subject === "kobun" ? KOBUN_SOURCE : LEAP_SOURCE;
      if (String(partId) === "all") return { pool: source.slice(), part: { id: "all", name: "全範囲" } };
      let parts = [];
      if (subject === "kobun") {
        parts = (typeof KOBUN_PART_DEFS !== "undefined" && Array.isArray(KOBUN_PART_DEFS)) ? KOBUN_PART_DEFS : [];
      } else {
        parts = (typeof LEAP_PARTS !== "undefined" && Array.isArray(LEAP_PARTS)) ? LEAP_PARTS : [];
      }
      const part = parts.find(p => String(p.id) === String(partId));
      if (!part) return { pool: [], part: null };
      const pool = source.filter(w => Number(w.id) >= Number(part.start) && Number(w.id) <= Number(part.end));
      return { pool: pool, part: part };
    }

    function startFriendBattleQuiz(raw) {
      if (typeof LeapFriendBattles === "undefined") return;
      const b = LeapFriendBattles.normalize(raw);
      const subj = b.subject === "kobun" ? "kobun" : "leap";
      if (typeof currentSubject !== "undefined" && subj !== currentSubject) {
        if (typeof applySubject === "function") applySubject(subj, { silent: true });
        if (typeof loadPartSelection === "function") loadPartSelection();
      }
      const source = subj === "kobun" ? KOBUN_SOURCE : LEAP_SOURCE;
      const byId = new Map(source.map(w => [Number(w.id), w]));
      const pool = b.question_ids.map(id => byId.get(Number(id))).filter(Boolean);
      if (!pool.length) { showToast("対戦の問題が見つかりません"); return; }
      if (typeof isDailyMode !== "undefined") isDailyMode = false;
      if (typeof isWeakMode !== "undefined") isWeakMode = false;
      const otherId = b.challenger_id === (cloudState.user && cloudState.user.id) ? b.opponent_id : b.challenger_id;
      if (typeof selectedRange !== "undefined") selectedRange = { start: 1, end: 99999, label: `⚔️ 対戦 vs ${battleFriendName(otherId)}（${b.range_label}）` };
      if (typeof questionLimit !== "undefined") questionLimit = pool.length;
      if (typeof startQuizWithPool !== "function") return;
      startQuizWithPool(pool, {
        forceNormalMode: true,
        forceNormalStyle: true,
        questionCount: pool.length,
        battleRun: { id: b.id, questionIds: b.question_ids.slice(), subject: subj, label: b.range_label }
      });
    }

    async function createFriendBattle() {
      if (!supabaseClient || !cloudState.user) return;
      if (typeof LeapFriendBattles === "undefined") return;
      const oppEl = document.getElementById("battle-opponent");
      const rangeEl = document.getElementById("battle-range");
      const opponentId = oppEl ? oppEl.value : "";
      const rangeVal = rangeEl ? rangeEl.value : "";
      if (!opponentId) { showToast("対戦相手のフレンドを選んでください"); return; }
      if (!rangeVal || rangeVal.indexOf(":") < 0) { showToast("出題範囲を選んでください"); return; }
      const [subj, partId] = rangeVal.split(":");
      const picked = battlePartPool(subj === "kobun" ? "kobun" : "leap", partId);
      if (picked.pool.length < 10) { showToast("この範囲には10語未満のため対戦できません"); return; }
      const ids = LeapFriendBattles.pickQuestionIds(picked.pool, LeapFriendBattles.QUESTION_COUNT);
      if (ids.length < 10) { showToast("対戦の問題を用意できませんでした"); return; }
      const rangeLabel = `${subj === "kobun" ? "古文" : "LEAP"} ${picked.part ? picked.part.name : ""}`.trim();
      const payload = LeapFriendBattles.buildCreatePayload(cloudState.user.id, opponentId, subj, rangeLabel, ids);
      try {
        const res = await supabaseClient.from("friend_battles").insert(payload).select().single();
        if (res && res.error) throw res.error;
        const row = res && res.data;
        if (row) cloudState.battles = [row, ...(cloudState.battles || [])];
        showToast("⚔️ 対戦を作成しました。あなたから挑戦します");
        renderSocial();
        if (row) startFriendBattleQuiz(row);
      } catch (e) {
        showAlert({ title: "対戦を作成できませんでした", message: "SQL（supabase/migration_friend_battles.sql）が適用されているか確認してください。", icon: "⚔️" });
      }
    }

    async function startFriendBattle(id) {
      if (!supabaseClient || !cloudState.user || !id) return;
      if (typeof LeapFriendBattles === "undefined") return;
      const raw = (cloudState.battles || []).find(x => String(x.id) === String(id));
      if (!raw) return;
      const b = LeapFriendBattles.normalize(raw);
      if (!LeapFriendBattles.canPlay(b, cloudState.user.id)) { showToast("この対戦には挑戦できません"); return; }
      const o = LeapFriendBattles.outcomeFor(b, cloudState.user.id);
      if (o.isOpponent && o.status === "pending") {
        try {
          const res = await supabaseClient.rpc("accept_friend_battle", { p_battle_id: b.id });
          const updated = goalRowFromRpc(res && res.data, null);
          if (updated) Object.assign(raw, updated);
        } catch (e) {}
      }
      startFriendBattleQuiz(raw);
    }

    async function declineFriendBattle(id) {
      if (!supabaseClient || !cloudState.user || !id) return;
      const ok = await showConfirm({ title: "対戦を断りますか？", message: "この挑戦はお断りとして終了します。", okText: "断る", icon: "⚔️" });
      if (!ok) return;
      try {
        const res = await supabaseClient.rpc("decline_friend_battle", { p_battle_id: id });
        if (res && res.error) throw res.error;
        const updated = goalRowFromRpc(res && res.data, null);
        const raw = (cloudState.battles || []).find(x => String(x.id) === String(id));
        if (raw && updated) Object.assign(raw, updated);
        renderSocial();
        showToast("対戦を断りました");
      } catch (e) {
        showToast("更新できませんでした");
      }
    }

    async function rematchFriendBattle(id) {
      if (!supabaseClient || !cloudState.user || !id) return;
      if (typeof LeapFriendBattles === "undefined") return;
      const raw = (cloudState.battles || []).find(x => String(x.id) === String(id));
      if (!raw) return;
      const b = LeapFriendBattles.normalize(raw);
      const uid = cloudState.user.id;
      const otherId = b.challenger_id === uid ? b.opponent_id : b.challenger_id;
      const payload = LeapFriendBattles.buildCreatePayload(uid, otherId, b.subject, b.range_label, b.question_ids);
      try {
        const res = await supabaseClient.from("friend_battles").insert(payload).select().single();
        if (res && res.error) throw res.error;
        const row = res && res.data;
        if (row) cloudState.battles = [row, ...(cloudState.battles || [])];
        showToast("⚔️ リベンジ戦を作成しました");
        renderSocial();
        if (row) startFriendBattleQuiz(row);
      } catch (e) {
        showToast("リベンジ戦を作成できませんでした");
      }
    }

    function readBattleRewarded() {
      try {
        const a = JSON.parse(localStorage.getItem(BATTLE_REWARDED_KEY) || "[]");
        return Array.isArray(a) ? a.map(String) : [];
      } catch (e) { return []; }
    }
    function writeBattleRewarded(ids) {
      try { localStorage.setItem(BATTLE_REWARDED_KEY, JSON.stringify(Array.from(new Set(ids)).slice(-300))); } catch (e) {}
    }

    function grantBattleReward(coins, exp) {
      if (typeof userData === "undefined" || !userData) return;
      const c = cloudNum(coins);
      const e = cloudNum(exp);
      if (c > 0) userData.coins = cloudNum(userData.coins) + c;
      if (e > 0) {
        userData.exp = cloudNum(userData.exp) + e;
        if (typeof getLevelState === "function") userData.level = getLevelState(userData.exp).level;
        if (!userData.expLog || typeof userData.expLog !== "object") userData.expLog = {};
        const today = (typeof getTodayString === "function") ? getTodayString() : new Date().toISOString().slice(0, 10);
        userData.expLog[today] = cloudNum(userData.expLog[today]) + e;
        const keys = Object.keys(userData.expLog).sort();
        if (keys.length > 120) keys.slice(0, keys.length - 120).forEach(k => { delete userData.expLog[k]; });
      }
      if (typeof saveUserData === "function") saveUserData();
      if (typeof checkAchievements === "function") { try { checkAchievements(); } catch (err) {} }
      if (typeof cloudPushSoon === "function") cloudPushSoon("battle");
    }

    // 確定した対戦の報酬をサーバー RPC で受け取る。
    // 受取済みフラグは friend_battles に行ロック付きで記録されるため、
    // 同じアカウントの複数端末で同時に呼んでも1回しかもらえない。
    async function claimBattleRewards(battles) {
      if (!supabaseClient || !cloudState.user) return { coins: 0, exp: 0 };
      if (typeof LeapFriendBattles === "undefined") return { coins: 0, exp: 0 };
      const uid = cloudState.user.id;
      const list = Array.isArray(battles) ? battles : [];
      const processed = readBattleRewarded();
      let earnedCoins = 0;
      let earnedExp = 0;
      for (const raw of list) {
        const b = LeapFriendBattles.normalize(raw);
        if (!b.id) continue;
        if (processed.includes(b.id)) continue;
        const r = LeapFriendBattles.rewardFor(b, uid);
        if (!r.eligible && r.reason !== "claimed") continue;
        if (r.reason === "claimed") { processed.push(b.id); continue; }
        try {
          const res = await supabaseClient.rpc("claim_friend_battle_reward", { p_battle_id: b.id });
          if (res && res.error) continue;
          const data = res && res.data;
          if (data && data.claimed === true) {
            earnedCoins += cloudNum(data.coins);
            earnedExp += cloudNum(data.exp);
            processed.push(b.id);
            if (uid === b.challenger_id) raw.rewarded_challenger = true;
            else raw.rewarded_opponent = true;
          } else if (data && data.claimed === false) {
            // サーバーが「もう受取済み／対象外」と判断したら再試行しない
            processed.push(b.id);
            if (uid === b.challenger_id) raw.rewarded_challenger = true;
            else raw.rewarded_opponent = true;
          }
        } catch (e) {}
      }
      writeBattleRewarded(processed);
      if (earnedCoins > 0 || earnedExp > 0) {
        grantBattleReward(earnedCoins, earnedExp);
        const parts = [];
        if (earnedCoins > 0) parts.push(`🪙 +${earnedCoins} Coin`);
        if (earnedExp > 0) parts.push(`✨ +${earnedExp} EXP`);
        showToast(`⚔️ 対戦報酬を受け取りました！ ${parts.join(" / ")}`);
      }
      return { coins: earnedCoins, exp: earnedExp };
    }

    // クイズ終了時に quiz-engine.js から呼ばれる。自分の結果を1回だけ送信する
    async function onFriendBattleFinished(info) {
      if (!info || !info.id || !supabaseClient || !cloudState.user) return;
      if (typeof LeapFriendBattles === "undefined") return;
      const uid = cloudState.user.id;
      const banner = document.getElementById("result-battle-banner");
      const textEl = document.getElementById("result-battle-text");
      const setBanner = (text, ok) => {
        if (!banner) return;
        banner.classList.remove("hidden");
        banner.className = `rounded-xl p-3 text-left space-y-1 mt-2 border ${ok ? "bg-rose-50 border-rose-200" : "bg-slate-50 border-slate-200"}`;
        if (textEl) textEl.textContent = text;
      };
      try {
        const res = await supabaseClient.rpc("submit_friend_battle_result", {
          p_battle_id: info.id,
          p_score: Math.max(0, Math.min(10, Number(info.score) || 0)),
          p_elapsed: Math.max(0, Math.min(7200, Number(info.elapsedSec) || 0))
        });
        if (res && res.error) throw res.error;
        const updated = goalRowFromRpc(res && res.data, null);
        const idx = (cloudState.battles || []).findIndex(x => String(x.id) === String(info.id));
        if (updated) {
          if (idx >= 0) cloudState.battles[idx] = updated;
          else cloudState.battles = [updated, ...(cloudState.battles || [])];
        }
        const target = updated || (idx >= 0 ? cloudState.battles[idx] : null);
        const o = target ? LeapFriendBattles.outcomeFor(target, uid) : null;
        if (o && o.status === "completed") {
          const reward = target ? await claimBattleRewards([target]).catch(() => ({ coins: 0, exp: 0 })) : { coins: 0, exp: 0 };
          const rewardText = (reward.coins || reward.exp) ? ` ・ 報酬 🪙+${reward.coins} Coin ✨+${reward.exp} EXP` : "";
          if (o.result === "win") { setBanner(`🏆 対戦に勝利しました！（あなた ${o.myScore} - ${o.oppScore} 相手）${rewardText}`, true); showToast("🏆 対戦に勝利！"); }
          else if (o.result === "lose") { setBanner(`😢 対戦は敗北しました（あなた ${o.myScore} - ${o.oppScore} 相手）`, true); showToast("😢 対戦は敗北…"); }
          else { setBanner(`🤝 対戦は引き分けでした（${o.myScore} - ${o.oppScore}）${rewardText}`, true); showToast("🤝 対戦は引き分け"); }
        } else if (o && o.playedOpp) {
          setBanner("⚔️ 対戦結果を送信しました。結果はフレンド画面の「⚔️ 対戦」タブで確認できます。", true);
        } else {
          setBanner("⚔️ 対戦結果を送信しました。相手の挑戦を待ちましょう。", true);
        }
        renderSocial();
      } catch (e) {
        setBanner("⚔️ 対戦結果を送信できませんでした。フレンド画面の「⚔️ 対戦」タブからもう一度お試しください。", false);
      }
    }

    // ===== リアルタイム対戦（B2）=====
    const REALTIME_START_DELAY_MS = 3000;

    function readRealtimeParam() {
      try {
        if (typeof LeapRealtimeBattle === "undefined") return "";
        const params = new URLSearchParams(window.location.search);
        return LeapRealtimeBattle.parseRoomId(params.get("battle") || params.get("realtime") || "");
      } catch (e) { return ""; }
    }

    function savePendingRealtimeRoom(id) {
      const roomId = String(id || "").trim();
      if (!roomId) return;
      try { localStorage.setItem(PENDING_REALTIME_KEY, roomId); } catch (e) {}
    }
    function takePendingRealtimeRoom() {
      try { return localStorage.getItem(PENDING_REALTIME_KEY) || ""; } catch (e) { return ""; }
    }
    function clearPendingRealtimeRoom() {
      try { localStorage.removeItem(PENDING_REALTIME_KEY); } catch (e) {}
    }

    function realtimeInviteUrl(roomId) {
      return window.location.origin + window.location.pathname + "?battle=" + encodeURIComponent(roomId);
    }

    function checkRealtimeBattleParam() {
      const roomId = readRealtimeParam();
      if (!roomId) return;
      if (cloudState.user) {
        joinRealtimeBattle(roomId);
      } else {
        savePendingRealtimeRoom(roomId);
        cloudState.pendingRealtimeRoom = roomId;
        showToast("🔴 対戦ルームの招待です。ログインすると参加できます");
      }
    }

    function stopRealtimePolling() {
      if (cloudState.realtimePollTimer) { clearInterval(cloudState.realtimePollTimer); cloudState.realtimePollTimer = null; }
    }

    function startRealtimePolling(roomId) {
      stopRealtimePolling();
      if (!roomId) return;
      cloudState.realtimePollTimer = setInterval(() => {
        const cur = cloudState.realtimeRoom;
        if (!cur || String(cur.id) !== String(roomId) || !cloudState.user) { stopRealtimePolling(); return; }
        const st = typeof LeapRealtimeBattle !== "undefined" ? LeapRealtimeBattle.statusOf(cur) : "";
        if (st === "completed" || st === "cancelled" || st === "expired") { stopRealtimePolling(); return; }
        refreshRealtimeRoom(roomId);
      }, 5000);
    }

    function unsubscribeRealtimeRoom() {
      stopRealtimePolling();
      if (cloudState.realtimeTimer) { clearTimeout(cloudState.realtimeTimer); cloudState.realtimeTimer = null; }
      const ch = cloudState.realtimeChannel;
      cloudState.realtimeChannel = null;
      cloudState.realtimeChannelRoomId = "";
      if (ch && supabaseClient) {
        try { supabaseClient.removeChannel(ch); } catch (e) {}
      }
    }

    function leaveRealtimeRoom() {
      unsubscribeRealtimeRoom();
      cloudState.realtimeRoom = null;
      cloudState.realtimeStartedRoomId = "";
      renderRealtimeRoom();
    }

    function broadcastRealtimeRoom(row) {
      const ch = cloudState.realtimeChannel;
      if (!ch || typeof ch.send !== "function") return;
      const room = row ? goalRowFromRpc(row, null) : null;
      try {
        ch.send({ type: "broadcast", event: "room", payload: { room: room || null, at: Date.now() } });
      } catch (e) {}
    }

    async function refreshRealtimeRoom(roomId) {
      if (!supabaseClient || !cloudState.user || !roomId) return;
      try {
        const res = await supabaseClient.rpc("get_battle_room", { p_room_id: roomId });
        if (!res || res.error || !res.data) return;
        applyRealtimeRoom(res.data);
      } catch (e) {}
    }

    function subscribeRealtimeRoom(roomId) {
      if (!supabaseClient || !roomId || typeof LeapRealtimeBattle === "undefined") return;
      if (cloudState.realtimeChannel && cloudState.realtimeChannelRoomId === roomId) return;
      unsubscribeRealtimeRoom();
      const channel = supabaseClient.channel(LeapRealtimeBattle.channelName(roomId));
      channel.on("broadcast", { event: "room" }, (msg) => {
        const payload = msg && msg.payload ? msg.payload : {};
        if (payload.room) applyRealtimeRoom(payload.room);
        else refreshRealtimeRoom(roomId);
      });
      try {
        channel.on("postgres_changes", { event: "UPDATE", schema: "public", table: "battle_rooms", filter: `id=eq.${roomId}` }, (payload) => {
          if (payload && payload.new) applyRealtimeRoom(payload.new);
        });
      } catch (e) {}
      try { channel.subscribe(); } catch (e) {}
      cloudState.realtimeChannel = channel;
      cloudState.realtimeChannelRoomId = roomId;
      startRealtimePolling(roomId);
    }

    function applyRealtimeRoom(raw) {
      if (!raw || typeof LeapRealtimeBattle === "undefined") return;
      const room = LeapRealtimeBattle.normalize(raw);
      if (!room.id) return;
      if (cloudState.realtimeRoom && String(cloudState.realtimeRoom.id) !== room.id) return;
      cloudState.realtimeRoom = room;
      subscribeRealtimeRoom(room.id);
      renderRealtimeRoom();
      const uid = cloudState.user ? cloudState.user.id : "";
      if (room.status === "playing" && uid && LeapRealtimeBattle.isParticipant(room, uid) && cloudState.realtimeStartedRoomId !== room.id) {
        cloudState.realtimeStartedRoomId = room.id;
        const startedMs = Date.parse(room.started_at);
        const wait = isFinite(startedMs) ? Math.max(0, startedMs + REALTIME_START_DELAY_MS - Date.now()) : REALTIME_START_DELAY_MS;
        if (wait > 0) showToast(`🔴 対戦開始まで ${Math.ceil(wait / 1000)} 秒`);
        if (cloudState.realtimeTimer) clearTimeout(cloudState.realtimeTimer);
        cloudState.realtimeTimer = setTimeout(() => {
          cloudState.realtimeTimer = null;
          startRealtimeBattleQuiz(room);
        }, wait);
      } else if (room.status === "completed") {
        updateRealtimeResultBanner(room);
      }
      if (LeapRealtimeBattle.statusOf(room) === "expired") stopRealtimePolling();
    }

    function renderRealtimeBattleForm() {
      const rangeEl = document.getElementById("realtime-range");
      if (rangeEl && !rangeEl.options.length) {
        rangeEl.innerHTML = battleRangeOptions().map(o => `<option value="${escapeHtml(o.value)}">${escapeHtml(o.label)}</option>`).join("");
      }
    }

    function renderRealtimeRoom() {
      const box = document.getElementById("realtime-room-box");
      if (!box) return;
      const uid = cloudState.user ? cloudState.user.id : "";
      const room = cloudState.realtimeRoom;
      if (!room || !uid || typeof LeapRealtimeBattle === "undefined" || !LeapRealtimeBattle.isParticipant(room, uid)) {
        box.className = "hidden";
        box.innerHTML = "";
        return;
      }
      box.className = "space-y-2 rounded-xl border border-rose-200 bg-rose-50/60 p-3";
      const state = LeapRealtimeBattle.statusOf(room);
      const label = LeapRealtimeBattle.statusLabel(room);
      const isHost = LeapRealtimeBattle.isHost(room, uid);
      const totalQ = room.question_ids.length || 10;
      const link = realtimeInviteUrl(room.id);
      const scoreLine = (s, e) => (s === null || s === undefined) ? "未挑戦" : `${s}/${totalQ}問${e !== null && e !== undefined ? `（${e}秒）` : ""}`;
      let body = `<div class="flex items-center justify-between gap-2">
        <p class="text-xs font-extrabold text-rose-800">🔴 リアルタイム対戦 ・ ${escapeHtml(room.range_label)}</p>
        <span class="text-[10px] font-bold bg-white border border-rose-200 text-rose-700 px-1.5 py-0.5 rounded-full shrink-0">${escapeHtml(label)}</span>
      </div>`;
      if (state === "waiting" || state === "ready") {
        body += `<div class="bg-white border border-rose-100 rounded-lg p-2 space-y-1.5">
          <p class="text-[10px] font-bold text-slate-500">${isHost ? "招待リンクをフレンドに送ってください" : "ホストの開始を待っています"}</p>
          ${isHost ? `<p class="text-[10px] text-slate-600 break-all select-all">${escapeHtml(link)}</p>
          <button type="button" onclick="copyRealtimeLink()" class="w-full py-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-[11px] font-bold rounded-lg transition cursor-pointer">📋 招待リンクをコピー</button>` : ""}
        </div>`;
        const actions = [];
        if (LeapRealtimeBattle.canStart(room, uid)) {
          actions.push(`<button type="button" onclick="startRealtimeRoom()" class="flex-1 py-2 bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold rounded-lg transition cursor-pointer">▶ 対戦を開始する</button>`);
        }
        if (LeapRealtimeBattle.canCancel(room, uid)) {
          actions.push(`<button type="button" onclick="cancelRealtimeRoom()" class="px-3 py-2 bg-white border border-slate-200 text-slate-500 hover:text-rose-600 text-[11px] font-bold rounded-lg transition cursor-pointer">キャンセル</button>`);
        }
        actions.push(`<button type="button" onclick="leaveRealtimeRoom()" class="px-3 py-2 bg-white border border-slate-200 text-slate-500 text-[11px] font-bold rounded-lg transition cursor-pointer">閉じる</button>`);
        body += `<div class="flex gap-1.5">${actions.join("")}</div>`;
      } else if (state === "playing") {
        body += `<div class="bg-white border border-rose-100 rounded-lg p-2 space-y-1 text-[11px] text-slate-600">
          <p>あなた: <strong>${escapeHtml(scoreLine(isHost ? room.host_score : room.guest_score, isHost ? room.host_elapsed : room.guest_elapsed))}</strong></p>
          <p>相手: <strong>${escapeHtml(scoreLine(isHost ? room.guest_score : room.host_score, isHost ? room.guest_elapsed : room.host_elapsed))}</strong></p>
          <p class="text-[10px] text-slate-400">対戦は自動で始まります。結果は両者そろうと表示されます。</p>
        </div>`;
      } else if (state === "completed" || state === "cancelled" || state === "expired") {
        const o = LeapRealtimeBattle.outcomeFor(room, uid);
        let resultLine = "";
        if (state === "completed") {
          const mark = o.result === "win" ? "🏆 勝利！" : o.result === "lose" ? "😢 敗北" : "🤝 引き分け";
          const tieNote = realtimeTiebreakNote(room, o);
          resultLine = `<p class="text-sm font-extrabold text-slate-800">${mark}</p>${tieNote ? `<p class="text-[10px] font-bold text-rose-700">${escapeHtml(tieNote)}</p>` : ""}`;
        }
        body += `<div class="bg-white border border-rose-100 rounded-lg p-2 space-y-1 text-[11px] text-slate-600">
          ${resultLine}
          <p>あなた: <strong>${escapeHtml(scoreLine(o.myScore, o.myElapsed))}</strong></p>
          <p>相手: <strong>${escapeHtml(scoreLine(o.oppScore, o.oppElapsed))}</strong></p>
          <button type="button" onclick="leaveRealtimeRoom()" class="w-full mt-1 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-600 text-[11px] font-bold rounded-lg transition cursor-pointer">閉じる</button>
        </div>`;
      }
      box.innerHTML = body;
    }

    async function createRealtimeBattle() {
      if (!supabaseClient || !cloudState.user) { showToast("ログインするとリアルタイム対戦を使えます"); return; }
      if (typeof LeapFriendBattles === "undefined" || typeof LeapRealtimeBattle === "undefined") return;
      const rangeEl = document.getElementById("realtime-range");
      const rangeVal = rangeEl ? rangeEl.value : "";
      if (!rangeVal || rangeVal.indexOf(":") < 0) { showToast("出題範囲を選んでください"); return; }
      const [subj, partId] = rangeVal.split(":");
      const countEl = document.getElementById("realtime-count");
      const count = Math.max(5, Math.min(30, Number(countEl && countEl.value) || 10));
      const picked = battlePartPool(subj === "kobun" ? "kobun" : "leap", partId);
      if (picked.pool.length < count) { showToast(`この範囲には${count}語未満のため対戦できません`); return; }
      const ids = LeapFriendBattles.pickQuestionIds(picked.pool, count);
      if (ids.length < count) { showToast("対戦の問題を用意できませんでした"); return; }
      const rangeLabel = `${subj === "kobun" ? "古文" : "LEAP"} ${picked.part ? picked.part.name : ""}・${count}問`.trim();
      try {
        const res = await supabaseClient.rpc("create_battle_room", {
          p_subject: subj === "kobun" ? "kobun" : "leap",
          p_range_label: rangeLabel,
          p_question_ids: ids
        });
        if (res && res.error) throw res.error;
        const room = LeapRealtimeBattle.normalize(res && res.data);
        if (!room.id) throw new Error("room not created");
        cloudState.realtimeRoom = room;
        cloudState.realtimeStartedRoomId = "";
        subscribeRealtimeRoom(room.id);
        renderRealtimeRoom();
        showToast("🔴 ルームを作成しました。招待リンクを送りましょう");
      } catch (e) {
        showAlert({ title: "ルームを作成できませんでした", message: "SQL（supabase/migration_realtime_battles.sql）が適用されているか確認してください。", icon: "🔴" });
      }
    }

    async function joinRealtimeBattleFromInput() {
      const input = document.getElementById("realtime-join-input");
      const raw = input ? input.value : "";
      const roomId = (typeof LeapRealtimeBattle !== "undefined") ? LeapRealtimeBattle.parseRoomId(raw) : "";
      if (!roomId) { showToast("ルームIDまたは招待リンクを入力してください"); return; }
      await joinRealtimeBattle(roomId);
    }

    async function joinRealtimeBattle(roomId) {
      if (!supabaseClient || !cloudState.user) {
        if (roomId) { savePendingRealtimeRoom(roomId); cloudState.pendingRealtimeRoom = roomId; }
        showToast("ログインすると対戦ルームに参加できます");
        openAccount();
        return;
      }
      if (!roomId || typeof LeapRealtimeBattle === "undefined") return;
      try {
        const res = await supabaseClient.rpc("join_battle_room", { p_room_id: roomId });
        if (res && res.error) throw res.error;
        const room = LeapRealtimeBattle.normalize(res && res.data);
        if (!room.id) throw new Error("room not found");
        cloudState.realtimeRoom = room;
        cloudState.realtimeStartedRoomId = "";
        subscribeRealtimeRoom(room.id);
        broadcastRealtimeRoom(room);
        openFriends("battles");
        renderRealtimeRoom();
        showToast(room.status === "ready" && !LeapRealtimeBattle.isHost(room, cloudState.user.id)
          ? "🔴 対戦ルームに参加しました。ホストの開始を待っています"
          : "🔴 対戦ルームを開きました");
      } catch (e) {
        const msg = String((e && e.message) || "");
        let text = "ルームに参加できませんでした。";
        if (/full/i.test(msg)) text = "このルームは満員です。";
        else if (/expired/i.test(msg)) text = "このルームは期限切れです。";
        else if (/closed/i.test(msg)) text = "このルームは終了しています。";
        else if (/not found/i.test(msg)) text = "ルームが見つかりません。";
        else if (/Could not find|does not exist|PGRST/i.test(msg)) text = "SQL（supabase/migration_realtime_battles.sql）が適用されているか確認してください。";
        showAlert({ title: "参加できませんでした", message: text, icon: "🔴" });
      }
    }

    async function startRealtimeRoom() {
      const room = cloudState.realtimeRoom;
      if (!room || !supabaseClient || !cloudState.user || typeof LeapRealtimeBattle === "undefined") return;
      if (!LeapRealtimeBattle.canStart(room, cloudState.user.id)) { showToast("相手の参加待ちです"); return; }
      try {
        const res = await supabaseClient.rpc("start_battle_room", { p_room_id: room.id });
        if (res && res.error) throw res.error;
        const updated = LeapRealtimeBattle.normalize(res && res.data);
        cloudState.realtimeRoom = updated;
        broadcastRealtimeRoom(updated);
        applyRealtimeRoom(updated);
      } catch (e) {
        showToast("対戦を開始できませんでした");
      }
    }

    async function cancelRealtimeRoom() {
      const room = cloudState.realtimeRoom;
      if (!room || !supabaseClient || !cloudState.user || typeof LeapRealtimeBattle === "undefined") return;
      if (!LeapRealtimeBattle.canCancel(room, cloudState.user.id)) return;
      const ok = await showConfirm({ title: "ルームをキャンセルしますか？", message: "招待リンクは使えなくなります。", okText: "キャンセルする", icon: "🔴" });
      if (!ok) return;
      try {
        const res = await supabaseClient.rpc("cancel_battle_room", { p_room_id: room.id });
        if (res && res.error) throw res.error;
        const updated = LeapRealtimeBattle.normalize(res && res.data);
        cloudState.realtimeRoom = updated;
        broadcastRealtimeRoom(updated);
        renderRealtimeRoom();
        showToast("ルームをキャンセルしました");
      } catch (e) {
        showToast("キャンセルできませんでした");
      }
    }

    async function copyRealtimeLink() {
      const room = cloudState.realtimeRoom;
      if (!room) return;
      const url = realtimeInviteUrl(room.id);
      try {
        if (typeof copyTextToClipboard === "function") await copyTextToClipboard(url);
        else if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(url);
        showToast("招待リンクをコピーしました");
      } catch (e) {
        showToast("コピーできませんでした。リンクを長押しでコピーしてください");
      }
    }

    function startRealtimeBattleQuiz(raw) {
      if (typeof LeapRealtimeBattle === "undefined") return;
      const room = LeapRealtimeBattle.normalize(raw);
      const uid = cloudState.user ? cloudState.user.id : "";
      if (!uid || !LeapRealtimeBattle.isParticipant(room, uid)) return;
      if (room.status !== "playing") return;
      const subj = room.subject === "kobun" ? "kobun" : "leap";
      if (typeof currentSubject !== "undefined" && subj !== currentSubject) {
        if (typeof applySubject === "function") applySubject(subj, { silent: true });
        if (typeof loadPartSelection === "function") loadPartSelection();
      }
      const source = subj === "kobun" ? KOBUN_SOURCE : LEAP_SOURCE;
      const byId = new Map(source.map(w => [Number(w.id), w]));
      const pool = room.question_ids.map(id => byId.get(Number(id))).filter(Boolean);
      if (!pool.length) { showToast("対戦の問題が見つかりません"); return; }
      if (typeof isDailyMode !== "undefined") isDailyMode = false;
      if (typeof isWeakMode !== "undefined") isWeakMode = false;
      if (typeof selectedRange !== "undefined") selectedRange = { start: 1, end: 99999, label: `🔴 リアルタイム対戦（${room.range_label}）` };
      if (typeof questionLimit !== "undefined") questionLimit = pool.length;
      if (typeof startQuizWithPool !== "function") return;
      startQuizWithPool(pool, {
        forceNormalMode: true,
        forceNormalStyle: true,
        questionCount: pool.length,
        battleRun: { id: room.id, questionIds: room.question_ids.slice(), subject: subj, label: room.range_label, realtime: true }
      });
    }

    function realtimeTiebreakNote(room, o) {
      if (!room || !o || o.myScore === null || o.oppScore === null) return "";
      if (o.myScore !== o.oppScore) return "";
      if (o.myElapsed === null || o.oppElapsed === null || o.myElapsed === o.oppElapsed) return "";
      return `（同点・タイム差で判定：あなた ${o.myElapsed}秒 / 相手 ${o.oppElapsed}秒）`;
    }

    function updateRealtimeResultBanner(room) {
      if (!room || !cloudState.user || typeof LeapRealtimeBattle === "undefined") return;
      const banner = document.getElementById("result-battle-banner");
      const textEl = document.getElementById("result-battle-text");
      if (!banner || !textEl) return;
      if (cloudState.realtimeRoom && String(cloudState.realtimeRoom.id) !== String(room.id)) return;
      const o = LeapRealtimeBattle.outcomeFor(room, cloudState.user.id);
      if (!o.allowed) return;
      banner.classList.remove("hidden");
      if (o.status === "completed") {
        const mark = o.result === "win" ? "🏆 リアルタイム対戦に勝利しました！" : o.result === "lose" ? "😢 リアルタイム対戦は敗北しました" : "🤝 リアルタイム対戦は引き分けでした";
        const timeText = o.myElapsed !== null || o.oppElapsed !== null
          ? `・あなた ${o.myElapsed ?? "-"}秒 / 相手 ${o.oppElapsed ?? "-"}秒` : "";
        banner.className = "rounded-xl p-3 text-left space-y-1 mt-2 border bg-rose-50 border-rose-200";
        textEl.textContent = `${mark}（あなた ${o.myScore} - ${o.oppScore} 相手${timeText}）${realtimeTiebreakNote(room, o)}`;
      } else if (o.playedMine && !o.playedOpp) {
        banner.className = "rounded-xl p-3 text-left space-y-1 mt-2 border bg-slate-50 border-slate-200";
        textEl.textContent = `🔴 結果を送信しました（あなた ${o.myScore}/${room.question_ids.length || 10}問・${o.myElapsed}秒）。相手の結果を待っています…`;
      }
    }

    async function onRealtimeBattleFinished(info) {
      if (!info || !info.id || !supabaseClient || !cloudState.user) return;
      if (typeof LeapRealtimeBattle === "undefined") return;
      const banner = document.getElementById("result-battle-banner");
      const textEl = document.getElementById("result-battle-text");
      const setBanner = (text, ok) => {
        if (!banner) return;
        banner.classList.remove("hidden");
        banner.className = `rounded-xl p-3 text-left space-y-1 mt-2 border ${ok ? "bg-rose-50 border-rose-200" : "bg-slate-50 border-slate-200"}`;
        if (textEl) textEl.textContent = text;
      };
      try {
        const res = await supabaseClient.rpc("submit_battle_room_result", {
          p_room_id: info.id,
          p_score: Math.max(0, Math.min(1000, Number(info.score) || 0)),
          p_elapsed: Math.max(0, Math.min(7200, Number(info.elapsedSec) || 0))
        });
        if (res && res.error) throw res.error;
        const room = LeapRealtimeBattle.normalize(res && res.data);
        if (room.id) {
          cloudState.realtimeRoom = room;
          broadcastRealtimeRoom(room);
          renderRealtimeRoom();
          updateRealtimeResultBanner(room);
          if (room.status !== "completed") {
            setBanner("🔴 結果を送信しました。相手の結果を待っています…", true);
          }
        } else {
          setBanner("🔴 結果を送信しました。", true);
        }
      } catch (e) {
        setBanner("🔴 結果を送信できませんでした。通信状態を確認してください。", false);
      }
    }

    // ページを閉じる・離れる瞬間のbest effort送信（途中結果を残して相手の待ちを解消）
    function submitRealtimeResultOnHide() {
      if (typeof getActiveRealtimeBattleInfo !== "function") return;
      const info = getActiveRealtimeBattleInfo();
      if (!info || !info.id || !SUPABASE_CONFIG.url || !SUPABASE_CONFIG.anonKey) return;
      let token = "";
      try {
        const key = Object.keys(localStorage).find(k => /^sb-.*-auth-token$/.test(k));
        if (key) {
          const saved = JSON.parse(localStorage.getItem(key) || "null");
          token = (saved && saved.access_token) || (saved && saved.currentSession && saved.currentSession.access_token) || "";
        }
      } catch (e) {}
      try {
        fetch(SUPABASE_CONFIG.url.replace(/\/$/, "") + "/rest/v1/rpc/submit_battle_room_result", {
          method: "POST",
          keepalive: true,
          headers: {
            "Content-Type": "application/json",
            apikey: SUPABASE_CONFIG.anonKey,
            Authorization: "Bearer " + (token || SUPABASE_CONFIG.anonKey)
          },
          body: JSON.stringify({
            p_room_id: info.id,
            p_score: Math.max(0, Math.min(1000, Number(info.score) || 0)),
            p_elapsed: Math.max(0, Math.min(7200, Number(info.elapsedSec) || 0))
          })
        }).catch(() => {});
      } catch (e) {}
    }
    if (typeof window !== "undefined" && window.addEventListener) {
      window.addEventListener("pagehide", submitRealtimeResultOnHide);
      window.addEventListener("beforeunload", submitRealtimeResultOnHide);
    }

    // ===== チーム対抗戦（B8: 3人1組の合計スコア） =====
    function teamBattleErrorText(err) {
      const code = String((err && err.code) || "");
      const msg = String((err && err.message) || err || "");
      if (code === "PGRST202" || code === "42883" || /get_team_leaderboard|friend_teams|schema cache/i.test(msg)) {
        return "チーム対抗戦のSQL（supabase/migration_friend_teams.sql）が未適用です。";
      }
      if (/team full/i.test(msg)) return "このチームは満員です（3人まで）。";
      if (/already in team/i.test(msg)) return "すでに別のチームに入っています。";
      if (/team not found/i.test(msg)) return "招待コードのチームが見つかりません。";
      if (/not signed in/i.test(msg)) return "ログインが必要です。";
      return "チーム情報を取得できませんでした。通信状態を確認してください。";
    }

    function stopTeamBattlePolling() {
      if (cloudState.teamPollTimer) { clearInterval(cloudState.teamPollTimer); cloudState.teamPollTimer = null; }
    }

    function startTeamBattlePolling() {
      if (cloudState.teamPollTimer) return;
      cloudState.teamPollTimer = setInterval(() => {
        if (!supabaseClient || !cloudState.user) { stopTeamBattlePolling(); return; }
        const scr = document.getElementById("screen-friends");
        if (!scr || scr.classList.contains("hidden") || cloudState.socialTab !== "battles") return;
        ensureTeamBattleLoaded(true);
      }, 45000);
    }

    function refreshTeamBattle() {
      if (!supabaseClient || !cloudState.user) return Promise.resolve();
      return ensureTeamBattleLoaded(true);
    }

    function ensureTeamBattleLoaded(force) {
      if (!supabaseClient || !cloudState.user) return Promise.resolve();
      if (typeof LeapTeamBattle === "undefined") return Promise.resolve();
      if (!force && cloudState.teamBattleLoadedFor === cloudState.user.id) return Promise.resolve();
      cloudState.teamBattleLoadedFor = cloudState.user.id;
      cloudState.teamBattleLoading = true;
      cloudState.teamBattleError = "";
      // 手動・自動更新時は自分の学習データを先にクラウドへ反映してからランキングを取得する
      const prep = force && typeof cloudPush === "function"
        ? Promise.resolve(cloudPush("team")).catch(() => false)
        : Promise.resolve(false);
      return prep.then(() => supabaseClient.rpc("get_team_leaderboard", { p_limit: 50 })).then((res) => {
        if (res && res.error) throw res.error;
        let data = res ? res.data : [];
        if (typeof data === "string") { try { data = JSON.parse(data); } catch (e) { data = []; } }
        if (data && !Array.isArray(data) && Array.isArray(data.teams)) data = data.teams;
        cloudState.teamTeams = Array.isArray(data) ? data : [];
        cloudState.teamBattleError = "";
        cloudState.teamBattleFetchedAt = Date.now();
      }).catch((err) => {
        // 失敗時も取得済み扱いにして自動リトライの無限ループを防ぐ（再更新で取り直す）
        cloudState.teamBattleLoadedFor = cloudState.user ? cloudState.user.id : "";
        cloudState.teamBattleError = teamBattleErrorText(err);
      }).then(() => {
        cloudState.teamBattleLoading = false;
        renderTeamBattle();
      });
    }

    function renderTeamBattle() {
      const wrap = document.getElementById("social-battle-team");
      if (!wrap) return;
      if (!cloudState.user || typeof LeapTeamBattle === "undefined") { wrap.innerHTML = ""; return; }
      const uid = cloudState.user.id;
      startTeamBattlePolling();
      if (cloudState.teamBattleLoadedFor !== uid && !cloudState.teamBattleLoading) {
        ensureTeamBattleLoaded(false);
      }
      const teams = LeapTeamBattle.rankTeams(cloudState.teamTeams || []);
      const mine = LeapTeamBattle.myTeam(teams, uid);
      const memberRow = (m, isMe) => m
        ? `<div class="flex items-center justify-between gap-2 bg-slate-50 rounded-lg px-2 py-1.5">
            <span class="min-w-0 truncate text-[11px] font-bold text-slate-700">${escapeHtml(m.display_name)}${isMe ? `<span class="text-sky-700">（あなた）</span>` : ""}</span>
            <span class="shrink-0 text-[10px] font-bold text-indigo-600 tabular-nums">⚡ ${m.week_exp} EXP</span>
          </div>`
        : `<div class="flex items-center justify-between gap-2 bg-slate-50 border border-dashed border-slate-200 rounded-lg px-2 py-1.5 text-[11px] font-bold text-slate-300">
            <span>空き枠</span><span class="text-[10px]">招待コードで参加</span>
          </div>`;
      let mineHtml = "";
      if (mine) {
        const slots = mine.members.map((m) => memberRow(m, String(m.user_id) === uid))
          .concat(LeapTeamBattle.openSlots(mine).map(() => memberRow(null, false)));
        const isOwner = mine.owner_id === uid;
        mineHtml = `<div class="rounded-xl border border-indigo-200 bg-indigo-50/50 p-2.5 space-y-2">
          <div class="flex items-center justify-between gap-2">
            <p class="text-[11px] font-extrabold text-indigo-900 truncate">🏅 ${escapeHtml(mine.name)} <span class="text-[10px] text-indigo-500">${mine.rank ? `${mine.rank}位` : ""}</span></p>
            <span class="shrink-0 text-[10px] font-bold text-indigo-700 tabular-nums">合計 ${mine.total_week_exp} EXP</span>
          </div>
          <div class="space-y-1">${slots.join("")}</div>
          <div class="flex flex-wrap items-center gap-1.5">
            <span class="text-[10px] font-bold text-slate-500">招待コード</span>
            <code class="text-xs font-extrabold tracking-widest text-indigo-800 bg-white border border-indigo-200 rounded-md px-2 py-0.5">${escapeHtml(mine.invite_code)}</code>
            <button type="button" onclick="copyTeamInviteCode('${escapeHtml(mine.invite_code)}')" class="px-2 py-1 bg-white hover:bg-slate-100 border border-slate-300 text-[10px] font-bold rounded-md transition cursor-pointer">コピー</button>
            <button type="button" onclick="leaveTeamBattle()" class="px-2 py-1 bg-white hover:bg-rose-50 border border-rose-200 text-rose-600 text-[10px] font-bold rounded-md transition cursor-pointer ml-auto">${isOwner ? "解散" : "抜ける"}</button>
          </div>
          ${mine.members.length < LeapTeamBattle.TEAM_SIZE ? `<p class="text-[10px] text-indigo-700 font-bold">あと ${LeapTeamBattle.TEAM_SIZE - mine.members.length} 人でフルメンバーです。</p>` : `<p class="text-[10px] text-emerald-700 font-bold">3人そろっています。</p>`}
        </div>`;
      } else {
        mineHtml = `<div class="space-y-2">
          <div class="flex gap-1.5">
            <input id="team-create-name" type="text" maxlength="24" placeholder="チーム名（例: 朝の英単語部）" class="flex-1 min-w-0 px-2 py-2 bg-slate-50 border border-slate-200 rounded-xl text-[11px] font-bold text-slate-700 placeholder:text-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-200">
            <button type="button" onclick="createTeamBattle()" class="px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold rounded-xl transition shrink-0 cursor-pointer">チーム作成</button>
          </div>
          <div class="flex gap-1.5">
            <input id="team-join-code" type="text" maxlength="16" placeholder="招待コード" class="flex-1 min-w-0 px-2 py-2 bg-slate-50 border border-slate-200 rounded-xl text-[11px] font-bold uppercase tracking-widest text-slate-700 placeholder:text-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-200">
            <button type="button" onclick="joinTeamBattleFromInput()" class="px-3 py-2 bg-slate-800 hover:bg-slate-900 text-white text-[11px] font-bold rounded-xl transition shrink-0 cursor-pointer">参加</button>
          </div>
        </div>`;
      }
      const board = teams.slice(0, 10).map((t) => {
        const isMine = t.is_my_team || LeapTeamBattle.isMember(t, uid);
        return `<div class="flex items-center gap-2 rounded-lg px-2 py-1.5 ${isMine ? "bg-indigo-50 border border-indigo-200" : "bg-slate-50"}">
          <span class="w-8 shrink-0 text-[11px] font-extrabold text-slate-500 tabular-nums">${t.rank === 1 ? "🥇" : t.rank === 2 ? "🥈" : t.rank === 3 ? "🥉" : `${t.rank}位`}</span>
          <span class="min-w-0 flex-1 truncate text-[11px] font-bold ${isMine ? "text-indigo-800" : "text-slate-700"}">${escapeHtml(t.name)}${isMine ? "（あなたのチーム）" : ""}</span>
          <span class="shrink-0 text-[10px] text-slate-400 tabular-nums">${t.members.length}/${LeapTeamBattle.TEAM_SIZE}人</span>
          <span class="w-20 shrink-0 text-right text-xs font-extrabold text-indigo-700 tabular-nums">${t.total_week_exp}<span class="text-[9px] font-bold text-slate-400 ml-0.5">EXP</span></span>
        </div>`;
      }).join("");
      wrap.innerHTML = `<div class="bg-white border border-indigo-200 rounded-2xl p-3 shadow-sm space-y-2">
        <div class="flex items-center justify-between gap-2">
          <p class="text-xs font-bold text-slate-700">🧑‍🤝‍🧑 チーム対抗戦（3人1組）</p>
          <button type="button" onclick="refreshTeamBattle()" class="px-2 py-1 bg-white hover:bg-slate-50 border border-indigo-200 text-indigo-700 text-[10px] font-bold rounded-md transition shrink-0 cursor-pointer">🔄 更新</button>
        </div>
        <p class="text-[10px] text-slate-400 leading-relaxed">3人の今週EXPの合計スコアで他のチームと競います。チームを作って招待コードを友達に渡すか、コードを入力して参加してください（1人1チーム・最大3人）。メンバーの最新EXPは各自の同期後に反映されます。</p>
        <p class="text-[10px] text-slate-400">${cloudState.teamBattleFetchedAt ? `最終取得 ${new Date(cloudState.teamBattleFetchedAt).toLocaleTimeString("ja-JP")}・45秒ごとに自動更新` : "45秒ごとに自動更新"}</p>
        ${cloudState.teamBattleLoading ? `<p class="text-[11px] text-slate-400">読み込み中...</p>` : ""}
        ${cloudState.teamBattleError ? `<p class="text-[11px] font-bold text-rose-600 leading-relaxed">${escapeHtml(cloudState.teamBattleError)}</p>` : ""}
        ${mineHtml}
        <div class="space-y-1">
          <p class="text-[10px] font-bold text-slate-500">週間チームランキング</p>
          ${board || (!cloudState.teamBattleLoading ? `<p class="text-[10px] text-slate-400">まだチームがありません。最初のチームを作りましょう。</p>` : "")}
        </div>
      </div>`;
    }

    async function createTeamBattle() {
      if (!supabaseClient || !cloudState.user || typeof LeapTeamBattle === "undefined") return;
      const input = document.getElementById("team-create-name");
      const name = LeapTeamBattle.normalizeName(input ? input.value : "");
      const err = LeapTeamBattle.validateName(name);
      if (err) { showToast(err); return; }
      try {
        const res = await supabaseClient.rpc("create_friend_team", { p_name: name });
        if (res && res.error) throw res.error;
        showToast("🧑‍🤝‍🧑 チームを作成しました");
        await ensureTeamBattleLoaded(true);
      } catch (e) {
        showToast(teamBattleErrorText(e));
      }
    }

    async function joinTeamBattleFromInput() {
      if (!supabaseClient || !cloudState.user || typeof LeapTeamBattle === "undefined") return;
      const input = document.getElementById("team-join-code");
      const code = LeapTeamBattle.normalizeInviteCode(input ? input.value : "");
      if (!code) { showToast("招待コードを入力してください"); return; }
      try {
        const res = await supabaseClient.rpc("join_friend_team", { p_code: code });
        if (res && res.error) throw res.error;
        showToast("🧑‍🤝‍🧑 チームに参加しました");
        await ensureTeamBattleLoaded(true);
      } catch (e) {
        showToast(teamBattleErrorText(e));
      }
    }

    async function leaveTeamBattle() {
      if (!supabaseClient || !cloudState.user || typeof LeapTeamBattle === "undefined") return;
      const teams = LeapTeamBattle.rankTeams(cloudState.teamTeams || []);
      const mine = LeapTeamBattle.myTeam(teams, cloudState.user.id);
      const isOwner = !!(mine && mine.owner_id === cloudState.user.id);
      const ok = await showConfirm({
        title: isOwner ? "チームを解散しますか？" : "チームを抜けますか？",
        message: isOwner ? "オーナーが抜けるとチームは解散し、メンバーも抜けます。" : "招待コードを使ってもう一度参加できます。",
        okText: isOwner ? "解散する" : "抜ける",
        icon: "🧑‍🤝‍🧑",
        danger: isOwner
      });
      if (!ok) return;
      try {
        const res = await supabaseClient.rpc("leave_friend_team");
        if (res && res.error) throw res.error;
        showToast(isOwner ? "チームを解散しました" : "チームを抜けました");
        await ensureTeamBattleLoaded(true);
      } catch (e) {
        showToast(teamBattleErrorText(e));
      }
    }

    async function copyTeamInviteCode(code) {
      const text = String(code || "").toUpperCase();
      if (!text) return;
      if (typeof copyTextToClipboard === "function") await copyTextToClipboard(text);
      showToast("招待コードをコピーしました: " + text);
    }

    // 週間対戦リーグ（B3）: 今週の確定対戦を勝点（勝3/分1/負0）で集計
    function renderFriendsBattleLeague() {
      const box = document.getElementById("social-battle-league");
      if (!box) return;
      if (typeof LeapFriendBattles === "undefined" || !cloudState.user) { box.innerHTML = ""; return; }
      const uid = cloudState.user.id;
      const players = [{ id: uid, name: "あなた", isSelf: true }]
        .concat((cloudState.friends || []).filter(f => f.userId !== uid).map(f => ({ id: f.userId, name: friendTitle(f.profile), isSelf: false })));
      const league = LeapFriendBattles.weeklyLeague(cloudState.battles || [], players, Date.now());
      const medal = (rank) => rank === 1 ? "🥇" : rank === 2 ? "🥈" : rank === 3 ? "🥉" : `${rank}位`;
      const rows = league.rows.map((r) => `<div class="flex items-center gap-2 rounded-lg px-2 py-1.5 ${r.isSelf ? "bg-sky-50 border border-sky-200" : "bg-slate-50"}">
        <span class="w-8 shrink-0 text-[11px] font-extrabold text-slate-500 tabular-nums">${medal(r.rank)}</span>
        <span class="min-w-0 flex-1 text-[11px] font-bold ${r.isSelf ? "text-sky-800" : "text-slate-700"} truncate">${escapeHtml(r.name)}${r.isSelf ? "（あなた）" : ""}</span>
        <span class="text-[10px] text-slate-400 shrink-0 tabular-nums">${r.wins}勝${r.draws}分${r.losses}敗</span>
        <span class="w-12 text-right text-xs font-extrabold ${r.points > 0 ? "text-emerald-700" : "text-slate-400"} tabular-nums shrink-0">${r.points}<span class="text-[9px] font-bold text-slate-400 ml-0.5">pt</span></span>
      </div>`).join("");
      box.innerHTML = `<div class="bg-white border border-slate-200 rounded-2xl p-3 shadow-sm space-y-2">
        <div class="flex items-center justify-between gap-2">
          <p class="text-xs font-bold text-slate-700">🏆 週間対戦リーグ</p>
          <span class="text-[10px] font-bold text-slate-400 shrink-0">${escapeHtml(league.from)} 〜 ${escapeHtml(league.to)}</span>
        </div>
        <p class="text-[10px] text-slate-400 leading-relaxed">今週確定したフレンドとの対戦の勝点です（勝ち=3 / 引き分け=1 / 負け=0）。毎週月曜にリセットされます。</p>
        <div class="space-y-1">${rows}</div>
        ${league.battles === 0 ? `<p class="text-[10px] text-slate-400">今週の確定対戦はまだありません。</p>` : ""}
      </div>`;
    }

    function renderFriendsBattles() {
      renderFriendsBattleLeague();
      renderRealtimeBattleForm();
      renderRealtimeRoom();
      renderTeamBattle();
      const wrap = document.getElementById("social-battle-list");
      if (!wrap) return;
      if (typeof LeapFriendBattles === "undefined") { wrap.innerHTML = ""; return; }
      const oppEl = document.getElementById("battle-opponent");
      const rangeEl = document.getElementById("battle-range");
      const friends = cloudState.friends || [];
      if (oppEl) {
        const sig = friends.map(f => f.userId).join(",");
        if (oppEl.dataset.sig !== sig) {
          oppEl.dataset.sig = sig;
          oppEl.innerHTML = friends.length
            ? friends.map(f => `<option value="${escapeHtml(f.userId)}">${escapeHtml(friendTitle(f.profile))}</option>`).join("")
            : `<option value="">フレンドがいません</option>`;
          oppEl.disabled = friends.length === 0;
        }
      }
      if (rangeEl && !rangeEl.options.length) {
        rangeEl.innerHTML = battleRangeOptions().map(o => `<option value="${escapeHtml(o.value)}">${escapeHtml(o.label)}</option>`).join("");
      }
      const uid = cloudState.user ? cloudState.user.id : "";
      const battles = (Array.isArray(cloudState.battles) ? cloudState.battles : [])
        .map(raw => LeapFriendBattles.normalize(raw))
        .filter(b => b.id);
      if (!battles.length) {
        wrap.innerHTML = `<div class="bg-white border border-dashed border-slate-300 rounded-2xl p-5 text-center"><p class="text-2xl">⚔️</p><p class="text-xs font-bold text-slate-600 mt-1">まだ対戦がありません</p><p class="text-[11px] text-slate-400 mt-0.5">上のフォームからフレンドに挑戦状を送りましょう。</p></div>`;
        return;
      }
      const fmtTime = (sec) => (sec === null || sec === undefined) ? "" : `（${sec}秒）`;
      const cards = battles.map((b) => {
        const o = LeapFriendBattles.outcomeFor(b, uid);
        const totalQ = Math.max(1, b.question_ids.length || 10);
        const fmtScore = (score) => (score === null || score === undefined) ? "未挑戦" : `${score}/${totalQ}`;
        const otherId = o.isChallenger ? b.opponent_id : b.challenger_id;
        const oppName = battleFriendName(otherId);
        let badge = "";
        let badgeCls = "text-slate-500 bg-slate-100";
        if (o.status === "completed") {
          if (o.result === "win") { badge = "🏆 勝利！"; badgeCls = "text-amber-800 bg-amber-100"; }
          else if (o.result === "lose") { badge = "😢 敗北"; badgeCls = "text-rose-700 bg-rose-100"; }
          else { badge = "🤝 引き分け"; badgeCls = "text-slate-600 bg-slate-100"; }
        } else if (o.status === "expired") { badge = "⌛ 期限切れ"; }
        else if (o.status === "declined") { badge = "お断り"; }
        else if (LeapFriendBattles.canPlay(b, uid)) { badge = "あなたの番です"; badgeCls = "text-emerald-700 bg-emerald-100"; }
        else if (!o.playedMine) { badge = "あなたの結果待ち"; badgeCls = "text-amber-700 bg-amber-50"; }
        else { badge = "相手の挑戦待ち"; badgeCls = "text-sky-700 bg-sky-50"; }
        const playBtn = LeapFriendBattles.canPlay(b, uid)
          ? `<button type="button" onclick="startFriendBattle('${escapeHtml(b.id)}')" class="flex-1 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold rounded-lg transition cursor-pointer">⚔️ 挑戦する</button>`
          : "";
        const declineBtn = LeapFriendBattles.canDecline(b, uid)
          ? `<button type="button" onclick="declineFriendBattle('${escapeHtml(b.id)}')" class="px-3 py-2 bg-white border border-slate-200 text-slate-500 hover:text-rose-600 text-[11px] font-bold rounded-lg transition cursor-pointer">断る</button>`
          : "";
        const rematchBtn = (o.status === "completed" || o.status === "expired" || o.status === "declined")
          ? `<button type="button" onclick="rematchFriendBattle('${escapeHtml(b.id)}')" class="flex-1 py-2 bg-slate-800 hover:bg-slate-900 text-white text-[11px] font-bold rounded-lg transition cursor-pointer">⚔️ リベンジ</button>`
          : "";
        const actions = (playBtn || declineBtn || rematchBtn)
          ? `<div class="flex gap-1.5 pt-1">${playBtn}${declineBtn}${rematchBtn}</div>` : "";
        return `<div class="bg-white border border-slate-200 rounded-2xl p-3 shadow-sm space-y-1.5">
          <div class="flex items-center justify-between gap-2">
            <p class="text-xs font-extrabold text-slate-800 truncate">⚔️ ${escapeHtml(oppName)} ・ ${escapeHtml(b.range_label)}</p>
            <span class="text-[10px] font-bold px-1.5 py-0.5 rounded-full shrink-0 ${badgeCls}">${badge}</span>
          </div>
          <div class="flex items-center justify-between text-[11px] text-slate-500">
            <span>あなた <strong class="text-slate-800">${fmtScore(o.myScore)}</strong>${fmtTime(o.myElapsed)}</span>
            <span>${escapeHtml(oppName)} <strong class="text-slate-800">${fmtScore(o.oppScore)}</strong>${fmtTime(o.oppElapsed)}</span>
          </div>
          ${actions}
        </div>`;
      }).join("");
      wrap.innerHTML = cards;
    }

    function renderFriendsGoals() {
      const wrap = document.getElementById("friends-goal-list");
      if (!wrap) return;
      const partnerEl = document.getElementById("friends-goal-partner");
      const typeEl = document.getElementById("friends-goal-type");
      const valEl = document.getElementById("friends-goal-value");
      const friends = cloudState.friends || [];
      if (partnerEl) {
        const sig = friends.map(f => f.userId).join(",");
        if (partnerEl.dataset.sig !== sig) {
          partnerEl.dataset.sig = sig;
          partnerEl.innerHTML = friends.length
            ? friends.map(f => `<option value="${escapeHtml(f.userId)}">${escapeHtml(friendTitle(f.profile))}</option>`).join("")
            : `<option value="">フレンドがいません</option>`;
          partnerEl.disabled = friends.length === 0;
        }
      }
      if (typeEl && !typeEl.dataset.ready) {
        typeEl.dataset.ready = "1";
        typeEl.innerHTML = LeapFriendGoals.TARGET_TYPES.map(t => `<option value="${t}">${escapeHtml(LeapFriendGoals.TARGET_LABELS[t])}</option>`).join("");
        updateGoalPresetOptions();
      }
      if (valEl && !valEl.options.length) updateGoalPresetOptions();
      const uid = cloudState.user ? cloudState.user.id : "";
      const goals = Array.isArray(cloudState.goals) ? cloudState.goals : [];
      const active = [];
      const history = [];
      goals.forEach((raw) => {
        const g = LeapFriendGoals.normalize(raw);
        const st = LeapFriendGoals.statusOf(g);
        if (st === "active") active.push(g);
        else if (st === "completed" || st === "expired") history.push(g);
      });
      const partnerName = (id) => {
        const f = friends.find(x => x.userId === id);
        return f ? friendTitle(f.profile) : (id === uid ? "あなた" : "フレンド");
      };
      const goalHtml = (g, isHistory) => {
        const sum = LeapFriendGoals.summarize(g);
        const isCreator = g.creator_id === uid;
        const otherId = isCreator ? g.partner_id : g.creator_id;
        const title = g.target_type === "streak" ? `${sum.label} ${sum.target}${sum.unit}` : `2人で ${sum.label} ${sum.target}${sum.unit}`;
        const barCls = sum.completed ? "bg-amber-400" : "bg-emerald-500";
        return `<div class="rounded-xl border ${sum.completed ? "border-amber-300 bg-amber-50/60" : "border-slate-200 bg-slate-50/60"} p-2.5 space-y-1.5">
          <div class="flex items-center justify-between gap-2">
            <p class="text-[11px] font-extrabold text-slate-800">🎯 ${escapeHtml(title)}</p>
            <span class="text-[10px] font-bold ${sum.completed ? "text-amber-700" : sum.status === "expired" ? "text-slate-400" : "text-emerald-700"} shrink-0">${sum.completed ? "達成！" : sum.status === "expired" ? "期限切れ" : `あと ${sum.remaining}${sum.unit}`}</span>
          </div>
          <div class="h-2 bg-slate-200 rounded-full overflow-hidden"><div class="h-full ${barCls} rounded-full" style="width:${sum.pct}%"></div></div>
          <div class="flex items-center justify-between text-[10px] text-slate-500">
            <span>${escapeHtml(partnerName(uid))} ${isCreator ? g.progress_creator : g.progress_partner} / ${escapeHtml(partnerName(otherId))} ${isCreator ? g.progress_partner : g.progress_creator}</span>
            <span class="tabular-nums font-bold">${sum.total}/${sum.target}${sum.unit}（${sum.pct}%）</span>
          </div>
          ${!isHistory && isCreator ? `<button type="button" onclick="cancelFriendGoal('${escapeHtml(g.id)}')" class="text-[10px] font-bold text-slate-400 hover:text-rose-600 transition cursor-pointer">やめる</button>` : ""}
        </div>`;
      };
      const activeHtml = active.length
        ? active.map(g => goalHtml(g, false)).join("")
        : `<p class="text-[11px] text-slate-400">いま参加中の共同目標はありません。上のフォームからフレンドと目標を立てましょう。</p>`;
      const historyHtml = history.length
        ? `<details class="pt-1"><summary class="text-[10px] font-bold text-slate-400 cursor-pointer">終わった目標（${history.length}件）</summary><div class="space-y-1.5 mt-1.5">${history.slice(0, 10).map(g => goalHtml(g, true)).join("")}</div></details>`
        : "";
      wrap.innerHTML = activeHtml + historyHtml;
    }
    function formatRelativeSync(iso) {
      if (!iso) return "";
      const diff = (Date.now() - new Date(iso).getTime()) / 1000;
      if (!isFinite(diff) || diff < 0) return "";
      if (diff < 300) return "🟢 5分以内に同期";
      if (diff < 3600) return "🟡 " + Math.floor(diff / 60) + "分前に同期";
      if (diff < 86400) return "⚪ " + Math.floor(diff / 3600) + "時間前に同期";
      return "⚪ " + Math.floor(diff / 86400) + "日前に同期";
    }

    function computeFriendAverage() {
      const friends = cloudState.friends || [];
      if (!friends.length) return null;
      const acc = { level: 0, masterRate: 0, accuracy: 0, streak: 0 };
      friends.forEach((f) => {
        const q = friendQuickStats(f);
        acc.level += cloudNum(q.level);
        acc.masterRate += cloudNum(q.masterRate);
        acc.accuracy += cloudNum(q.accuracy);
        acc.streak += cloudNum(q.streak);
      });
      const n = friends.length;
      return {
        count: n,
        level: (acc.level / n).toFixed(1),
        masterRate: Math.round(acc.masterRate / n),
        accuracy: Math.round(acc.accuracy / n),
        streak: (acc.streak / n).toFixed(1),
      };
    }

    // ===== シーズン制・階級（R4）=====
    function renderSeasonCard() {
      const box = document.getElementById("ranking-season-card");
      if (!box) return;
      if (!cloudState.user) { box.innerHTML = ""; return; }
      if (cloudState.seasonLoading && !cloudState.seasonStatus) {
        box.innerHTML = `<p class="text-center text-[11px] text-slate-400 py-2">シーズン情報を読み込み中…</p>`;
        return;
      }
      if (cloudState.seasonError) {
        box.innerHTML = `<div class="bg-amber-50 border border-amber-200 rounded-2xl px-3 py-2.5"><p class="text-[11px] font-bold text-amber-800 leading-relaxed">${escapeHtml(cloudState.seasonError)}</p></div>`;
        return;
      }
      const st = cloudState.seasonStatus;
      if (!st || st.ready === false || !st.current) { box.innerHTML = ""; return; }
      const cur = st.current;
      const tier = (typeof LeapLeaderboard !== "undefined" && LeapLeaderboard.tierByKey)
        ? LeapLeaderboard.tierByKey(cur.tier) : { name: cur.tier || "ブロンズ", icon: "🥉", badgeClass: "bg-slate-100 text-slate-600 border-slate-200" };
      const endMs = Date.parse(cur.end_at);
      const daysLeft = isFinite(endMs) ? Math.max(0, Math.ceil((endMs - Date.now()) / 86400000)) : null;
      const weekRankText = cur.weekly_rank ? `${cur.weekly_rank}位 / ${cloudNum(cur.weekly_participants)}人` : "集計なし";
      const pctText = (cur.percentile !== null && cur.percentile !== undefined) ? `上位 ${cur.percentile}%` : "";
      const seasonRankText = cur.season_rank ? `${cur.season_rank}位 / ${cloudNum(cur.season_participants)}人` : "集計なし";
      const ended = st.ended;
      let endedHtml = "";
      if (ended) {
        const endTier = (typeof LeapLeaderboard !== "undefined" && LeapLeaderboard.tierByKey)
          ? LeapLeaderboard.tierByKey(ended.tier) : { name: ended.tier || "ブロンズ", icon: "🥉" };
        if (ended.claimed) {
          endedHtml = `<p class="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">🏅 ${escapeHtml(ended.name)} のシーズン称号を受け取り済みです（${endTier.icon} ${escapeHtml(endTier.name)}）</p>`;
        } else if (ended.eligible) {
          endedHtml = `<div class="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2.5 space-y-2">
            <p class="text-[11px] font-bold text-amber-900">🎁 ${escapeHtml(ended.name)} のシーズン称号が受け取れます（${endTier.icon} ${escapeHtml(endTier.name)}・${cloudNum(ended.season_rank)}位 / ${cloudNum(ended.season_participants)}人）</p>
            <button type="button" onclick="claimRankSeasonAward()" class="w-full py-2 bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-extrabold rounded-xl transition cursor-pointer">🏅 シーズン限定称号を受け取る</button>
          </div>`;
        }
      }
      box.innerHTML = `<div class="bg-white border border-slate-200 rounded-2xl p-3 shadow-sm space-y-2.5">
        <div class="flex items-center justify-between gap-2">
          <p class="text-xs font-bold text-slate-700">🏆 ${escapeHtml(cur.name)} シーズン</p>
          <span class="text-[10px] font-bold text-slate-400 shrink-0">${daysLeft !== null ? `残り ${daysLeft} 日` : ""}</span>
        </div>
        <div class="flex items-center gap-2.5">
          <span class="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border text-sm font-extrabold shrink-0 ${tier.badgeClass || "bg-slate-100 text-slate-600 border-slate-200"}">${tier.icon} ${escapeHtml(tier.name)}</span>
          <div class="min-w-0 flex-1 text-[10px] text-slate-500 leading-relaxed">
            <p>今週: <span class="font-bold text-slate-700">${escapeHtml(weekRankText)}</span>${pctText ? `（${escapeHtml(pctText)}）` : ""}</p>
            <p>シーズンEXP: <span class="font-bold text-slate-700 tabular-nums">${cloudNum(cur.season_exp)} EXP</span> ・ ${escapeHtml(seasonRankText)}</p>
          </div>
        </div>
        <p class="text-[10px] text-slate-400 leading-relaxed">階級は今週のEXP順位（全国）で決まります: 👑マスター上位1% ・ 💎プラチナ上位5% ・ 🥇ゴールド上位15% ・ 🥈シルバー上位35% ・ 🥉ブロンズ。シーズン終了時、ゴールド以上の最終シーズン上位者に限定称号を配布します。</p>
        ${endedHtml}
      </div>`;
    }

    async function loadSeasonStatus(force) {
      if (!supabaseClient || !cloudState.user) {
        cloudState.seasonStatus = null;
        cloudState.seasonError = "";
        renderSeasonCard();
        return;
      }
      if (!force && cloudState.seasonStatus && (Date.now() - cloudState.seasonFetchedAt) < 60000) {
        renderSeasonCard();
        return;
      }
      cloudState.seasonLoading = true;
      cloudState.seasonError = "";
      renderSeasonCard();
      try {
        const { data, error } = await supabaseClient.rpc("get_rank_season_status");
        if (error) throw error;
        cloudState.seasonStatus = (data && typeof data === "object") ? data : null;
        cloudState.seasonFetchedAt = Date.now();
      } catch (err) {
        const msg = String((err && (err.message || err.details)) || "");
        console.warn("[cloud] season", err);
        cloudState.seasonStatus = null;
        cloudState.seasonError = /PGRST202|Could not find the function|does not exist/i.test(msg)
          ? "シーズン制のSQLが未適用です。管理者は supabase/migration_rank_seasons.sql を実行してください。"
          : "シーズン情報を取得できませんでした。";
      } finally {
        cloudState.seasonLoading = false;
        renderSeasonCard();
      }
    }

    async function claimRankSeasonAward() {
      if (!supabaseClient || !cloudState.user) return;
      try {
        const { data, error } = await supabaseClient.rpc("claim_rank_season_award");
        if (error) throw error;
        const res = (data && typeof data === "object") ? data : {};
        if (!res.awarded || !res.prefix_id) {
          showToast("受け取れるシーズン称号がありません");
          loadSeasonStatus(true);
          return;
        }
        const item = (typeof PREFIX_TITLES !== "undefined" ? PREFIX_TITLES : []).find(t => t.id === res.prefix_id);
        const name = item ? item.name : "シーズン限定";
        if (Array.isArray(userData.purchasedPrefixes) && !userData.purchasedPrefixes.includes(res.prefix_id)) {
          userData.purchasedPrefixes.push(res.prefix_id);
          if (typeof saveUserData === "function") saveUserData();
          if (typeof cloudPushSoon === "function") cloudPushSoon("shop");
        }
        showToast(`🏅 シーズン限定称号「${name}」を獲得しました！`);
        cloudState.seasonFetchedAt = 0;
        await loadSeasonStatus(true);
      } catch (err) {
        console.warn("[cloud] season claim", err);
        showToast("シーズン称号を受け取れませんでした");
      }
    }

    // ===== フレンド内の期間ランキング（今週 / 今月）=====
    // 集計は js/weekly-ranking.js。今月表示では1位を「今月のMVP」として称賛できる。
    function switchRankingMetric(metric) {
      cloudState.rankingMetric = metric === "correct" ? "correct" : "exp";
      if (cloudState.rankingScope === "global") loadGlobalRanking(true);
      else renderFriendsRanking();
    }

    function switchRankingPeriod(period) {
      const next = period === "month" ? "month" : (period === "all" ? "all" : "week");
      // 通算は全国ランキングだけ（フレンドは週/月の期間集計のみ）
      if (next === "all" && cloudState.rankingScope !== "global") return;
      cloudState.rankingPeriod = next;
      if (cloudState.rankingScope === "global") loadGlobalRanking(true);
      else renderFriendsRanking();
    }

    function switchRankingScope(scope) {
      const next = scope === "global" ? "global" : "friends";
      if (next === cloudState.rankingScope) return;
      cloudState.rankingScope = next;
      // フレンドに戻るときは「通算」を選べないので今週に寄せる
      if (next === "friends" && cloudState.rankingPeriod === "all") cloudState.rankingPeriod = "week";
      if (next === "global") loadGlobalRanking(false);
      else renderFriendsRanking();
    }

    function switchRankingPart(key) {
      cloudState.rankingPart = String(key || "");
      if (cloudState.rankingScope === "global") loadGlobalRanking(true);
      else renderFriendsRanking();
    }

    function partScopeList() {
      if (typeof LeapLeaderboard === "undefined") return [{ key: "", label: "全体" }];
      return LeapLeaderboard.partScopes(
        (typeof PARTS !== "undefined") ? PARTS : null,
        (typeof KOBUN_PARTS !== "undefined") ? KOBUN_PARTS : null
      );
    }

    // スコープ（フレンド/全国）と Part 絞り込みの見た目を揃える
    function renderRankingControls() {
      const activeCls = "flex-1 py-2 text-[11px] font-bold rounded-lg bg-white shadow-sm text-slate-900 transition cursor-pointer";
      const idleCls = "flex-1 py-2 text-[11px] font-bold rounded-lg text-slate-500 hover:text-slate-800 transition cursor-pointer";
      const isGlobal = cloudState.rankingScope === "global";
      ["friends", "global"].forEach((key) => {
        const el = document.getElementById("ranking-scope-" + key);
        if (el) el.className = (key === cloudState.rankingScope) ? activeCls : idleCls;
      });
      // 期間・指標のハイライトもここで揃える（全国表示でも押したボタンが切り替わるように）
      const period = cloudState.rankingPeriod === "month" ? "month" : (cloudState.rankingPeriod === "all" ? "all" : "week");
      ["week", "month", "all"].forEach((key) => {
        const el = document.getElementById("ranking-period-" + key);
        if (el) {
          el.className = (key === period) ? activeCls : idleCls;
          // 「通算」は全国ランキングだけ
          if (key === "all") el.classList.toggle("hidden", !isGlobal);
        }
      });
      const metric = cloudState.rankingMetric === "correct" ? "correct" : "exp";
      ["exp", "correct"].forEach((key) => {
        const el = document.getElementById("ranking-metric-" + key);
        if (el) el.className = (key === metric) ? activeCls : idleCls;
      });
      const sel = document.getElementById("ranking-part-select");
      if (sel) {
        const html = partScopeList().map((o) => `<option value="${o.key}">${escapeHtml(o.label)}</option>`).join("");
        if (sel.innerHTML !== html) sel.innerHTML = html;
        sel.value = cloudState.rankingPart || "";
        sel.classList.toggle("hidden", !isGlobal);
      }
      const partOn = isGlobal && !!cloudState.rankingPart;
      const periodWrap = document.getElementById("ranking-period-row");
      if (periodWrap) periodWrap.classList.toggle("opacity-40", partOn);
      const metricWrap = document.getElementById("ranking-metric-row");
      if (metricWrap) metricWrap.classList.toggle("opacity-40", partOn);
    }

    // 全国ランキングの現在の条件（一覧が空でも切り替えが伝わるように表示する）
    function globalConditionLabel() {
      const part = partScopeList().filter((o) => o.key === (cloudState.rankingPart || ""))[0];
      const periodName = cloudState.rankingPeriod === "month" ? "今月"
        : cloudState.rankingPeriod === "all" ? "通算" : "今週";
      const metricName = cloudState.rankingMetric === "correct" ? "正解数" : "EXP";
      return cloudState.rankingPart
        ? `全国 ・ ${part ? part.label : "Part"} ・ 正解数（通算）`
        : `全国 ・ ${periodName} ・ ${metricName}`;
    }

    // 全国ランキング: サーバーの get_leaderboard() が返した公開集計をそのまま並べる
    function renderGlobalRanking() {
      const wrap = document.getElementById("ranking-list");
      if (!wrap) return;
      renderRankingControls();
      renderSeasonCard();
      const mvp = document.getElementById("ranking-mvp");
      if (mvp) {
        mvp.classList.add("hidden");
        mvp.classList.remove("flex");
        mvp.innerHTML = "";
      }
      const signedIn = !!cloudState.user;
      const unit = (cloudState.rankingPart || cloudState.rankingMetric === "correct") ? "問" : " EXP";
      const rows = cloudState.globalRows || [];
      if (!signedIn) {
        wrap.innerHTML = `<div class="bg-white border border-slate-200 rounded-2xl px-4 py-6 text-center"><p class="text-xl">🌏</p><p class="text-xs font-bold text-slate-600 mt-1">ログインすると全国の順位が見られます</p><p class="text-[10px] font-bold text-slate-400 mt-1">${escapeHtml(globalConditionLabel())}</p><p class="text-[11px] text-slate-400 mt-1 leading-relaxed">ログイン中のユーザーの公開スコア（EXP・正解数）で集計します。</p></div>`;
      } else if (cloudState.globalLoading) {
        wrap.innerHTML = `<p class="text-center text-[11px] text-slate-400 py-6">読み込み中…</p>`;
      } else if (cloudState.globalError) {
        wrap.innerHTML = `<div class="bg-white border border-amber-200 rounded-2xl px-4 py-4 text-center"><p class="text-[11px] font-bold text-amber-800 leading-relaxed">${escapeHtml(cloudState.globalError)}</p></div>`;
      } else if (!rows.length) {
        wrap.innerHTML = `<div class="bg-white border border-slate-200 rounded-2xl px-4 py-6 text-center"><p class="text-xs font-bold text-slate-600">まだランキングがありません</p><p class="text-[10px] font-bold text-slate-400 mt-1">${escapeHtml(globalConditionLabel())}</p><p class="text-[11px] text-slate-400 mt-1 leading-relaxed">クイズを遊んで同期すると、ここに順位が出ます。</p></div>`;
      } else {
        wrap.innerHTML = rows.map((r) => {
          const name = (typeof LeapLeaderboard !== "undefined" && LeapLeaderboard.displayNameOf)
            ? LeapLeaderboard.displayNameOf(r)
            : `${r.prefix || ""}${r.display_name || "LEAPユーザー"}${r.suffix || ""}`;
          const avatar = friendAvatarHtml({ equipped_frame: r.equipped_frame, equipped_avatar: r.equipped_avatar }, "w-9 h-9");
          const medal = (typeof LeapWeeklyRanking !== "undefined") ? LeapWeeklyRanking.medal(r.rank) : String(r.rank);
          return `<div class="bg-white border ${r.is_me ? "border-sky-300 ring-1 ring-sky-200" : "border-slate-200"} rounded-2xl px-3 py-2.5 flex items-center gap-2.5 shadow-sm">
            <span class="w-6 text-center text-sm font-extrabold ${r.rank <= 3 ? "" : "text-slate-400"}">${medal}</span>
            ${avatar}
            <div class="min-w-0 flex-1">
              <p class="text-xs font-bold text-slate-800 truncate">${escapeHtml(name)}${r.is_me ? " <span class=\"text-[9px] text-sky-600 font-extrabold\">あなた</span>" : ""}</p>
              <p class="text-[10px] text-slate-400 tabular-nums">Lv.${Number(r.level) || 1}</p>
            </div>
            <p class="text-sm font-extrabold text-slate-900 tabular-nums shrink-0">${Math.round(Number(r.value) || 0)}${unit}</p>
          </div>`;
        }).join("");
      }
      const label = document.getElementById("ranking-week-label");
      if (label) label.textContent = globalConditionLabel();
      const hint = document.getElementById("ranking-hint");
      if (hint) {
        const text = signedIn
          ? "全国ランキングは、ログイン中のユーザーが同期した公開スコアで集計します（「通算」は累計、Part別は通算の正解数）。"
          : "";
        hint.textContent = text;
        hint.classList.toggle("hidden", !text);
      }
    }

    async function loadGlobalRanking(force) {
      if (!supabaseClient || !cloudState.user) {
        cloudState.globalRows = [];
        cloudState.globalKey = "";
        renderGlobalRanking();
        return;
      }
      const key = [cloudState.rankingMetric, cloudState.rankingPeriod, cloudState.rankingPart || ""].join("|");
      if (!force && cloudState.globalKey === key && cloudState.globalRows.length) {
        renderGlobalRanking();
        return;
      }
      cloudState.globalLoading = true;
      cloudState.globalError = "";
      renderGlobalRanking();
      const metric = cloudState.rankingPart ? "part" : cloudState.rankingMetric;
      try {
        const { data, error } = await supabaseClient.rpc("get_leaderboard", {
          p_metric: metric,
          p_period: cloudState.rankingPeriod === "month" ? "month" : (cloudState.rankingPeriod === "all" ? "all" : "week"),
          p_part: cloudState.rankingPart || null,
          p_limit: 50
        });
        if (error) throw error;
        cloudState.globalRows = Array.isArray(data) ? data : [];
        cloudState.globalKey = key;
      } catch (err) {
        const msg = String((err && (err.message || err.details)) || "");
        console.warn("[cloud] leaderboard", err);
        cloudState.globalRows = [];
        cloudState.globalError = /PGRST202|Could not find the function|does not exist/i.test(msg)
          ? "全国ランキングのSQLが未適用です。管理者は supabase/migration_leaderboard.sql を実行してください。"
          : "全国ランキングを取得できませんでした。時間をおいて「↻ 更新」をお試しください。";
      } finally {
        cloudState.globalLoading = false;
        renderGlobalRanking();
      }
    }

    function rankingPeriodArg() {
      const today = (typeof getTodayString === "function") ? getTodayString() : "";
      return { period: cloudState.rankingPeriod === "month" ? "month" : "week", today: today };
    }

    // 月間MVPの称賛を送れるか（テーブル未作成ならボタンを出さない）
    function canPraiseFriend(userId) {
      if (!cloudState.user || !cloudState.praiseReady) return false;
      if (!userId || userId === "self") return false;
      if (!cloudState.friends.some((f) => f.userId === userId)) return false;
      return cloudState.myPraises.indexOf(userId) < 0;
    }

    function praiseButtonHtml(userId) {
      if (!canPraiseFriend(userId)) return "";
      return `<button type="button" onclick="praiseFriend('${userId}')" class="px-2 py-1 bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-800 text-[10px] font-extrabold rounded-lg shrink-0 cursor-pointer">👏 称賛</button>`;
    }

    function renderFriendsRanking() {
      renderRankingControls();
      if (cloudState.rankingScope === "global") {
        renderGlobalRanking();
        return;
      }
      renderFriendRanking();
    }

    function renderFriendRanking() {
      const wrap = document.getElementById("ranking-list");
      if (!wrap || typeof LeapWeeklyRanking === "undefined") return;
      renderSeasonCard();
      const activeCls = "flex-1 py-2 text-[11px] font-bold rounded-lg bg-white shadow-sm text-slate-900 transition cursor-pointer";
      const idleCls = "flex-1 py-2 text-[11px] font-bold rounded-lg text-slate-500 hover:text-slate-800 transition cursor-pointer";
      const metric = cloudState.rankingMetric === "correct" ? "correct" : "exp";
      const period = cloudState.rankingPeriod === "month" ? "month" : "week";
      LeapWeeklyRanking.METRICS.forEach((m) => {
        const el = document.getElementById("ranking-metric-" + m.key);
        if (el) el.className = (m.key === metric) ? activeCls : idleCls;
      });
      LeapWeeklyRanking.PERIODS.forEach((p) => {
        const el = document.getElementById("ranking-period-" + p.key);
        if (el) el.className = (p.key === period) ? activeCls : idleCls;
      });
      const signedIn = !!cloudState.user;
      const today = (typeof getTodayString === "function") ? getTodayString() : "";
      const periodArg = rankingPeriodArg();
      const ud = (typeof userData !== "undefined" && userData) ? userData : {};
      const selfTitle = (typeof getFullTitle === "function") ? getFullTitle() : "あなた";
      const entries = [{ id: "self", name: selfTitle, data: ud, isSelf: true }];
      if (signedIn) {
        (cloudState.friends || []).forEach((f) => {
          entries.push({
            id: f.userId,
            name: friendTitle(f.profile),
            data: (f.progress && f.progress.user_data) || {},
            isSelf: false
          });
        });
      }
      const rows = LeapWeeklyRanking.buildRanking(entries, metric, periodArg);
      const unit = metric === "correct" ? "問" : " EXP";
      const valueOf = (r) => (metric === "correct" ? r.correct : r.exp);
      const selfAvatar = friendAvatarHtml({ equipped_frame: ud.equippedFrame, equipped_avatar: ud.equippedAvatar }, "w-9 h-9");
      wrap.innerHTML = rows.map((r) => {
        const friend = cloudState.friends.find((f) => f.userId === r.id);
        const avatar = r.isSelf ? selfAvatar : friendAvatarHtml(friend && friend.profile, "w-9 h-9");
        return `<div class="bg-white border ${r.isSelf ? "border-sky-300 ring-1 ring-sky-200" : "border-slate-200"} rounded-2xl px-3 py-2.5 flex items-center gap-2.5 shadow-sm">
          <span class="w-6 text-center text-sm font-extrabold ${r.rank <= 3 ? "" : "text-slate-400"}">${LeapWeeklyRanking.medal(r.rank)}</span>
          ${avatar}
          <div class="min-w-0 flex-1">
            <p class="text-xs font-bold text-slate-800 truncate">${escapeHtml(r.name)}${r.isSelf ? " <span class=\"text-[9px] text-sky-600 font-extrabold\">あなた</span>" : ""}</p>
            <p class="text-[10px] text-slate-400 tabular-nums">${r.exp} EXP ・ ${r.correct}問</p>
          </div>
          <p class="text-sm font-extrabold text-slate-900 tabular-nums shrink-0">${valueOf(r)}${unit}</p>
          ${r.isSelf ? "" : praiseButtonHtml(r.id)}
        </div>`;
      }).join("");

      // 今月のMVP（1位が0のときは出さない）
      const mvp = document.getElementById("ranking-mvp");
      if (mvp) {
        const top = period === "month" ? LeapWeeklyRanking.topEntry(rows) : null;
        if (top) {
          const friend = cloudState.friends.find((f) => f.userId === top.id);
          mvp.innerHTML = `<span class="text-2xl shrink-0">👑</span>
            ${top.isSelf ? selfAvatar : friendAvatarHtml(friend && friend.profile, "w-9 h-9")}
            <div class="min-w-0 flex-1">
              <p class="text-[10px] font-extrabold text-amber-700">今月のMVP</p>
              <p class="text-xs font-extrabold text-slate-800 truncate">${escapeHtml(top.name)}</p>
            </div>
            <p class="text-sm font-extrabold text-amber-700 tabular-nums shrink-0">${valueOf(top)}${unit}</p>
            ${praiseButtonHtml(top.id)}`;
          mvp.classList.remove("hidden");
          mvp.classList.add("flex");
        } else {
          mvp.classList.add("hidden");
          mvp.classList.remove("flex");
          mvp.innerHTML = "";
        }
      }

      const label = document.getElementById("ranking-week-label");
      if (label) {
        const range = LeapWeeklyRanking.resolveRange(periodArg);
        const name = period === "month" ? "今月" : "今週";
        label.textContent = (range.from && range.to) ? `${name}（${range.from} 〜 ${range.to}）` : name;
      }
      const hint = document.getElementById("ranking-hint");
      if (hint) {
        let text = "";
        if (!signedIn) text = "ログインすると、フレンドの成績と順位が見られます。（いまは自分の成績のみ）";
        else if (!cloudState.friends.length) text = "フレンドを追加すると、ここに順位が出ます。";
        hint.textContent = text;
        hint.classList.toggle("hidden", !text);
      }
    }

    // 称賛の送信済み状況を読み込む。テーブル未作成（SQL未適用）なら静かに無効化する
    async function loadPraises() {
      cloudState.praiseReady = false;
      cloudState.myPraises = [];
      if (!supabaseClient || !cloudState.user) return;
      const month = (typeof LeapWeeklyRanking !== "undefined" && typeof getTodayString === "function")
        ? LeapWeeklyRanking.monthKey(getTodayString())
        : "";
      if (!month) return;
      const { data, error } = await supabaseClient
        .from("friend_praises")
        .select("to_id")
        .eq("from_id", cloudState.user.id)
        .eq("month", month);
      if (error) return; // 未適用・権限未設定のときはボタンを出さない
      cloudState.praiseReady = true;
      cloudState.myPraises = (data || []).map((r) => r.to_id);
    }

    async function praiseFriend(userId) {
      if (!supabaseClient || !cloudState.user) { showToast("ログインすると称賛を送れます"); return; }
      if (!canPraiseFriend(userId)) return;
      const month = LeapWeeklyRanking.monthKey((typeof getTodayString === "function") ? getTodayString() : "");
      const { error } = await supabaseClient.from("friend_praises")
        .insert({ from_id: cloudState.user.id, to_id: userId, month: month });
      if (error && error.code !== "23505") {
        showToast("称賛を送れませんでした");
        return;
      }
      cloudState.myPraises.push(userId);
      renderFriendsRanking();
      showToast("👏 称賛を送りました");
    }

    function renderFriendList() {
      const wrap = document.getElementById("social-friend-list");
      if (!wrap) return;
      if (!cloudState.friends.length) {
        wrap.innerHTML = `<div class="bg-white border border-dashed border-slate-300 rounded-2xl p-6 text-center"><p class="text-2xl">👥</p><p class="text-xs font-bold text-slate-600 mt-2">まだフレンドがいません</p><p class="text-[11px] text-slate-400 mt-1">上のコード入力から申請してみましょう。</p></div>`;
        return;
      }
      const avg = computeFriendAverage();
      const selfLevel = (typeof getLevelState === "function") ? getLevelState(cloudNum(userData.exp)).level : 1;
      const selfSummary = computeProgressSummary(userData || {});
      const summaryCard = avg ? `<div class="bg-white border border-slate-200 rounded-2xl p-3 shadow-sm space-y-2">
        <p class="text-xs font-extrabold text-slate-700">📊 あなた vs フレンド平均（${avg.count}人）</p>
        <div class="grid grid-cols-4 gap-2 text-center">
          ${[
            ["Lv", selfLevel, avg.level],
            ["マスター", selfSummary.masterRate + "%", avg.masterRate + "%"],
            ["正答率", selfSummary.accuracy + "%", avg.accuracy + "%"],
            ["連続", cloudNum(userData.streak) + "日", avg.streak + "日"],
          ].map((row) => `<div class="bg-slate-50 rounded-xl px-1 py-2">
            <p class="text-[9px] font-bold text-slate-400">${row[0]}</p>
            <p class="text-sm font-extrabold text-sky-700 tabular-nums">${row[1]}</p>
            <p class="text-[9px] text-slate-400 tabular-nums">平均 ${row[2]}</p>
          </div>`).join("")}
        </div>
      </div>` : "";
      const cards = cloudState.friends.map((f) => {
        const qs = friendQuickStats(f);
        const sync = formatRelativeSync(qs.updatedAt);
        return `<button type="button" onclick="openFriendDetail('${f.userId}')" class="w-full text-left bg-white border border-slate-200 rounded-2xl p-3 shadow-sm hover:bg-slate-50 transition cursor-pointer">
          <div class="flex items-center gap-3">
            ${friendAvatarHtml(f.profile)}
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-2 min-w-0">
                <span class="text-sm font-extrabold text-slate-900 truncate">${escapeHtml(friendTitle(f.profile))}</span>
                <span class="text-[10px] font-bold bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded-full shrink-0">Lv.${cloudNum(qs.level) || 1}</span>
              </div>
              <p class="text-[10px] text-slate-400 truncate mt-0.5">🔥 ${cloudNum(qs.streak)}日連続 ・ 📚 マスター ${cloudNum(qs.masterRate)}%</p>
              <p class="text-[10px] text-slate-400 truncate">🎯 正答率 ${cloudNum(qs.accuracy)}% ・ 🏆 実績 ${cloudNum(qs.achievements)}/${cloudNum(qs.achievementsTotal) || ACHIEVEMENTS.length}</p>
              ${sync ? `<p class="text-[9px] text-slate-400 truncate mt-0.5">${sync}</p>` : ""}
            </div>
            <span class="text-slate-300 text-sm shrink-0">›</span>
          </div>
        </button>`;
      }).join("");
      wrap.innerHTML = summaryCard + cards;
    }

    function renderRequestLists() {
      const incomingWrap = document.getElementById("social-incoming-list");
      if (incomingWrap) {
        incomingWrap.innerHTML = cloudState.incoming.length ? cloudState.incoming.map((r) => `
          <div class="bg-white border border-slate-200 rounded-2xl p-3 shadow-sm flex items-center gap-3">
            ${friendAvatarHtml(r.profile, "w-10 h-10")}
            <div class="min-w-0 flex-1">
              <p class="text-xs font-extrabold text-slate-900 truncate">${escapeHtml(friendTitle(r.profile))}</p>
              <p class="text-[10px] text-slate-400">フレンド申請が届いています</p>
            </div>
            <div class="flex gap-1.5 shrink-0">
              <button type="button" onclick="respondFriendRequest('${r.id}', true)" class="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold rounded-lg transition cursor-pointer">承認</button>
              <button type="button" onclick="respondFriendRequest('${r.id}', false)" class="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-600 text-[10px] font-bold rounded-lg transition cursor-pointer">拒否</button>
            </div>
          </div>`).join("") : `<p class="text-[11px] text-slate-400 bg-white border border-dashed border-slate-300 rounded-xl p-4 text-center">受信した申請はありません。</p>`;
      }
      const outgoingWrap = document.getElementById("social-outgoing-list");
      if (outgoingWrap) {
        outgoingWrap.innerHTML = cloudState.outgoing.length ? cloudState.outgoing.map((r) => `
          <div class="bg-white border border-slate-200 rounded-2xl p-3 shadow-sm flex items-center gap-3">
            ${friendAvatarHtml(r.profile, "w-10 h-10")}
            <div class="min-w-0 flex-1">
              <p class="text-xs font-extrabold text-slate-900 truncate">${escapeHtml(friendTitle(r.profile))}</p>
              <p class="text-[10px] text-slate-400">承認待ち</p>
            </div>
            <button type="button" onclick="cancelFriendRequest('${r.id}')" class="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-600 text-[10px] font-bold rounded-lg transition cursor-pointer shrink-0">取消</button>
          </div>`).join("") : `<p class="text-[11px] text-slate-400 bg-white border border-dashed border-slate-300 rounded-xl p-4 text-center">送信した申請はありません。</p>`;
      }
    }

    // ---- フレンド操作 ----
    async function sendFriendRequest() {
      if (!supabaseClient || !cloudState.user) {
        showAlert({ title: "ログインが必要です", message: "フレンド機能を使うにはログインしてください。", icon: "☁️" });
        return;
      }
      const input = document.getElementById("friend-code-input");
      const raw = String(input ? input.value : "").trim().toUpperCase();
      const code = raw.indexOf("LEAP-") === 0 ? raw : "LEAP-" + raw;
      if (!FRIEND_CODE_RE.test(code)) {
        showAlert({ title: "コードの形式が違います", message: "「LEAP-XXXX」の形式で入力してください。", icon: "🔎" });
        return;
      }
      const uid = cloudState.user.id;
      if (cloudState.profile && cloudState.profile.friend_code === code) {
        showAlert({ title: "自分のコードです", message: "自分のフレンドコードには申請できません。", icon: "🙂" });
        return;
      }
      try {
        const foundRes = await supabaseClient.from("profiles").select("id, display_name, prefix, suffix, friend_code").eq("friend_code", code).maybeSingle();
        if (foundRes.error) throw foundRes.error;
        const found = foundRes.data;
        if (!found) {
          showAlert({ title: "見つかりません", message: `フレンドコード ${code} のユーザーが見つかりませんでした。コードを確認してください。`, icon: "🔎" });
          return;
        }
        const existingRes = await supabaseClient.from("friendships").select("*").or(`and(requester_id.eq.${uid},addressee_id.eq.${found.id}),and(requester_id.eq.${found.id},addressee_id.eq.${uid})`).maybeSingle();
        if (existingRes.error) throw existingRes.error;
        const existing = existingRes.data;
        if (existing) {
          if (existing.status === "accepted") {
            showAlert({ title: "すでにフレンドです", message: `${friendTitle(found)} さんとはフレンド関係にあります。`, icon: "🤝" });
            return;
          }
          if (existing.requester_id === found.id) {
            const ok = await showConfirm({ title: "申請が届いています", message: `${friendTitle(found)} さんから申請が届いています。承認しますか？`, okText: "承認する", icon: "📨", danger: false });
            if (ok) await respondFriendRequest(existing.id, true);
            return;
          }
          showAlert({ title: "申請済みです", message: "相手の承認待ちです。", icon: "⏳" });
          return;
        }
        const { error } = await supabaseClient.from("friendships").insert({ requester_id: uid, addressee_id: found.id, status: "pending" });
        if (error) throw error;
        if (input) input.value = "";
        showToast(`📨 ${friendTitle(found)} さんにフレンド申請を送りました`);
        await loadSocialData(true);
        renderSocial();
      } catch (e) {
        console.warn("[cloud] sendFriendRequest", e);
        showAlert({ title: "申請できませんでした", message: "通信状況を確認して、もう一度お試しください。", icon: "☁️" });
      }
    }

    async function respondFriendRequest(id, accept) {
      if (!supabaseClient || !cloudState.user) return;
      try {
        if (accept) {
          const { error } = await supabaseClient.from("friendships").update({ status: "accepted", updated_at: new Date().toISOString() }).eq("id", id).eq("addressee_id", cloudState.user.id);
          if (error) throw error;
          showToast("🤝 フレンドになりました");
        } else {
          const ok = await showConfirm({ title: "申請を拒否しますか？", message: "この申請は削除されます。", okText: "拒否する", icon: "🗑️" });
          if (!ok) return;
          const { error } = await supabaseClient.from("friendships").delete().eq("id", id);
          if (error) throw error;
          showToast("申請を削除しました");
        }
        await loadSocialData(true);
        renderCloudAccount();
        renderSocial();
      } catch (e) {
        console.warn("[cloud] respondFriendRequest", e);
        showAlert({ title: "操作できませんでした", message: "時間をおいて再度お試しください。", icon: "☁️" });
      }
    }

    async function cancelFriendRequest(id) {
      const ok = await showConfirm({ title: "申請を取り消しますか？", message: "送信したフレンド申請を削除します。", okText: "取り消す", icon: "↩️" });
      if (!ok) return;
      try {
        const { error } = await supabaseClient.from("friendships").delete().eq("id", id);
        if (error) throw error;
        showToast("申請を取り消しました");
        await loadSocialData(true);
        renderSocial();
      } catch (e) {
        showAlert({ title: "取り消せませんでした", message: "時間をおいて再度お試しください。", icon: "☁️" });
      }
    }

    async function removeActiveFriend() {
      const friend = cloudState.friends.find(f => f.userId === cloudState.activeFriendId);
      if (!friend) return;
      const ok = await showConfirm({ title: "フレンドを解除しますか？", message: "解除するとお互いの詳細ステータスは見られなくなります。", okText: "解除する", icon: "👋" });
      if (!ok) return;
      try {
        const { error } = await supabaseClient.from("friendships").delete().eq("id", friend.id);
        if (error) throw error;
        closeFriendDetail();
        showToast("フレンドを解除しました");
        await loadSocialData(true);
        renderSocial();
      } catch (e) {
        showAlert({ title: "解除できませんでした", message: "時間をおいて再度お試しください。", icon: "☁️" });
      }
    }

    async function saveDisplayName() {
      const input = document.getElementById("cloud-display-name-input");
      const name = String(input ? input.value : "").trim().slice(0, 20);
      try { localStorage.setItem(CLOUD_NAME_KEY, name); } catch (e) {}
      if (cloudState.profile) cloudState.profile.display_name = name || cloudDisplayName();
      renderCloudAccount();
      await cloudPush("profile");
      showToast("表示名を更新しました");
    }

    async function setShareDetailedLogs(value) {
      cloudState.shareDetailedLogs = !!value;
      persistShareFlag();
      renderPrivacyButtons();
      await cloudPush("privacy");
      showToast(cloudState.shareDetailedLogs ? "🔓 詳細ログをフレンドに公開します" : "🔒 集計とバッジのみ公開します");
    }

    // ---- フレンド詳細 ----
    function progressBarRow(label, t) {
      const done = (t.mastered || 0) + (t.settled || 0);
      const pct = t.total ? Math.round((done / t.total) * 100) : 0;
      return `<div class="space-y-1">
        <div class="flex items-center justify-between text-[11px] gap-2"><span class="font-bold text-slate-700 truncate">${escapeHtml(label)}</span><span class="text-slate-400 shrink-0 tabular-nums">定着以上 ${done}/${t.total} ・ ${pct}%</span></div>
        <div class="h-2 bg-slate-100 rounded-full overflow-hidden"><div class="h-full bg-emerald-500 rounded-full" style="width:${pct}%"></div></div>
        <div class="flex gap-3 text-[10px] text-slate-400"><span>未学習 ${t.unlearned}</span><span>学習中 ${t.learning}</span><span>苦手 ${t.weak}</span><span>定着 ${t.settled || 0}</span><span>マスター ${t.mastered}</span></div>
      </div>`;
    }

    function findWordById(id) {
      const n = Number(id);
      return LEAP_SOURCE.find(w => Number(w.id) === n) || KOBUN_SOURCE.find(w => Number(w.id) === n) || null;
    }

    function buildFriendWeakRanking(data) {
      const rows = [];
      const weakMap = (data && data.weakWords) || {};
      const stats = (data && data.wordStats) || {};
      Object.keys(stats).forEach((id) => {
        const s = stats[id] || {};
        const status = (typeof LeapWordStatus !== "undefined" && LeapWordStatus.statusOf)
          ? LeapWordStatus.statusOf(s, wordStatusOpts(id))
          : ((cloudNum(s.total) > 0 && Math.round((cloudNum(s.correct) / cloudNum(s.total)) * 100) < 50) ? "weak" : "other");
        if (status !== "weak") return;
        const w = findWordById(id);
        if (!w) return;
        const total = cloudNum(s.total);
        const pct = total ? Math.round((cloudNum(s.correct) / total) * 100) : 0;
        const item = weakMap[id] || {};
        rows.push({ id: Number(id), word: w.word, meaning: w.meaning, count: cloudNum(item.count), accuracy: pct });
      });
      rows.sort((a, b) => (b.count - a.count) || (a.accuracy - b.accuracy));
      return rows.slice(0, 10);
    }

    function last7Dates() {
      const out = [];
      const now = new Date();
      for (let i = 6; i >= 0; i--) {
        const x = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
        const m = String(x.getMonth() + 1).padStart(2, "0");
        const d = String(x.getDate()).padStart(2, "0");
        out.push(`${x.getFullYear()}-${m}-${d}`);
      }
      return out;
    }

    function renderFriendComparisonSection(friend, progress, data, p) {
      const qs = friendQuickStats(friend);
      const friendTitleStr = friendTitle(p);
      const friendLog = (progress && data && data.dailyLog) || {};
      const hasProgress = !!progress;

      // A3: 7日カレンダー
      let calendarHtml = "";
      if (hasProgress) {
        const dates = last7Dates();
        const selfLog = (userData && userData.dailyLog) || {};
        const max = Math.max(1, ...dates.map((dt) => Math.max(selfLog[dt] || 0, friendLog[dt] || 0)));
        const bars = dates.map((dt) => {
          const s = selfLog[dt] || 0;
          const f = friendLog[dt] || 0;
          const sh = Math.round((s / max) * 100);
          const fh = Math.round((f / max) * 100);
          return `<div class="flex-1 flex flex-col items-center gap-0.5">
            <div class="w-full flex items-end gap-0.5 h-16">
              <div class="flex-1 bg-sky-400 rounded-t" style="height:${sh}%"></div>
              <div class="flex-1 bg-rose-400 rounded-t" style="height:${fh}%"></div>
            </div>
            <span class="text-[9px] text-slate-400">${dt.slice(5)}</span>
          </div>`;
        }).join("");
        const selfTotal = dates.reduce((a, dt) => a + (selfLog[dt] || 0), 0);
        const friendTotal = dates.reduce((a, dt) => a + (friendLog[dt] || 0), 0);
        calendarHtml = `<div class="bg-white border border-slate-200 rounded-2xl p-3 space-y-2">
          <p class="text-[11px] font-bold text-slate-500">📅 直近7日の学習カレンダー</p>
          <div class="flex items-end gap-1 h-20">${bars}</div>
          <div class="flex items-center justify-between text-[10px] text-slate-400">
            <span>■ あなた ${selfTotal}問 / ■ フレンド ${friendTotal}問</span>
            <span>連続: あなた ${cloudNum(userData.streak)}日 / フレンド ${cloudNum(qs.streak)}日</span>
          </div>
        </div>`;
      } else {
        calendarHtml = `<div class="bg-slate-50 border border-slate-200 rounded-xl p-3 text-[11px] text-slate-500 leading-relaxed">🔒 詳細ログ非公開のため、学習カレンダーは表示できません。</div>`;
      }

      return `<div class="space-y-2">
        <p class="text-xs font-extrabold text-slate-700 flex items-center gap-1.5"><span>📊</span>あなた vs ${escapeHtml(friendTitleStr)}</p>
        <div class="bg-white border border-slate-200 rounded-2xl p-3 space-y-2">
          <p class="text-[11px] font-bold text-slate-500">レーダーチャート（5軸）</p>
          <canvas id="friend-radar" width="240" height="240" class="mx-auto"></canvas>
          <div class="grid grid-cols-2 gap-2 text-[11px] text-slate-500">
            <div class="bg-slate-50 rounded-xl px-3 py-2">マスター率 <b class="text-slate-900">${cloudNum(qs.masterRate)}%</b> <span class="text-slate-400">vs あなた ${computeProgressSummary(userData || {}).masterRate}%</span></div>
            <div class="bg-slate-50 rounded-xl px-3 py-2">正答率 <b class="text-slate-900">${cloudNum(qs.accuracy)}%</b> <span class="text-slate-400">vs あなた ${computeProgressSummary(userData || {}).accuracy}%</span></div>
            <div class="bg-slate-50 rounded-xl px-3 py-2">実績 <b class="text-slate-900">${cloudNum(qs.achievementRate)}%</b> <span class="text-slate-400">vs あなた ${ACHIEVEMENTS.length ? Math.round((unlockedAchievements.length / ACHIEVEMENTS.length) * 100) : 0}%</span></div>
            <div class="bg-slate-50 rounded-xl px-3 py-2">最大コンボ <b class="text-slate-900">${cloudNum(qs.maxCombo)}</b> <span class="text-slate-400">vs あなた ${cloudNum(userData.maxComboEver)}</span></div>
          </div>
        </div>
        ${calendarHtml}
      </div>`;
    }

    function drawFriendRadar(friend) {
      const canvas = document.getElementById("friend-radar");
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      const W = canvas.width, H = canvas.height;
      ctx.clearRect(0, 0, W, H);
      const cx = W / 2, cy = H / 2, R = 88;
      const axes = ["正答率", "マスター率", "実績", "コレクション", "最大コンボ"];
      const n = axes.length;
      const qs = friendQuickStats(friend);
      const progress = friend.progress || null;
      const data = (progress && progress.user_data) || {};
      const summary = progress ? computeProgressSummary(data) : null;
      const friendVals = [
        qs.accuracy || 0,
        qs.masterRate || 0,
        qs.achievementRate || 0,
        qs.itemRate || 0,
        Math.min(100, Math.round(((qs.maxCombo || 0) / 50) * 100)),
      ];
      const selfSummary = computeProgressSummary(userData || {});
      const selfItemsTotal = (typeof PREFIX_TITLES !== "undefined" ? PREFIX_TITLES.length : 0) + (typeof SUFFIX_TITLES !== "undefined" ? SUFFIX_TITLES.length : 0) + (typeof FRAME_ITEMS !== "undefined" ? FRAME_ITEMS.length : 0) + (typeof AVATAR_ITEMS !== "undefined" ? AVATAR_ITEMS.length : 0);
      const selfOwned = ((userData.purchasedPrefixes || []).length) + ((userData.purchasedSuffixes || []).length) + ((userData.ownedFrames || []).length) + ((userData.ownedAvatars || []).length);
      const selfItemRate = selfItemsTotal ? Math.round((selfOwned / selfItemsTotal) * 100) : 0;
      const selfAchRate = (typeof ACHIEVEMENTS !== "undefined" && ACHIEVEMENTS.length) ? Math.round(((unlockedAchievements || []).length / ACHIEVEMENTS.length) * 100) : 0;
      const selfVals = [
        selfSummary.accuracy || 0,
        selfSummary.masterRate || 0,
        selfAchRate,
        selfItemRate,
        Math.min(100, Math.round(((userData.maxComboEver || 0) / 50) * 100)),
      ];
      // grid
      ctx.strokeStyle = "#e2e8f0";
      for (let r = 1; r <= 4; r++) {
        ctx.beginPath();
        for (let i = 0; i < n; i++) {
          const a = (Math.PI * 2 * i / n) - Math.PI / 2;
          const x = cx + Math.cos(a) * R * r / 4;
          const y = cy + Math.sin(a) * R * r / 4;
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.closePath(); ctx.stroke();
      }
      for (let i = 0; i < n; i++) {
        const a = (Math.PI * 2 * i / n) - Math.PI / 2;
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); ctx.stroke();
        ctx.fillStyle = "#64748b"; ctx.font = "10px sans-serif"; ctx.textAlign = "center";
        ctx.fillText(axes[i], cx + Math.cos(a) * (R + 14), cy + Math.sin(a) * (R + 14));
      }
      function drawPoly(vals, color, fill) {
        ctx.beginPath();
        for (let i = 0; i < n; i++) {
          const a = (Math.PI * 2 * i / n) - Math.PI / 2;
          const r = R * (Math.max(0, Math.min(100, vals[i])) / 100);
          const x = cx + Math.cos(a) * r;
          const y = cy + Math.sin(a) * r;
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.fillStyle = fill; ctx.fill();
        ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke();
      }
      drawPoly(selfVals, "#3b82f6", "rgba(59,130,246,0.15)");
      if (progress) drawPoly(friendVals, "#f43f5e", "rgba(244,63,94,0.15)");
      // legend
      ctx.fillStyle = "#3b82f6"; ctx.fillRect(10, H - 18, 10, 10); ctx.fillStyle = "#0f172a"; ctx.font = "10px sans-serif"; ctx.textAlign = "left"; ctx.fillText("あなた", 24, H - 10);
      if (progress) { ctx.fillStyle = "#f43f5e"; ctx.fillRect(90, H - 18, 10, 10); ctx.fillStyle = "#0f172a"; ctx.fillText("フレンド", 104, H - 10); }
    }

    function renderFriendDetail(friend) {
      const body = document.getElementById("friend-detail-body");
      if (!body) return;
      const p = friend.profile || {};
      const qs = friendQuickStats(friend);
      const progress = friend.progress || null;
      const data = (progress && progress.user_data) || {};
      const achIds = (progress && Array.isArray(progress.achievements)) ? progress.achievements : [];
      const summary = computeProgressSummary(data);
      const shared = !!progress && progress.share_detailed_logs !== false;

      const av = document.getElementById("friend-detail-avatar");
      if (av) {
        const frame = getFrameItem(p.equipped_frame);
        const avatar = AVATAR_ITEMS.find(a => a.id === p.equipped_avatar);
        av.className = "w-12 h-12 rounded-2xl flex items-center justify-center text-2xl shrink-0 " + frame.box;
        av.textContent = (avatar && avatar.emoji) || frame.emoji || "🦉";
      }
      const titleEl = document.getElementById("friend-detail-title");
      if (titleEl) titleEl.textContent = friendTitle(p);
      const metaEl = document.getElementById("friend-detail-meta");
      if (metaEl) metaEl.textContent = `Lv.${cloudNum(qs.level) || 1} ・ 🔥 ${cloudNum(qs.streak)}日 ・ ${p.friend_code || ""}`;

      const parts = [];
      parts.push(`<div class="grid grid-cols-3 gap-2">
        <div class="p-2.5 bg-emerald-50 border border-emerald-100 rounded-xl text-center"><p class="text-[10px] text-emerald-600 font-bold">マスター率</p><p class="text-lg font-extrabold text-emerald-800">${cloudNum(qs.masterRate)}%</p></div>
        <div class="p-2.5 bg-sky-50 border border-sky-100 rounded-xl text-center"><p class="text-[10px] text-sky-600 font-bold">通算正答率</p><p class="text-lg font-extrabold text-sky-800">${cloudNum(qs.accuracy)}%</p></div>
        <div class="p-2.5 bg-amber-50 border border-amber-100 rounded-xl text-center"><p class="text-[10px] text-amber-600 font-bold">最大コンボ</p><p class="text-lg font-extrabold text-amber-800">${cloudNum(qs.maxCombo)}</p></div>
      </div>
      <div class="grid grid-cols-2 gap-2 text-[11px] text-slate-500">
        <div class="bg-white border border-slate-200 rounded-xl px-3 py-2">累計解答 <b class="text-slate-900">${cloudNum(qs.answered)}</b> 問</div>
        <div class="bg-white border border-slate-200 rounded-xl px-3 py-2">累計正解 <b class="text-slate-900">${cloudNum(qs.correct)}</b> 問</div>
        <div class="bg-white border border-slate-200 rounded-xl px-3 py-2">アイテム解放 <b class="text-slate-900">${cloudNum(qs.itemRate)}%</b></div>
        <div class="bg-white border border-slate-200 rounded-xl px-3 py-2">実績解放 <b class="text-slate-900">${cloudNum(qs.achievementRate)}%</b></div>
      </div>`);

      // ---- 比較セクション（R5/A1/A3）: 自分自身の表示では省略 ----
      if (!cloudState.viewingSelf) parts.push(renderFriendComparisonSection(friend, progress, data, p));

      // ---- 対戦戦績・因縁（B4）: 自分自身の表示では省略 ----
      if (!cloudState.viewingSelf && typeof LeapFriendBattles !== "undefined" && cloudState.user) {
        const h2h = LeapFriendBattles.headToHead(cloudState.battles || [], cloudState.user.id, friend.userId);
        if (h2h.total > 0) {
          const drawText = h2h.draws > 0 ? `・${h2h.draws}分` : "";
          const streakText = h2h.currentStreak > 0
            ? (h2h.streakType === "win" ? `🔥 現在 ${h2h.currentStreak}連勝中` : `💧 現在 ${h2h.currentStreak}連敗中`)
            : "";
          const decidedText = h2h.wins + h2h.losses > 0 ? `（勝率 ${h2h.winRate}%）` : "";
          parts.push(`<div class="bg-white border border-slate-200 rounded-xl p-3 space-y-1">
            <p class="text-xs font-extrabold text-slate-700">⚔️ 対戦戦績</p>
            <p class="text-sm font-extrabold text-slate-900">${h2h.wins}勝${h2h.losses}敗${drawText}<span class="text-xs font-bold text-slate-500 ml-1">${decidedText}</span></p>
            ${streakText ? `<p class="text-[11px] font-bold text-amber-700">${streakText}</p>` : ""}
            <p class="text-[10px] text-slate-400">通算 ${h2h.total} 戦（引き分けを除いて勝率を計算）</p>
          </div>`);
        } else {
          parts.push(`<div class="bg-white border border-slate-200 rounded-xl p-3">
            <p class="text-xs font-extrabold text-slate-700">⚔️ 対戦戦績</p>
            <p class="text-[11px] text-slate-400 mt-0.5">まだこのフレンドとの対戦はありません</p>
          </div>`);
        }
      }

      if (!progress) {
        parts.push(`<div class="bg-slate-50 border border-slate-200 rounded-xl p-3 text-[11px] text-slate-500 leading-relaxed">このフレンドはまだクラウドに学習データを同期していません。同期されると詳細な進捗が表示されます。</div>`);
        body.innerHTML = parts.join("");
        return;
      }

      const leapRows = LEAP_PARTS.map((part) => {
        const ids = LEAP_SOURCE.filter(w => Number(w.id) >= part.start && Number(w.id) <= part.end).map(w => w.id);
        return progressBarRow(part.name + "（" + part.desc + "）", tallyWordIds(ids, data.wordStats || {}));
      }).join("");
      const kobunRows = KOBUN_PARTS
        .map((part) => ({ part, ids: KOBUN_SOURCE.filter(w => Number(w.id) >= part.start && Number(w.id) <= part.end).map(w => w.id) }))
        .filter((row) => row.ids.length > 0)
        .map((row) => progressBarRow(row.part.name, tallyWordIds(row.ids, data.wordStats || {})))
        .join("");
      const allTally = tallyWordIds(LEAP_SOURCE.concat(KOBUN_SOURCE).map(w => w.id), data.wordStats || {});
      parts.push(`<div class="space-y-2">
        <p class="text-xs font-extrabold text-slate-700 flex items-center gap-1.5"><span>📊</span>総合・ゾーン別・Part別の進捗</p>
        <div class="bg-white border border-slate-200 rounded-2xl p-3 space-y-3">
          ${progressBarRow("LEAP 全体（" + LEAP_SOURCE.length + "語）", summary.leap)}
          ${progressBarRow("古文（裏世界・" + KOBUN_SOURCE.length + "語）", summary.kobun)}
          ${progressBarRow("全単語", allTally)}
        </div>
        <div class="bg-white border border-slate-200 rounded-2xl p-3 space-y-3">
          <p class="text-[11px] font-bold text-slate-500">LEAP Part 別</p>
          ${leapRows}
          <p class="text-[11px] font-bold text-slate-500 pt-1 border-t border-slate-100">古文 章別</p>
          ${kobunRows}
        </div>
      </div>`);

      const ownedP = Array.isArray(data.purchasedPrefixes) ? data.purchasedPrefixes.length : 0;
      const ownedS = Array.isArray(data.purchasedSuffixes) ? data.purchasedSuffixes.length : 0;
      const ownedF = Array.isArray(data.ownedFrames) ? data.ownedFrames.length : 0;
      const ownedA = Array.isArray(data.ownedAvatars) ? data.ownedAvatars.length : 0;
      const badges = ACHIEVEMENTS.filter(a => achIds.indexOf(a.id) >= 0);
      parts.push(`<div class="space-y-2">
        <p class="text-xs font-extrabold text-slate-700 flex items-center gap-1.5"><span>🎖️</span>コレクション・実績</p>
        <div class="bg-white border border-slate-200 rounded-2xl p-3 space-y-2">
          ${[["前称号", ownedP, PREFIX_TITLES.length], ["後称号", ownedS, SUFFIX_TITLES.length], ["フレーム", ownedF, FRAME_ITEMS.length], ["アバター", ownedA, AVATAR_ITEMS.length], ["実績", badges.length, ACHIEVEMENTS.length]].map((row) => {
            const pct = row[2] ? Math.round((row[1] / row[2]) * 100) : 0;
            return `<div class="space-y-1">
              <div class="flex items-center justify-between text-[11px] gap-2"><span class="font-bold text-slate-600">${row[0]}</span><span class="text-slate-400 tabular-nums">${row[1]}/${row[2]} ・ ${pct}%</span></div>
              <div class="h-1.5 bg-slate-100 rounded-full overflow-hidden"><div class="h-full bg-indigo-400 rounded-full" style="width:${pct}%"></div></div>
            </div>`;
          }).join("")}
        </div>
        <div class="bg-white border border-slate-200 rounded-2xl p-3">
          <p class="text-[11px] font-bold text-slate-500 mb-2">獲得済みバッジ</p>
          ${badges.length ? `<div class="flex flex-wrap gap-1.5">${badges.map(a => `<span class="text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-1 rounded-lg">${a.icon} ${escapeHtml(a.name)}</span>`).join("")}</div>` : `<p class="text-[11px] text-slate-400">まだ実績がありません。</p>`}
        </div>
      </div>`);

      if (shared) {
        const hist = Array.isArray(data.scoreHistory) ? data.scoreHistory.slice(0, 5) : [];
        const histHtml = hist.length ? hist.map(h => `<div class="flex items-center justify-between gap-2 text-[11px] bg-slate-50 border border-slate-100 rounded-xl px-3 py-2">
          <div class="min-w-0"><p class="font-bold text-slate-700 truncate">${escapeHtml(h.range || "クイズ")}</p><p class="text-[10px] text-slate-400">${escapeHtml(h.date || "")}${h.isDaily ? " ・ 🌟デイリー" : ""}</p></div>
          <div class="text-right shrink-0"><p class="font-bold text-slate-900 tabular-nums">${cloudNum(h.correct)}/${cloudNum(h.total)} ・ ${cloudNum(h.accuracy)}%</p><p class="text-[10px] text-slate-400">スコア ${cloudNum(h.score)} ・ ${cloudNum(h.combo)} コンボ</p></div>
        </div>`).join("") : `<p class="text-[11px] text-slate-400">プレイ履歴はまだありません。</p>`;
        parts.push(`<div class="space-y-2">
          <p class="text-xs font-extrabold text-slate-700 flex items-center gap-1.5"><span>📜</span>直近のプレイ履歴</p>
          <div class="bg-white border border-slate-200 rounded-2xl p-3 space-y-1.5">${histHtml}</div>
        </div>`);

        const weak = buildFriendWeakRanking(data);
        const weakHtml = weak.length ? weak.map((w, i) => `<div class="flex items-start gap-2 text-[11px] bg-slate-50 border border-slate-100 rounded-xl px-3 py-2">
          <span class="w-5 h-5 rounded-full bg-rose-100 text-rose-700 text-[10px] font-extrabold flex items-center justify-center shrink-0">${i + 1}</span>
          <div class="min-w-0 flex-1"><p class="font-bold text-slate-800 truncate">${escapeHtml(w.word)}</p><p class="text-[10px] text-slate-400 truncate">${escapeHtml(w.meaning || "")}</p></div>
          <span class="text-[10px] text-slate-400 shrink-0 tabular-nums">${w.count ? "ミス " + w.count : "正答率 " + w.accuracy + "%"}</span>
        </div>`).join("") : `<p class="text-[11px] text-slate-400">苦手単語の記録はありません。</p>`;
        parts.push(`<div class="space-y-2">
          <p class="text-xs font-extrabold text-slate-700 flex items-center gap-1.5"><span>🔥</span>苦手単語ランキング TOP10</p>
          <div class="bg-white border border-slate-200 rounded-2xl p-3 space-y-1.5">${weakHtml}</div>
          ${weak.length ? `<button type="button" onclick="startFriendWeakQuiz([${weak.map(w => w.id).join(",")}])" class="w-full py-3 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl transition cursor-pointer">⚔️ この苦手単語セットで自分も挑戦する</button>` : ""}
        </div>`);

        const az = data.affixStats || {};
        const rushP = cloudNum((az.rushBest || {}).prefix);
        const rushS = cloudNum((az.rushBest || {}).suffix);
        const memP = (az.memoryBest || {}).prefix || {};
        const memS = (az.memoryBest || {}).suffix || {};
        parts.push(`<div class="space-y-2">
          <p class="text-xs font-extrabold text-slate-700 flex items-center gap-1.5"><span>🧩</span>語源ラッシュ・接辞神経衰弱</p>
          <div class="grid grid-cols-2 gap-2 text-[11px]">
            <div class="bg-white border border-slate-200 rounded-xl px-3 py-2"><p class="text-[10px] text-slate-400 font-bold">ラッシュ 接頭辞</p><p class="text-base font-extrabold text-slate-900">${rushP}</p></div>
            <div class="bg-white border border-slate-200 rounded-xl px-3 py-2"><p class="text-[10px] text-slate-400 font-bold">ラッシュ 接尾辞</p><p class="text-base font-extrabold text-slate-900">${rushS}</p></div>
            <div class="bg-white border border-slate-200 rounded-xl px-3 py-2"><p class="text-[10px] text-slate-400 font-bold">神経衰弱 接頭辞</p><p class="text-sm font-bold text-slate-900">${cloudNum(memP.moves)}手 ・ ${cloudNum(memP.seconds)}秒</p></div>
            <div class="bg-white border border-slate-200 rounded-xl px-3 py-2"><p class="text-[10px] text-slate-400 font-bold">神経衰弱 接尾辞</p><p class="text-sm font-bold text-slate-900">${cloudNum(memS.moves)}手 ・ ${cloudNum(memS.seconds)}秒</p></div>
          </div>
        </div>`);
      } else {
        parts.push(`<div class="bg-slate-50 border border-slate-200 rounded-xl p-3 text-[11px] text-slate-500 leading-relaxed">🔒 このフレンドは詳細ログ（苦手単語・プレイ履歴）を非公開にしています。集計率とバッジのみ表示しています。</div>`);
      }
      body.innerHTML = parts.join("");
      if (!cloudState.viewingSelf) {
        const _fd = friend;
        setTimeout(function () { drawFriendRadar(_fd); }, 0);
      }
    }

    function openFriendDetail(uid) {
      const friend = cloudState.friends.find(f => f.userId === uid);
      if (!friend) return;
      cloudState.activeFriendId = uid;
      cloudState.viewingSelf = false;
      renderFriendDetail(friend);
      const removeBtn = document.getElementById("friend-detail-remove");
      if (removeBtn) removeBtn.classList.remove("hidden");
      const modal = document.getElementById("friend-detail-modal");
      if (modal) { modal.classList.remove("hidden"); modal.classList.add("flex"); }
    }
    function closeFriendDetail() {
      const modal = document.getElementById("friend-detail-modal");
      if (modal) { modal.classList.add("hidden"); modal.classList.remove("flex"); }
      cloudState.activeFriendId = null;
      cloudState.viewingSelf = false;
    }

    function startFriendWeakQuiz(ids) {
      closeFriendDetail();
      const idSet = new Set((ids || []).map(Number));
      const leapPool = LEAP_SOURCE.filter(w => idSet.has(Number(w.id)));
      const kobunPool = KOBUN_SOURCE.filter(w => idSet.has(Number(w.id)));
      const useKobun = leapPool.length === 0 && kobunPool.length > 0;
      const pool = useKobun ? kobunPool : leapPool;
      if (!pool.length) { showToast("挑戦できる単語がありません"); return; }
      if (useKobun && currentSubject !== "kobun") applySubject("kobun", { silent: true });
      if (!useKobun && currentSubject !== "leap") applySubject("leap", { silent: true });
      isDailyMode = false;
      isWeakMode = false;
      selectedRange = { start: 1, end: 1000, label: "フレンドの苦手単語セット" };
      questionLimit = Math.min(pool.length, 10);
      startQuizWithPool(pool, { forceNormalMode: true, forceNormalStyle: true });
    }

    function initCloud() {
      try { cloudState.shareDetailedLogs = localStorage.getItem(CLOUD_SHARE_KEY) !== "0"; } catch (e) {}
      const refreshOnResume = () => {
        if (!cloudState.user) return;
        if (cloudState.realtimeRoom) refreshRealtimeRoom(cloudState.realtimeRoom.id);
        const scr = document.getElementById("screen-friends");
        if (scr && !scr.classList.contains("hidden") && cloudState.socialTab === "battles") ensureTeamBattleLoaded(true);
      };
      window.addEventListener("online", refreshOnResume);
      window.addEventListener("focus", refreshOnResume);
      document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") refreshOnResume(); });
      renderCloudAccount();
      renderSocial();
      if (!supabaseClient) return;
      supabaseClient.auth.getSession().then((res) => {
        const session = res && res.data && res.data.session;
        if (session && session.user) {
          cloudState.user = session.user;
          setTimeout(bootstrapCloudUser, 0);
          setTimeout(() => scheduleLinkedMockExam(0), 1200);
        }
      }).catch(() => {});
      supabaseClient.auth.onAuthStateChange((event, session) => {
        const previous = cloudState.user ? cloudState.user.id : null;
        if (session && session.user) {
          cloudState.user = session.user;
          if (previous !== session.user.id) {
            setTimeout(bootstrapCloudUser, 0);
            // 共有リンクで開いていた模試があれば、ログイン後に自動で開く
            setTimeout(() => scheduleLinkedMockExam(0), 1500);
          }
        } else {
          cloudState.user = null;
          cloudState.profile = null;
          cloudState.bootstrapFor = null;
          cloudState.friends = [];
          cloudState.goals = [];
          cloudState.battles = [];
          leaveRealtimeRoom();
          stopTeamBattlePolling();
          cloudState.teamBattleFetchedAt = 0;
          cloudState.incoming = [];
          cloudState.outgoing = [];
          renderCloudAccount();
          renderSocial();
        }
      });
    }
