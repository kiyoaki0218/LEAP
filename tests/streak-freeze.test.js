// tests/streak-freeze.test.js
// ストリーク・フリーズ（身代わり保護）および音声読み上げ速度のテスト

const assert = require("assert");

function addDaysToDate(dateStr, days) {
  const parts = dateStr.split("-").map(Number);
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function simulatePlayDay(userData, today) {
  if (userData.lastPlayDate === today) return { streak: userData.streak, freezeUsed: false };
  const yesterday = addDaysToDate(today, -1);
  let freezeUsed = false;

  if (userData.lastPlayDate === yesterday) {
    userData.streak = (userData.streak || 0) + 1;
  } else if (userData.lastPlayDate) {
    const twoDaysAgo = addDaysToDate(today, -2);
    if (userData.lastPlayDate === twoDaysAgo && (userData.streakFreezeCount || 0) > 0) {
      userData.streakFreezeCount = Math.max(0, (userData.streakFreezeCount || 0) - 1);
      userData.streak = (userData.streak || 0) + 1;
      freezeUsed = true;
    } else {
      userData.streak = 1;
    }
  } else {
    userData.streak = 1;
  }
  userData.lastPlayDate = today;
  return { streak: userData.streak, freezeUsed, freezeRemaining: userData.streakFreezeCount };
}

console.log("Running streak-freeze tests...");

// テスト1: 毎日連続でプレイした場合はストリーク加算（フリーズ消費なし）
{
  const u = { streak: 5, lastPlayDate: "2026-11-27", streakFreezeCount: 1 };
  const res = simulatePlayDay(u, "2026-11-28");
  assert.strictEqual(res.streak, 6);
  assert.strictEqual(res.freezeUsed, false);
  assert.strictEqual(u.streakFreezeCount, 1);
  console.log("  ok   連続プレイ時はストリーク+1（フリーズ不使用）");
}

// テスト2: 同日中の再プレイは据え置き
{
  const u = { streak: 6, lastPlayDate: "2026-11-28", streakFreezeCount: 1 };
  const res = simulatePlayDay(u, "2026-11-28");
  assert.strictEqual(res.streak, 6);
  assert.strictEqual(res.freezeUsed, false);
  console.log("  ok   同日中の再プレイはストリーク据え置き");
}

// テスト3: 1日空いたがフリーズを所持している場合、フリーズ消費してストリーク維持+1
{
  const u = { streak: 10, lastPlayDate: "2026-11-26", streakFreezeCount: 2 };
  // 11-27 が抜けて 11-28 に学習
  const res = simulatePlayDay(u, "2026-11-28");
  assert.strictEqual(res.streak, 11);
  assert.strictEqual(res.freezeUsed, true);
  assert.strictEqual(u.streakFreezeCount, 1);
  console.log("  ok   1日空いた場合にフリーズを1個消費してストリーク維持+1");
}

// テスト4: 1日空いたがフリーズ所持数が0の場合、ストリークは1にリセット
{
  const u = { streak: 10, lastPlayDate: "2026-11-26", streakFreezeCount: 0 };
  const res = simulatePlayDay(u, "2026-11-28");
  assert.strictEqual(res.streak, 1);
  assert.strictEqual(res.freezeUsed, false);
  console.log("  ok   フリーズ0個で1日空いた場合はストリークが1にリセット");
}

// テスト5: 2日以上連続で空いた場合（フリーズがあっても1日分しか守れない）、ストリークは1にリセット
{
  const u = { streak: 15, lastPlayDate: "2026-11-20", streakFreezeCount: 2 };
  // 8日空いた
  const res = simulatePlayDay(u, "2026-11-28");
  assert.strictEqual(res.streak, 1);
  assert.strictEqual(res.freezeUsed, false);
  assert.strictEqual(u.streakFreezeCount, 2); // 2日以上空きは消費せずリセット
  console.log("  ok   2日以上空いた場合はフリーズを無駄に消費せず1にリセット");
}

// テスト6: 初回プレイ時はストリーク1
{
  const u = { streak: 0, lastPlayDate: "", streakFreezeCount: 1 };
  const res = simulatePlayDay(u, "2026-11-28");
  assert.strictEqual(res.streak, 1);
  assert.strictEqual(res.freezeUsed, false);
  console.log("  ok   初回プレイ時はストリーク1");
}

// テスト7: TTS速度のサイクル判定
{
  const TTS_SPEEDS = [0.8, 1.0, 1.2, 1.5];
  function nextSpeed(current) {
    const idx = TTS_SPEEDS.indexOf(current);
    return idx >= 0 ? TTS_SPEEDS[(idx + 1) % TTS_SPEEDS.length] : 1.0;
  }
  assert.strictEqual(nextSpeed(0.8), 1.0);
  assert.strictEqual(nextSpeed(1.0), 1.2);
  assert.strictEqual(nextSpeed(1.2), 1.5);
  assert.strictEqual(nextSpeed(1.5), 0.8);
  assert.strictEqual(nextSpeed(999), 1.0);
  console.log("  ok   TTS速度のトグルサイクル（0.8 -> 1.0 -> 1.2 -> 1.5 -> 0.8）");
}

console.log("\nAll 7 streak-freeze & tts tests passed!");
