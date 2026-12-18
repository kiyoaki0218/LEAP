# LEAP 4択英単語クイズ — マスター開発計画書

このドキュメントは、LEAP 4択英単語クイズ（PWA）の次期開発計画と詳細仕様をまとめた**唯一の計画書**です。
旧 `ROADMAP_FEATURE_EXPANSION.md`（12大テーマ）と `FRIEND_FEATURES_PLAN.md`（フレンド機能拡張総合計画書）を統合しています。

> **2026-12-04 追記**: 直近の8つの要望（本誌ビュー・ホーム整理・忘却曲線のPart絞り・マスター基準・デイリー・累計解答・辞書の次へ・分野別学習状況）は `docs/総合計画_2026-12.md` にまとめています。実装順・共通基盤（`js/word-status.js`）・未決事項はそちらを参照。

---

## 目次

1. [全体アーキテクチャ・フェーズロードマップ](#1-全体アーキテクチャフェーズロードマップ)
2. [フェーズ別詳細仕様](#2-フェーズ別詳細仕様)
   - [Phase 0 — 即効UX & フレンド比較（DB変更なし）](#phase-0--即効ux--フレンド比較db変更なし)
   - [Phase 1 — 新学習UX & フレンド小規模DB追加](#phase-1--新学習ux--フレンド小規模db追加)
   - [Phase 2 — 学習モード拡充 & フレンド中規模機能](#phase-2--学習モード拡充--フレンド中規模機能)
   - [Phase 3 — ソーシャル・ゲーミフィケーション](#phase-3--ソーシャルゲーミフィケーション)
   - [Phase 4 — アーキテクチャ・非同期化](#phase-4--アーキテクチャ非同期化)
3. [各機能の詳細仕様](#3-各機能の詳細仕様)
4. [データ構造・スキーマ変更一覧](#4-データ構造スキーマ変更一覧)
5. [プライバシー・公平性](#5-プライバシー公平性)
6. [リリース手順・品質チェック](#6-リリース手順品質チェック)
7. [未選択機能（将来候補）](#7-未選択機能将来候補)

---

## 1. 全体アーキテクチャ・フェーズロードマップ

実装コスト（小→大）と教育・UX効果を軸にフェーズを設定しています。

| Phase | 主テーマ | 目的 | 実装難易度 |
|---|---|---|---|
| **Phase 0** | 即効UX改善・フレンド比較（DB変更なし） | 音声速度・誤答ループ・ストリーク保護・フレンド比較を即時提供 | ★☆☆〜★★☆ |
| **Phase 1** | 新学習UX・フレンド小規模DB | 忘却アルゴリズム刷新・週間ランキング・非同期対戦 | ★★☆ |
| **Phase 2** | 学習モード拡充・フレンド中規模 | 和→英4択・チャンク・全ユーザーランキング・週間リーグ | ★★☆〜★★★ |
| **Phase 3** | ソーシャル・ゲーミフィケーション | クエスト・誤字報告・シーズン制・リアルタイム対戦 | ★★☆〜★★★ |
| **Phase 4** | アーキテクチャ・非同期化 | Web Worker模試採点・インラインJS分割 | ★★☆〜★★★ |

---

## 2. フェーズ別詳細仕様

### Phase 0 — 即効UX & フレンド比較（DB変更なし）

以下はすでに実装済み（`leap-v79`）または実装済みに近い項目：

| ID | 機能名 | 状態 |
|---|---|---|
| ④ | 音声読み上げ速度調整（0.8x/1.0x/1.2x/1.5x） | ✅ 実装済み |
| ⑤ | 間違えた問題だけ再挑戦の連続ループ | ✅ 実装済み |
| ⑥ | ストリーク・フリーズ（身代わりチケット） | ✅ 実装済み |
| R5 | フレンド平均との比較 | ✅ 実装済み |
| S2 | 学習中ステータス（最終同期の相対表示） | ✅ 実装済み |
| A1 | レーダーチャート比較 | ✅ 実装済み |
| A3 | 学習カレンダー比較 | ✅ 実装済み |

Phase 0 の残り（現在はすべて実装済み。次は Phase 1）：

| ID | 機能名 | 備考 |
|---|---|---|
| ⑧ | 演出・マイクロインタラクション強化 | ✅ 実装済み（紙吹雪・コンボ音程・演出ON/OFF） |
| 0 | フレンドタブのハブ化 | ✅ 実装済み（`screen-friends` 新設・`screen-social` は設定専用） |

---

### Phase 1 — 新学習UX & フレンド小規模DB追加

| ID | 機能名 | 備考 |
|---|---|---|
| ③ | 忘却曲線アルゴリズム刷新（SM-2） | ✅ 実装済み（`js/sm2.js`・`userData.sm2Data`・`leap-v71-sm2`） |
| R1 | フレンド内週間ランキング（EXP/正解数） | ✅ 実装済み（`js/weekly-ranking.js`＋`userData.expLog`。スキーマ変更なしで同期済み `user_data` から集計） |
| R6 | 月間MVP・称賛 | ✅ 実装済み（今月タブ＋`topEntry`のMVP表示、`friend_praises` への称賛。要SQL適用） |
| S3 | 相互目標（共同クエスト） | ✅ 実装済み（`js/friend-goals.js`・`friend_goals`・`supabase/migration_friend_goals.sql`・`leap-v98-friend-goals`。要SQL適用） |
| B1 | 非同期1対1対戦 | ✅ 実装済み（`js/friend-battles.js`・`friend_battles`・`supabase/migration_friend_battles.sql`・`leap-v100-friend-battles`。要SQL適用） |
| B4 | 通算戦績・因縁表示 | ✅ 実装済み（`js/friend-battles.js` の `headToHead`・フレンド詳細の「⚔️ 対戦戦績」・`leap-v102-friend-battle-record`） |
| B5 | 挑戦状の拡張（結果返送付き） | ✅ 実装済み（`sendResultShare` → `friend_battles`・`battleByUser`・`leap-v103-friend-challenge`。要SQL再実行） |

---

### Phase 2 — 学習モード拡充 & フレンド中規模機能

| ID | 機能名 | 備考 |
|---|---|---|
| ② | 和→英4択（Active語彙化）モード | ✅ 実装済み（`ja_to_en` スタイル・`wordStats[id].jaToEnStats`・`leap-v76-ja-to-en`） |
| ① | チャンク特化クイズ | ✅ 実装済み（`chunks_data.js` 455語642パターン・`chunk` スタイル・`js/chunk-quiz.js`・`patches/build_chunk_data.js`） |
| R2 | 全ユーザーランキング | ✅ 実装済み（`supabase/migration_leaderboard.sql` の `get_leaderboard`・`js/leaderboard.js`・ランキングタブの「🌏 全国」）。**SQL適用が必要** |
| R3 | 学科・Part別ランキング | ✅ 実装済み（Part セレクタで `p_part` を切替え。通算正解数で順位付け） |
| B3 | 週間対戦リーグ | ✅ 実装済み（`LeapFriendBattles.weeklyLeague`・対戦タブ `#social-battle-league`・追加SQL不要・`leap-v104-weekly-battle-league`） |
| ⑦ | デイリー＆ウィークリークエスト | ✅ 実装済み（`js/quests.js`・`userData.quests` / `quizLog`・`leap-v75-quests`） |

---

### Phase 3 — ソーシャル・ゲーミフィケーション

| ID | 機能名 | 備考 |
|---|---|---|
| ⑨ | ワンタップ誤字脱字報告 | ✅ 実装済み（`content-report-modal`・`js/content-report.js`・`submit_feedback` に `category=bug`/`page=word:<id>` で送信。DB変更なし） |
| ⑩ | フレンド週間ランキング（全体） | R2 RPC と統合 |
| R4 | シーズン制・階級 | ✅ 実装済み（`supabase/migration_rank_seasons.sql`・`js/leaderboard.js` の階級ロジック・ランキングの `#ranking-season-card`・限定前称号3種・`leap-v105-rank-seasons`）。**SQL適用が必要** |
| B2 | リアルタイム対戦 | ✅ 実装済み（`supabase/migration_realtime_battles.sql`・`js/realtime-battle.js`・チャンネル `battle:<room_id>`・`leap-v106-realtime-battle`）。**SQL適用が必要** |
| B8 | チーム対抗戦 | ✅ 実装済み（`js/team-battle.js`・`friend_teams` / `friend_team_members`・`supabase/migration_friend_teams.sql`・`leap-v109`）。**SQL適用が必要** |

---

### Phase 4 — アーキテクチャ・非同期化

| ID | 機能名 | 備考 |
|---|---|---|
| ⑫ | Web Worker による模試採点の非同期化 | ✅ 実装済み（`js/mock-worker.js`・スケルトンUI・同期版フォールバック） |
| ⑪ | index.html の残存インラインJS分割（Phase 2完了） | ✅ 実装済み（`js/user-state.js`・`games-affix.js`・`home-view.js`・`app-init.js`） |

---

## 3. 各機能の詳細仕様

---

### ① チャンク特化クイズ ✅ 実装済み（`chunk` スタイル / `leap-v85-chunk-quiz`）

実装済みの内容: `patches/build_chunk_data.js` が「頻出：…」コラムを解析して `chunks_data.js`（455語・642パターン）を生成し、`js/chunk-quiz.js`（`LeapChunkQuiz`）が空欄の決定と選択肢の組み立てを担う。出題は範囲選択の「🧩 チャンク」から（1語1パターン固定）。以下は当初の構想メモ。

LEAPの「頻出：〜」コラムと例文からコロケーション（前置詞・語法）を抽出した穴埋めクイズ。

- **出題スタイル**: `chunk`（🧩 チャンク穴埋め）
- **問題パターン**:
  1. 前置詞の穴埋め: `agree [ with ] the opinion`
  2. 動詞・名詞の組み合わせ: `[ make ] an effort to ...`
  3. 語法パターン: `prevent A [ from ] doing`
- **データ**: `build_chunk_data.js` スクリプトで `chunks_data.js`（約1,200パターン）を生成
- **UI**: 問題文中央に太字、穴埋め箇所を `[ ___ ]` でハイライト。解答後にチャンク全体の日本語訳を即時表示

---

### ② 和→英4択（Active語彙化）モード

- **出題スタイル**: `ja_to_en`（🇯🇵→🇺🇸 和英4択）
- **出題形式**: 日本語語義＋品詞バッジ → 英単語4択
- **誤答ダミー**: 同じPart・同じ品詞の単語、類義語・紛らわしい綴りを優先配置
- **学習記録**: `userData.wordStats[id].jaToEnStats` として別枠記録（✅ 実装済み。単語詳細シートに和英正答率を表示、クラウド統合も保持）

---

### ③ 忘却曲線アルゴリズム刷新（SM-2）✅ 実装済み（`js/sm2.js` / `leap-v71-sm2`）

現行の固定ステージ制（1→3→7→14→30日）を SuperMemo-2 改良アルゴリズムに置き換え。

- **実装メモ**: 純粋ロジックを `js/sm2.js`（`LeapSM2`）に切り出し、`userData.sm2Data` に語ごとの状態を保存。旧 `weakWords` の `stage` だけのデータは `fromStage()` で移行。卒業条件は「次回間隔20日以上」（旧ステージ4クリアと同じ回数目安）。クラウド統合は `LeapCloudMerge.mergeSM2`。

- **パラメータ**: `easeFactor`（初期 2.5、下限 1.3）・`interval`（復習間隔日数）
- **確信度の自動判定**（回答時間から）:
  - 1.5秒未満で正解: Quality = 5
  - 3.0秒未満で正解: Quality = 4
  - 3.0秒以上で正解: Quality = 3
  - 不正解: Quality = 0（interval を 1 日にリセット）
- **計算式**:
  - `EF' = EF + (0.1 − (5−q) × (0.08 + (5−q) × 0.02))`
  - `I₁=1, I₂=3, Iₙ=Iₙ₋₁ × EF'`
- **保存先**: `userData.sm2Data["<id>"]` に `{ ef, interval, lastReviewed, repetitions }`

---

### ④ 音声読み上げ速度調整 ✅ 実装済み

- **保存キー**: `LEAP_TTS_SPEED_V1`（デフォルト `1.0`）
- **選択肢**: `0.8x` / `1.0x` / `1.2x` / `1.5x`
- **UI**: 設定モーダルのピル型ボタン＋クイズ右上の速度バッジ（タップでトグル）

---

### ⑤ 間違えた問題だけ再挑戦の連続ループ ✅ 実装済み

全問正解するまでミスした問題をループ復習。ループ内正解は忘却曲線の克服カウンタを進める。

---

### ⑥ ストリーク・フリーズ ✅ 実装済み

- **保存データ**: `userData.streakFreezeCount`（最大2個）
- **入手**: ショップで500コイン / 10レベルごと・特別実績報酬
- **自動発動**: 前日未学習を検知時にフリーズを1個消費してストリーク維持

---

### ⑦ デイリー＆ウィークリークエスト

- **保存データ**: `userData.quests`（`daily[]`・`dailyDate`・`weekly[]`・`weeklyStart`）
- **UI**: ホームの目標リング下に「🎯 今日のクエスト」カード。全達成で宝箱演出（✅ 実装済み: 紙吹雪）

---

### ⑧ 演出・マイクロインタラクション強化 ✅ 実装済み（`leap-v69-motion-fx`）

1. **紙吹雪**（`js/effects.js` の `launchConfetti()`。外部ライブラリなしの canvas 実装）: 全問正解・S判定・新実績。クエスト全達成は ⑦ 実装後に対応
2. **コンボ加速アニメ**: 既存の `combo-pop-anim`（バッジのポップ）を使用。10コンボ以上の枠線ゴールド発光は、`leap-v61` で明滅演出を削除した方針に合わせて**再導入しない**
3. **コンボサウンド**: `comboFeedbackFrequency(combo, base)` で半音ずつ上昇（12コンボで頭打ち）
4. **省電力配慮**: 設定の「💫 演出アニメーション」（`LEAP_MOTION_V1`）ON/OFF・`prefers-reduced-motion` 連動。OFF 時は `html.leap-motion-off` で CSS アニメーションも停止

---

### ⑨ ワンタップ誤字脱字報告

- **配置**: 単語詳細シート右上、本誌ビューのエントリカード内、結果画面の誤答一覧
- **フロー**: 🚩タップ → 軽量ダイアログ（種別ラジオ＋コメント欄）→ 送信
- **バックエンド**: Supabase RPC `submit_feedback()`、カテゴリ `content_bug`

---

### ⑩ フレンド週間EXP/正解数ランキング（全体）

→ **R1（フレンド内）** と **R2（全ユーザー）** に統合済み。下記参照。

---

### 0. フレンドタブのハブ化 ✅ 実装済み（`leap-v70-friends-hub`）

- 新画面 `screen-friends` を追加。`screen-social` は「アカウント・同期・公開範囲」に役割を絞る
- ハブ構成: 自分のアバター/称号/Lv/フレンドコード＋招待ボタン、通知バッジ集約（申請・共有・対戦・スタンプ）、クイック入口（👥フレンド / 📨申請 / 🏆ランキング / ⚔対戦 / 📥共有）
- 未ログイン時: ログイン導線＋ローカルプレビュー（自分のみ表示）

---

### R1. フレンド内週間ランキング

- **集計サイクル**: 毎週月曜 04:00 JST リセット。`week_key`（例 `2026-W48`）で判定
- **指標**: 週間獲得EXP（`weekly_exp`）・週間正解数（`weekly_correct`）
- **データ設計**: `userData` に `weekly: { weekKey, exp, correct }` を追加。クイズ完走時に加算、週変わりでリセット。クラウド同期時に `user_progress` へ保存
- **UI**: フレンドタブに「🏆 週間ランキング」タブ、1〜3位に金銀銅アイコン

---

### R2. 全ユーザーランキング

- `security definer` RPC `get_leaderboard(p_period, p_scope, p_limit)` を追加
- `period`: `weekly` / `alltime` / `monthly`
- `scope`: `global` / `leap` / `kobun` / `part1..5`
- 返却: 順位・表示名・称号・アバター・指標値（メール・UID は返さない）
- **プライバシー**: オプトイン（`profiles.leaderboard_opt_in` デフォルト `false`）

---

### R3. 学科・Part別ランキング

R2 の `scope` パラメータで実現。UI はタブ切替。

---

### R4. シーズン制・階級 ✅ 実装済み（`leap-v105-rank-seasons`・要SQL実行）

- シーズン期間（四半期 or 月）を `rank_seasons` テーブルで管理
- 階級: ブロンズ/シルバー/ゴールド/プラチナ/マスター（週間EXP上位%で決定）
- シーズン終了時に上位者へ限定称号を配布（`userData.purchasedPrefixes` へ追加）

- 実装メモ: シーズンは暦の四半期（日本時間）。`rank_seasons` に 2025 Q1〜2027 Q4 をシード。階級は全国の週間EXP上位%（マスター1%/プラチナ5%/ゴールド15%/シルバー35%/ブロンズ）。`profiles.quick_stats` に `seasonKey` / `seasonExp` / `prevSeasonKey` / `prevSeasonExp` を同期し、RPC `get_rank_season_status` が階級・順位・受取可能な前シーズン称号を返す。`claim_rank_season_award` で前シーズン最終EXPがゴールド以上の人に限定前称号（`pre_season_master` / `pre_season_platinum` / `pre_season_gold`）を1回だけ付与し、クライアントが `userData.purchasedPrefixes` に追加する。

---

### R5. フレンド平均との比較 ✅ 実装済み

フレンドの `quick_stats` から平均 level / masterRate / accuracy / streak を算出してフレンド一覧上部に表示。フレンド詳細モーダルにも「このフレンド vs あなた」の比較行を追加。

---

### R6. 月間MVP・称賛

- 月末にフレンド内の週間EXP最上位をMVPとして記録（`friend_mvp_history`）
- フレンド詳細・ホームに「今月のMVP」バッジ表示

---

### S2. 学習中ステータス ✅ 実装済み

`quick_stats.updatedAt` を利用し、フレンドカードに「🟢 5分以内」「🟡 1時間以内」「⚪ X日前」を表示。

---

### S3. 相互目標（共同クエスト）✅ 実装済み（`leap-v98-friend-goals`）

- `friend_goals` テーブル: `creator_id`, `partner_id`, `target_type`（questions/correct/streak）, `target_value`, `progress_creator`, `progress_partner`, `status`, `expires_at`
- フレンドタブに「🎯 共同目標」カード。達成で双方にコイン付与
- 実装メモ: `js/friend-goals.js`（`LeapFriendGoals`）が目標の正規化・合計/最大進捗・達成/期限判定を担当。`js/cloud-sync.js` が `friend_goals` の取得・作成・自分の進捗 PATCH・達成コイン（🪙 50）付与を担う。進捗は端末内にためて画面を開く/更新するときに送信する。移行SQLは `supabase/migration_friend_goals.sql`。

---

### A1. レーダーチャート比較 ✅ 実装済み

フレンド詳細モーダルに Canvas でレーダーを描画（5軸: 正答率/マスター率/実績解放率/コレクション率/最大コンボ）。自分とフレンドを2色で重ねる。

---

### A3. 学習カレンダー比較 ✅ 実装済み

直近7日の `dailyLog` を自分とフレンドで並べた棒グラフ（2色）。合計・最大日の表示。

---

### B1. 非同期1対1対戦 ✅ 実装済み（`leap-v100-friend-battles`）

- 実装メモ: `js/friend-battles.js`（`LeapFriendBattles`）が問題ID選定・期限・勝敗計算・挑戦/断り可否を担当。フレンド画面の「⚔️ 対戦」タブから作成（10問・通常4択・同じ問題を同じ順番）してそのまま自分が挑戦し、相手は「挑戦する」で同じセットに挑戦する。結果は RPC `submit_friend_battle_result` で1人1回だけ記録し、両者そろったら正解数→同点は時間で勝敗を確定する。直接 UPDATE は RLS で禁止。勝敗確定後の報酬（勝利 🪙100 Coin + ✨50 EXP / 引き分け 🪙50 Coin + ✨25 EXP）は RPC `claim_friend_battle_reward` が1人1回だけ付与する（`rewarded_challenger` / `rewarded_opponent`）。移行SQLは `supabase/migration_friend_battles.sql`。

- 新テーブル `friend_battles`:
  - `id`, `challenger_id`, `opponent_id`, `question_ids int[]`, `subject`, `range_label`, `status`（pending/accepted/completed/expired/declined）, `challenger_score`, `challenger_elapsed`, `opponent_score`, `opponent_elapsed`, `winner_id`, `created_at`, `expires_at`（7日）
- フロー: 挑戦者が出題範囲を選択 → 10問セット生成 → 保存 → 相手に通知 → 相手が挑戦 → 結果比較 → 勝敗表示
- リベンジ導線: 敗者が「リベンジ」で同じ範囲で再戦

---

### B2. リアルタイム対戦 ✅ 実装済み（`leap-v106-realtime-battle`、`leap-v110` で範囲・問題数・同点表示を改善・SQL適用済み）

- Supabase Realtime チャンネル `battle:<room_id>` を使用
- ルーム作成 → 招待 → 同時出題 → 回答送信 → 結果集計
- 実装メモ: `battle_rooms` に10問セットと状態を保存し、RPC（security definer）で作成・参加・開始・結果送信・キャンセルを行う。対戦タブの「🔴 リアルタイム対戦（β）」からルームを作成して `?battle=<room_id>` の招待リンクを送る。ホストが開始すると3秒後に両者が同じ10問を同時に解き、結果は結果画面と対戦タブに表示する。Realtime は broadcast と `postgres_changes` の両方を購読する。ルーム作成時に範囲（全体／Part・章）と問題数（5〜30問）を選択でき、同点は短い時間で勝敗を決めて結果に表示する。中断時は途中結果を送信し、ページ離脱時はkeepalive送信を試み、表示中は5秒ごとに状態を再取得する。

---

### B3. 週間対戦リーグ ✅ 実装済み（`leap-v104-weekly-battle-league`）

B1 の週次集計。フレンド間の勝ち点（勝=3/引分=1/負=0）で週間順位。

- 実装メモ: `js/friend-battles.js` の `weeklyLeague` が今週（月曜 00:00〜来週月曜未満）の `completed` 対戦だけを集計。同点は勝数→引分数→敗数→自分優先で並べる。対戦タブ上部の `#social-battle-league` に表示。

---

### B4. 通算戦績・因縁表示 ✅ 実装済み（`leap-v102-friend-battle-record`）

`friend_battles` から `user_id` ペアごとに勝敗・勝率・連勝を集計。フレンド詳細モーダルに「対戦戦績: 3勝2敗（勝率60%）」を表示。

- 実装メモ: `LeapFriendBattles.headToHead()` が確定済み対戦だけを時系列で集計する。勝率は引き分けを除いて計算し、現在の連勝/連敗（引き分けでリセット）も表示する。

---

### B5. 挑戦状の拡張（結果返送付き）✅ 実装済み（`leap-v103-friend-challenge`）

既存の共有URL（一方向）を「フレンド限定・結果返送付き」に格上げ。送信時に `friend_battles` を作成し、受信側が同じ問題で挑戦 → 結果が送信者に返る。非ログイン時は従来のURL共有にフォールバック。

- 実装メモ: ログイン中の通常クイズ共有時に `sendResultShare()` が宛先フレンドごとに `friend_battles` を作成し、送信者の結果を RPC で登録する。共有エントリの `battleByUser` を受信側が読み、「📥 共有」の「同じ問題で対戦する」から `startFriendBattle()` で挑戦する。未ログイン時は `shareResult('copy')` にフォールバック。

---

### B8. チーム対抗戦 ✅ 実装済み（`leap-v109-phase4-team-worker-split`・要SQL適用）

- `friend_teams` + `friend_team_members` テーブル（`supabase/migration_friend_teams.sql`）
- 3人1組の合計スコア（メンバーの今週EXP合計）で競う
- 実装メモ: `js/team-battle.js`（`LeapTeamBattle`）が正規化・週間順位・参加可否・空き枠を担当。1人1チーム・最大3人、オーナーが退出すると解散。直接アクセス不可のRLS＋security definer RPC `create_friend_team` / `join_friend_team` / `leave_friend_team` / `get_team_leaderboard`。対戦タブの `#social-battle-team` に作成・招待コード参加・退出/解散・週間ランキングを表示。

---

### ⑪ index.html の残存インラインJS分割（Phase 2完了）✅ 実装済み

分割した4ファイル（`index.html` からこの順で読み込む）:

1. **`js/user-state.js`**: `userData` 定義・初期化・マイグレーション、レベル・EXP計算、ホーム画面描画、学習データ管理
2. **`js/games-affix.js`**: 語源ラッシュ・接辞神経衰弱・リーダー/読解ビュー
3. **`js/home-view.js`**: 苦手単語・結果共有・設定・コミュニティ・バックアップ・各種モーダル制御
4. **`js/app-init.js`**: TTS処理・ダークモード切替・PWA更新監視・アップデート情報・DOMContentLoaded初期化

---

### ⑫ Web Worker による模試採点の非同期化 ✅ 実装済み

- 実装メモ: `js/mock-worker.js` が `importScripts("./mock-score.js")` で推定式を再利用し、`CALCULATE_ABILITY` を受けて `ABILITY_RESULT` を返す。`js/mock-exam.js` は成績表描画時にモデル未計算なら Worker へ依頼し、計算中は「📊 能力値を多次元解析中...」のスケルトンを表示する。Worker非対応・エラー・2.5秒タイムアウト時は同期版 `LeapMockScore.estimateAbility` に戻す。
- **Workerファイル**: `js/mock-worker.js`
- **メッセージ**:
  ```js
  // メイン → Worker
  worker.postMessage({ type: "CALCULATE_ABILITY", answers, questionLevels, userGrade });
  // Worker → メイン
  worker.onmessage = e => { const { theta, posteriorSd, deviation, tierJudgments } = e.data; };
  ```
- **UX**: 計算中に「📊 能力値を多次元解析中...」スケルトンUI
- **フォールバック**: Worker非対応・エラー時は同期版 `LeapMockScore.estimateAbility` を使用

---

## 4. データ構造・スキーマ変更一覧

### 4.1 localStorage キー拡張

| キー | 型 | 用途 |
|---|---|---|
| `LEAP_TTS_SPEED_V1` | number | 音声再生速度（0.8/1.0/1.2/1.5） ✅ 実装済み |
| `LEAP_QUIZ_STYLE_V1` | string | `ja_to_en`・`chunk` を追加（Phase 2） |
| `LEAP_QUIZ_USER_DATA_V3` | object | `userData` の内部拡張（下記） |

### 4.2 `userData` オブジェクト拡張フィールド

```js
{
  streakFreezeCount: 1,         // ⑥ ストリーク・フリーズ（最大2） ✅
  quests: {                      // ⑦ クエスト進捗
    daily: [ ... ],
    dailyDate: "2026-11-29",
    weekly: [ ... ],
    weeklyStart: "2026-11-24"
  },
  weekly: {                      // R1 週間ランキング用
    weekKey: "2026-W48",
    exp: 0,
    correct: 0
  },
  sm2Data: {                     // ③ SM-2アルゴリズム用
    "1": { ef: 2.5, interval: 3, lastReviewed: "2026-11-28", repetitions: 2 }
  }
}
```

### 4.3 Supabase スキーマ拡張（Phase 1〜3）

```sql
-- Phase 1: 週間集計（R1）
alter table public.user_progress
  add column if not exists weekly_exp int not null default 0,
  add column if not exists weekly_correct int not null default 0,
  add column if not exists week_key text;

-- Phase 1: 対戦（B1/B4/B5）
create table if not exists public.friend_battles (
  id uuid primary key default gen_random_uuid(),
  challenger_id uuid not null references public.profiles(id) on delete cascade,
  opponent_id uuid not null references public.profiles(id) on delete cascade,
  subject text not null default 'leap',
  range_label text,
  question_ids int[] not null,
  status text not null default 'pending'
    check (status in ('pending','accepted','completed','expired','declined')),
  challenger_score int, challenger_elapsed int, challenger_at timestamptz,
  opponent_score int, opponent_elapsed int, opponent_at timestamptz,
  winner_id uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days')
);
-- RLS: 当事者のみ SELECT/UPDATE。INSERT は challenger 本人。

-- Phase 1: 共同目標（S3）
create table if not exists public.friend_goals (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.profiles(id) on delete cascade,
  partner_id uuid not null references public.profiles(id) on delete cascade,
  target_type text not null check (target_type in ('questions','correct','streak')),
  target_value int not null,
  progress_creator int not null default 0,
  progress_partner int not null default 0,
  status text not null default 'active'
    check (status in ('active','completed','expired','cancelled')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days')
);

-- Phase 2: リーダーボード RPC（R2/R3）
-- create or replace function public.get_leaderboard(p_period text, p_scope text, p_limit int) ...

-- Phase 3: シーズン（R4）
create table if not exists public.rank_seasons (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  start_at timestamptz not null,
  end_at timestamptz not null,
  created_at timestamptz not null default now()
);
```

---

## 5. プライバシー・公平性

- 詳細ログ非公開（`share_detailed_logs = false`）時は苦手単語・履歴・カレンダーをロック表示。集計率・バッジ・順位のみ公開
- 全体ランキング（R2）はオプトイン or フレンドコード公開ユーザーのみ。メール・UID は返さない
- 週間値は端末側の自己申告。厳密な公平性より「ゆるい競争」として割り切り、不正が疑われる場合は管理者が `user_progress` を確認
- 対戦の問題セットは挑戦者側で生成し、サーバーに保存。相手は同じ `question_ids` で挑戦

---

## 6. リリース手順・品質チェック

### 鉄則（詳細は `docs/鉄則.md`）

1. **ファイル編集後は必ず `SERVICE.md` と `updates_data.js` に追記**（利用者向け変更の場合）
2. **数値・保存キーを変えたら `SERVICE.md` 本文も直す**
3. **配信ファイルを触ったら `APP_VER` と `CACHE` を両方上げる**
4. **新規ファイルは `sw.js` の `ASSETS` に追加**
5. **JS 変更後は `node --check` を実行**、テストが対応していれば `node tests/*.test.js` も

### 完了チェック（毎回）

- [ ] `SERVICE.md` §更新履歴 に日付と変更内容を追記
- [ ] `SERVICE.md` 本文の数値・保存キー・画面一覧を最新に
- [ ] 配信ファイルを触ったなら `APP_VER` と `CACHE` を両方上げた
- [ ] 新規ファイルを `sw.js` の `ASSETS` に追加した
- [ ] `node --check` / 該当テストを実行し結果を確認

---

## 7. 未選択機能（将来候補）

以下は選定外だが、必要になったら本計画書のフェーズに追記して組み込む。

- S1 スタンプ
- S4 ギフト
- S5 招待キャンペーン
- S6 メッセージ
- S7 達成通知
- A2 苦手単語対策セット
- B6 ハンデ戦
- B7 苦手単語ぶつけ合い

---

## 更新履歴

| 日付 | 内容 |
|---|---|
| 2026-12-18 | 未実装だった B8（チーム対抗戦）・⑫（模試採点のWeb Worker化）・⑪（index.htmlのインラインJS分割）を実装済みに更新。B8は要SQL適用（`supabase/migration_friend_teams.sql`）。`leap-v109-phase4-team-worker-split` / `leap-v133` |
| 2026-12-05 | Phase 2 の R2/R3（全国・Part別ランキング）を実装済みに更新。`profiles.quick_stats` に exp/週間EXP/月間EXP/Part別正誤を追加し、security definer の `get_leaderboard()` で順位付け。`leap-v88-leaderboard` / `leap-v112`。**既存プロジェクトは `supabase/migration_leaderboard.sql` の実行が必要** |
| 2026-12-05 | Phase 2 の ①（チャンク特化クイズ）を実装済みに更新。`chunks_data.js`（455語・642パターン）＋`js/chunk-quiz.js`＋`chunk` スタイル。`leap-v85-chunk-quiz` / `leap-v108` |
| 2026-12-05 | Phase 3 の ⑨（ワンタップ誤字脱字報告）を実装済みに更新。単語詳細・本誌ビュー・結果の間違い一覧に 🚩 を置き、種別＋コメントを `submit_feedback`（`category=bug`・`page=word:<id>`・`subject=content:<種別>`）で送る。DB スキーマ変更なし。`js/content-report.js`・`tests/content-report.test.js`・`leap-v84-content-report` / `leap-v107` |
| 2026-12-04 | 直近8要望の総合計画 `docs/総合計画_2026-12.md` を追加（実装は未着手）。判定・集計を `js/word-status.js` に一元化する方針を提示 |
| 2026-12-03 | Phase 2 の ②（和→英4択）を実装済みに更新（`ja_to_en` スタイル・`#quiz-ja-box`・`wordStats[id].jaToEnStats`・`leap-v76-ja-to-en`）。DBスキーマ変更なし |
| 2026-12-03 | Phase 2 の ⑦（デイリー＆ウィークリークエスト）を実装済みに更新（`js/quests.js`・`userData.quests` / `quizLog`・`LEAP_QUEST_ALL_DONE_V1`・`leap-v75-quests`）。DBスキーマ変更なし。クエスト全達成の紙吹雪（⑧の残り）も対応済み |
| 2026-12-01 | Phase 1 の R6（月間MVP・称賛）を実装済みに更新（期間タブ・`topEntry`・`friend_praises`・`leap-v73-monthly-mvp`）。称賛は `supabase/migration_friend_praises.sql` の適用が必要（未適用でもランキング・MVPは動作） |
| 2026-12-01 | Phase 1 の R1（フレンド内週間ランキング）を実装済みに更新（`js/weekly-ranking.js`・`userData.expLog`・`leap-v72-weekly-ranking`）。DBスキーマは変更せず、同期済み `user_progress.user_data` から週次集計するため `weekly_exp` 列は不要とした |
| 2026-12-01 | Phase 1 の ③（SM-2）を実装済みに更新（`js/sm2.js`・`userData.sm2Data`・`LeapCloudMerge.mergeSM2`・`leap-v71-sm2`）。卒業条件は「次回間隔20日以上」で旧ステージ4クリア相当。クエスト（⑦）や週間ランキング（R1）は未着手 |
| 2026-12-01 | Phase 0 の 0（フレンドタブのハブ化）を実装済みに更新（`screen-friends`・`openFriends()`・`leap-v70-friends-hub`）。🏆順位／⚔️対戦タブは準備中表示で器だけ用意（R1/B1 で実装） |
| 2026-12-01 | Phase 0 の ⑧（紙吹雪・コンボ音程・演出 ON/OFF）を実装済みに更新（`js/effects.js`・`LEAP_MOTION_V1`・`leap-v69-motion-fx`）。クエスト全達成の紙吹雪は ⑦ 実装後に回す |
| 2026-11-29 | `FRIEND_FEATURES_PLAN.md`（フレンド機能拡張総合計画書）を本書に統合。Phase 0〜3 の実装済み状態（⑤⑥音声速度・フリーズ・フレンド比較3機能）を反映 |
| 2026-11-28 | 旧 `ROADMAP_FEATURE_EXPANSION.md` として作成（12大テーマ計画書） |
