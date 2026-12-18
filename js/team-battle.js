/* ============================================================
   js/team-battle.js - チーム対抗戦（B8）の純粋ロジック
   ------------------------------------------------------------
   3人1組のチームで、メンバーの今週EXP（quick_stats.weekExp）の合計を競う。
   get_team_leaderboard RPC の行:
     { id, name, invite_code, owner_id, created_at,
       total_week_exp, total_week_correct, member_count,
       rank, is_my_team,
       members: [{ user_id, display_name, prefix, suffix, week_exp, week_correct, joined_at }] }
   ============================================================ */
(function (root) {
  const TEAM_SIZE = 3;
  const NAME_MAX = 24;
  const INVITE_CODE_LENGTH = 6;

  function num(v) {
    const n = Number(v);
    return isFinite(n) && n > 0 ? Math.floor(n) : 0;
  }

  function normalizeName(name) {
    return String(name == null ? "" : name).trim().replace(/\s+/g, " ").slice(0, NAME_MAX);
  }

  function validateName(name) {
    const n = normalizeName(name);
    if (!n) return "チーム名を入力してください";
    if (n.length > NAME_MAX) return `チーム名は${NAME_MAX}文字以内にしてください`;
    return "";
  }

  function normalizeInviteCode(code) {
    return String(code == null ? "" : code).trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 16);
  }

  function normalizeMember(row) {
    const r = (row && typeof row === "object") ? row : {};
    const prefix = String(r.prefix || "");
    const suffix = String(r.suffix || "");
    const rawName = String(r.display_name || "").trim();
    const name = rawName && rawName !== prefix + suffix
      ? rawName
      : (prefix + suffix || rawName || "学習者");
    return {
      user_id: r.user_id || r.userId || "",
      display_name: name || "学習者",
      prefix: prefix,
      suffix: suffix,
      week_exp: num(r.week_exp != null ? r.week_exp : r.weekExp),
      week_correct: num(r.week_correct != null ? r.week_correct : r.weekCorrect),
      joined_at: r.joined_at || ""
    };
  }

  function normalizeTeam(row) {
    const r = (row && typeof row === "object") ? row : {};
    const members = (Array.isArray(r.members) ? r.members : []).map(normalizeMember);
    const totalExp = r.total_week_exp != null
      ? num(r.total_week_exp)
      : members.reduce((sum, m) => sum + m.week_exp, 0);
    const totalCorrect = r.total_week_correct != null
      ? num(r.total_week_correct)
      : members.reduce((sum, m) => sum + m.week_correct, 0);
    return {
      id: r.id != null ? String(r.id) : "",
      name: normalizeName(r.name) || "チーム",
      invite_code: r.invite_code ? String(r.invite_code).toUpperCase() : "",
      owner_id: r.owner_id || "",
      created_at: r.created_at || "",
      members: members,
      member_count: members.length || num(r.member_count),
      total_week_exp: totalExp,
      total_week_correct: totalCorrect,
      rank: num(r.rank),
      is_my_team: r.is_my_team === true || r.isMyTeam === true
    };
  }

  function rankTeams(rows) {
    const teams = (Array.isArray(rows) ? rows : []).map(normalizeTeam);
    teams.sort((a, b) =>
      (b.total_week_exp - a.total_week_exp)
      || (b.total_week_correct - a.total_week_correct)
      || (b.member_count - a.member_count)
      || String(a.name).localeCompare(String(b.name))
      || String(a.id).localeCompare(String(b.id))
    );
    let lastScore = null;
    let lastCorrect = null;
    let lastRank = 0;
    teams.forEach((t, i) => {
      if (lastScore === null || t.total_week_exp !== lastScore || t.total_week_correct !== lastCorrect) {
        lastRank = i + 1;
        lastScore = t.total_week_exp;
        lastCorrect = t.total_week_correct;
      }
      t.rank = lastRank;
    });
    return teams;
  }

  function myTeam(rows, userId) {
    const uid = String(userId || "");
    if (!uid) return null;
    const teams = (Array.isArray(rows) ? rows : []).map(normalizeTeam);
    return teams.find((t) =>
      t.is_my_team
      || t.owner_id === uid
      || t.members.some((m) => String(m.user_id) === uid)
    ) || null;
  }

  function isMember(team, userId) {
    const uid = String(userId || "");
    if (!uid) return false;
    const t = normalizeTeam(team);
    return t.owner_id === uid || t.members.some((m) => String(m.user_id) === uid);
  }

  function canJoin(team, userId) {
    const t = normalizeTeam(team);
    if (isMember(t, userId)) return false;
    return t.members.length < TEAM_SIZE;
  }

  function openSlots(team) {
    const count = Math.max(0, TEAM_SIZE - normalizeTeam(team).members.length);
    return Array.from({ length: count }, () => null);
  }

  root.LeapTeamBattle = {
    TEAM_SIZE: TEAM_SIZE,
    NAME_MAX: NAME_MAX,
    INVITE_CODE_LENGTH: INVITE_CODE_LENGTH,
    normalizeName: normalizeName,
    validateName: validateName,
    normalizeInviteCode: normalizeInviteCode,
    normalizeMember: normalizeMember,
    normalizeTeam: normalizeTeam,
    rankTeams: rankTeams,
    myTeam: myTeam,
    isMember: isMember,
    canJoin: canJoin,
    openSlots: openSlots
  };
})(typeof window !== "undefined" ? window : globalThis);
