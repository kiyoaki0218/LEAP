# フレンド機能拡張 総合計画書

作成日: 2026-11-29  
対象: LEAP 4択英単語クイズ（静的Webアプリ + 任意 Supabase）  
選定方針: ユーザーが選んだ機能 ID のみを対象。実装コストが小さいものから着手する。

---

## 0. 選定された機能一覧

| カテゴリ | ID | 機能名 |
|---|---|---|
| 基盤 | 0 | フレンドタブ（フレンド機能総括ハブ） |
| ランキング | R1 | フレンド内ランキング（週間EXP/正解数） |
| ランキング | R2 | 全ユーザーランキング |
| ランキング | R3 | 学科・Part別ランキング |
| ランキング | R4 | シーズン制・階級 |
| ランキング | R5 | フレンド平均との比較 |
| ランキング | R6 | 月間MVP・称賛 |
| 対戦 | B1 | 非同期1対1対戦 |
| 対戦 | B2 | リアルタイム対戦 |
| 対戦 | B3 | 週間対戦リーグ |
| 対戦 | B4 | 通算戦績・因縁表示 |
| 対戦 | B5 | 挑戦状の拡張（結果返送付き） |
| 対戦 | B8 | チーム対抗戦 |
| ソーシャル | S2 | 学習中ステータス |
| ソーシャル | S3 | 相互目標（共同クエスト） |
| 比較 | A1 | レーダーチャート比較 |
| 比較 | A3 | 学習カレンダー比較 |

未選択（将来候補）: S1スタンプ、S4ギフト、S5招待キャンペーン、S6メッセージ、S7達成通知、A2苦手単語対策セット、B6ハンデ戦、B7苦手単語ぶつけ合い。

---

## 1. 実装コスト順ロードマップ

### Phase 0 — 既存データのみ（DB変更なし）【最小コスト・着手済み】

- 0 フレンドタブの骨格（既存 `screen-social` を分割し、フレンド機能のハブ化）
- R5 フレンド平均との比較（`quick_stats` から算出）
- S2 学習中ステータス（`quick_stats.updatedAt` の相対表示）
- A1 レーダーチャート比較（friend detail 内、Canvas描画）
- A3 学習カレンダー比較（直近7日の `dailyLog` を並べて棒グラフ）

### Phase 1 — 小規模DB追加（新テーブル/RPC）【低〜中コスト】

- R1 フレンド内ランキング（週間EXP/正解数）— `user_progress` に `weekly_exp` / `weekly_correct` / `week_key` を追加、または `userData.weekly` ブロック
- R6 月間MVP・称賛 — Phase 0 の R5 + 月次集計
- S3 相互目標 — `friend_goals` テーブル
- B1 非同期1対1対戦 — `friend_battles` テーブル（問題ID配列・双方スコア・状態・期限）
- B4 通算戦績 — B1 の集計ビュー
- B5 挑戦状の拡張 — 既存 `sharedResults` を「結果返送付き」に格上げ（B1 と共通テーブル）

### Phase 2 — 中規模【中コスト】

- R2 全ユーザーランキング — `security definer` RPC `get_leaderboard(period, scope, limit)` ＋公開範囲の決定
- R3 学科・Part別ランキング — R2 の部門別クエリ
- B3 週間対戦リーグ — B1 の週次集計
- S4 ギフト — `friend_gifts` テーブル＋在庫/レート制限

### Phase 3 — 大規模【高コスト】

- R4 シーズン制・階級 — シーズン管理テーブル＋昇降格ロジック＋報酬配布
- B2 リアルタイム対戦 — Supabase Realtime ルーム＋切断復帰＋同時出題同期
- B8 チーム対抗戦 — チーム編成テーブル＋合計集計

---

## 2. 各機能の詳細仕様

### 0. フレンドタブ（ハブ）

- 新画面 `screen-friends` を追加。`screen-social` は「アカウント・同期・公開範囲」に役割を絞る。
- ハブ構成: 自分のアバター/称号/Lv/フレンドコード＋招待ボタン、通知バッジ集約（申請・共有・対戦・スタンプ）、クイック入口（👥フレンド / 📨申請 / 🏆ランキング / ⚔️対戦 / 📥共有 / 🎁ギフト）。
- 既存の `openFriendDetail` / `switchSocialTab` を再利用し、重複実装を避ける。
- 未ログイン時はログイン導線＋ローカルプレビュー（フレンド平均の代わりに自分のみ表示）。

### R5. フレンド平均との比較

- フレンドの `quick_stats` から平均 level / masterRate / accuracy / streak を算出。
- フレンド一覧上部にサマリカード: 「あなた vs フレンド平均」を4指標で並列表示、差分を色付きで表示。
- フレンド詳細モーダルにも「このフレンド vs あなた」の比較行を追加。
- データ: 既存 `cloudState.friends` と `userData` のみ。DB変更なし。

### S2. 学習中ステータス

- `quick_stats.updatedAt` を利用し、フレンドカードに「🟢 5分以内に同期」「🟡 1時間以内」「⚪ X日前」を表示。
- しきい値: 5分以内=オンライン、1時間以内=最近、それ以上=最終同期日時。
- プライバシー: 公開範囲設定（`share_detailed_logs`）に従う。詳細ログ非公開時は「最終同期」のみ表示。

### A1. レーダーチャート比較

- friend detail モーダルに Canvas でレーダーを描画。
- 5軸: 正答率 / マスター率 / 実績解放率 / コレクション率 / 最大コンボ（正規化）。
- 自分（ローカル `userData`）とフレンド（`progress.user_data`）を2色で重ねる。
- 詳細ログ非公開時はフレンド側を「集計のみ」で描画（軸を masterRate/accuracy/achievements に限定）。

### A3. 学習カレンダー比較

- 直近7日の `dailyLog` を自分とフレンドで並べた棒グラフ（2色）。
- 合計・最大日の表示、連続学習日数の差分。
- 詳細ログ非公開時はフレンド側を非表示（ロック表示）。

### R1. フレンド内ランキング（週間）

- 集計サイクル: 毎週月曜 04:00 JST リセット。`week_key`（例 `2026-W48`）で判定。
- 指標: 週間獲得EXP（`weekly_exp`）と週間正解数（`weekly_correct`）。
- データ設計: `userData` に `weekly: { weekKey, exp, correct }` を追加し、クイズ完走時に加算。週が変わったらリセット。クラウド同期時に `user_progress` へ保存。
- UI: フレンドタブに「🏆 週間ランキング」タブ。1〜3位に金銀銅アイコン。👏スタンプは Phase 1 以降（S1 未選択のため任意）。
- 公平性: 端末側の自己申告になるため「ゆるい競争」として割り切る。サーバー側集計は R2 の RPC と統合検討。

### R2. 全ユーザーランキング

- `security definer` RPC `get_leaderboard(p_period text, p_scope text, p_limit int)` を追加。
- period: `weekly` / `alltime` / `monthly`。scope: `global` / `leap` / `kobun` / `part1..5`。
- 返却: 順位、表示名、称号、アバター、指標値、自分の順位。メール・UID は返さない。
- プライバシー: オプトイン（`profiles.leaderboard_opt_in` デフォルト false）を検討。またはフレンドコード公開ユーザーのみ。
- ランキング画面はページング（50件ずつ）。

### R3. 学科・Part別ランキング

- R2 の `scope` パラメータで実現。UI はタブ切替。
- Part 別は `wordStats` の Part 集計から算出（サーバー側で `user_progress.user_data` を集計する RPC）。

### R4. シーズン制・階級

- シーズン期間（四半期 or 月）を `rank_seasons` テーブルで管理。
- 階級: ブロンズ/シルバー/ゴールド/プラチナ/マスター（週間 EXP 上位%で決定）。
- シーズン終了時に上位者へ限定称号を配布（`userData.purchasedPrefixes` へ追加）。
- 昇降格は次シーズン開始時に計算。

### R6. 月間MVP・称賛

- 月末にフレンド内（および全体）の週間 EXP 最上位を MVP として記録。
- `friend_mvp_history` に月・ユーザー・指標を保存。
- フレンド詳細・ホームに「今月のMVP」バッジ表示。

### B1. 非同期1対1対戦

- 新テーブル `friend_battles`:
  - `id`, `challenger_id`, `opponent_id`, `question_ids int[]`, `subject`, `range_label`, `status` (pending/accepted/completed/expired), `challenger_score`, `challenger_elapsed`, `opponent_score`, `opponent_elapsed`, `winner_id`, `created_at`, `expires_at` (7日)。
- フロー: 挑戦者が出題範囲を選択 → 10問セット生成 → 保存 → 相手に通知（共有タブに表示） → 相手が挑戦 → 結果比較 → 勝敗表示。
- 通知: 既存の `sharedResults` と同様にフレンドタブのバッジで未読管理。
- リベンジ導線: 敗者が「リベンジ」で同じ範囲で再戦。

### B4. 通算戦績

- `friend_battles` から `user_id` ペアごとに勝敗・勝率・連勝を集計。
- フレンド詳細モーダルに「対戦戦績: 3勝2敗（勝率60%）」を表示。
- ホームに「リベンジ待ち」バッジ。

### B5. 挑戦状の拡張

- 既存の共有URL（一方向）を「フレンド限定・結果返送付き」に格上げ。
- 送信時に `friend_battles` を作成し、受信側が同じ問題で挑戦 → 結果が送信者に返る。
- 非ログイン時は従来の URL 共有にフォールバック。

### B2. リアルタイム対戦

- Supabase Realtime のチャンネル `battle:<room_id>` を使用。
- ルーム作成 → 招待 → 双方が入室 → 同時出題 → 回答送信 → 結果集計。
- 切断復帰: 再接続時に最新状態を取得してレジューム。
- 工数大。B1 完成後に着手。

### B3. 週間対戦リーグ

- B1 の週次集計。フレンド間の勝ち点（勝=3、引分=1、負=0）で週間順位。
- 週明けに順位確定・表示。

### B8. チーム対抗戦

- `friend_teams` + `friend_team_members` テーブル。
- 3人1組の合計スコアで競う。フレンドを招待してチーム編成。
- 工数大。

### S2. 学習中ステータス

- `quick_stats.updatedAt` を使用。しきい値: 5分以内=🟢オンライン、1時間以内=🟡最近、それ以上=⚪最終同期日時。
- プライバシー: 詳細ログ非公開時は「最終同期」のみ表示。

### S3. 相互目標（共同クエスト）

- `friend_goals`: `id`, `creator_id`, `partner_id`, `target_type` (questions/correct/streak), `target_value`, `progress_creator`, `progress_partner`, `status`, `expires_at`。
- フレンドタブに「🎯 共同目標」カード。達成で双方にコイン付与。
- 進捗はクイズ完走時に加算。

### A1. レーダーチャート比較

- friend detail モーダルに Canvas でレーダーを描画。
- 5軸: 正答率 / マスター率 / 実績解放率 / コレクション率 / 最大コンボ（正規化）。
- 自分（ローカル `userData`）とフレンド（`progress.user_data`）を2色で重ねる。
- 詳細ログ非公開時はフレンド側を集計軸のみで描画。

### A3. 学習カレンダー比較

- 直近7日の `dailyLog` を自分とフレンドで並べた棒グラフ（2色）。
- 合計・最大日の表示、連続学習日数の差分。
- 詳細ログ非公開時はフレンド側を非表示（ロック表示）。

---

## 3. DBスキーマ追加案（Phase 1〜3）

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
  status text not null default 'pending' check (status in ('pending','accepted','completed','expired','declined')),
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
  status text not null default 'active' check (status in ('active','completed','expired','cancelled')),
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

## 4. プライバシー・公平性

- 詳細ログ非公開（`share_detailed_logs = false`）時は、苦手単語・履歴・カレンダーをロック表示。集計率・バッジ・順位のみ公開。
- 全体ランキング（R2）はオプトイン or フレンドコード公開ユーザーのみ。メール・UID は返さない。
- 週間値は端末側の自己申告。厳密な公平性より「ゆるい競争」として割り切り、不正が疑われる場合は管理者が `user_progress` を確認。
- 対戦の問題セットは挑戦者側で生成し、サーバーに保存。相手は同じ `question_ids` で挑戦。

---

## 5. 実装順序とマイルストーン

1. **M0（今回）**: Phase 0 の R5 / S2 / A1 / A3 + フレンドタブの骨格を実装。DB変更なし。
2. **M1**: Phase 1 の R1 + B1 + B4 + B5 を実装。スキーマ追加と RPC を `supabase/schema.sql` に追記。
3. **M2**: Phase 2 の R2 + R3 + S3 + B3 を実装。
4. **M3**: Phase 3 の R4 + B2 + B8 を実装。

各マイルストーン完了時に `SERVICE.md` §16 と `updates_data.js` に追記、`APP_VER` / `CACHE` を更新（鉄則 1〜3）。

---

## 6. 鉄則チェック（実装時）

- ファイル編集後は `SERVICE.md` 更新履歴 + `updates_data.js` に追記。
- 配信ファイル変更時は `APP_VER` と `CACHE` を両方上げる。
- 新規ファイルは `sw.js` の `ASSETS` に追加。
- localStorage キーは `LEAP_` 接頭辞、既存キーの意味は変えない。
- JS 変更後は `node --check` を実行。

---

## 7. 未選択機能（将来）

S1 スタンプ、S4 ギフト、S5 招待キャンペーン、S6 メッセージ、S7 達成通知、A2 苦手単語対策セット、B6 ハンデ戦、B7 苦手単語ぶつけ合い。必要になったら本計画書に追記して Phase に組み込む。