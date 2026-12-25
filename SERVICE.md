# LEAP 4択英単語クイズ — サービス全体仕様書

> このファイルは、このサービス（リポジトリ）の**唯一の全体像ドキュメント**です。
> コードを読まなくても「何のサービスで、どんな機能・データ・保存形式があり、どう動くか」が分かるように書いています。
> AI にこのファイルを渡せば、サービス概要の把握・改修方針の検討・データ追加の手順ができることを想定しています。
>
> **更新ルール（重要）**
> 1. 機能追加・仕様変更・データ追加・不具合修正を行ったら、**同じコミット内でこのファイルを更新**する。
> 2. 必ず末尾の「更新履歴」に日付・変更内容を追記する。
> 3. 数値（収録語数・実績数・ショップ点数など）や保存キーを変えた場合は、本文中の該当箇所も直す。
> 4. このルールは `AGENTS.md` にも記載している。
> 5. 開発の鉄則（更新情報への追記・`APP_VER`/`CACHE`・検証手順など）は `docs/鉄則.md` にまとめている。

最終更新: 2026-12-25

---

## 0. 30秒サマリ（AI向け）

- **何か**: 大学受験英単語帳「LEAP」の 4択クイズ × ゲーム要素の学習 PWA。加えて「裏世界」ゾーンで古文単語クイズも遊べる。
- **構成**: ビルド不要の**静的サイト**。`index.html` に HTML（マークアップ）を持ち、ユーザー状態・ホーム・ゲーム・初期化のアプリ本体 JS は `js/user-state.js` / `js/home-view.js` / `js/games-affix.js` / `js/app-init.js` に分割済み。基盤 JS は `js/core.js`、全国一斉模試は `js/mock-exam.js`、クラウド同期・フレンドは `js/cloud-sync.js`、出題エンジン（範囲選択・採点・タイマー・到達度テスト・デイリーチャレンジ）は `js/quiz-engine.js`、辞典・実績・ショップは `js/ui-stats-dict.js`、アプリ固有 CSS は `assets/css/app.css`（いずれも外部ファイル）、データは `*_data.js` の JS 定数。
- **バックエンドは任意**: 基本は **localStorage** のみでオフライン動作。`supabase_config.js` に URL / anon key を設定すると **Supabase**（Auth / Postgres / RLS）によるクラウド同期・相互フレンド・お知らせ・意見箱が有効になる。未設定なら従来どおりローカルのみで正常動作する（お知らせは非表示、意見箱は文面コピーのみ）。
- **収録**: 英単語 2,300 語（Part 1〜5）／例文・単語詳細 2,300 語分・例文クイズ 2,000 語分／参考資料 5 章／接辞 32 グループ・132 語根／古文単語 330 語（5 章・全語収録）・古文詳細 330 語分（例文 698 件）。
- **主な遊び**: 通常4択・例文穴埋め・リスニング4択・スペル入力・和英4択（日本語→英単語）・チャンク穴埋め（コロケーション）・60秒スプリント・サドンデス、到達度テスト（50問・25分・S〜D判定）、**全国一斉模試（日時指定の時間割制・ハイブリッド偏差値・志望校判定）**、デイリーチャレンジ、忘却曲線の苦手復習、学習カレンダー/Part別マスター率の振り返り、コイン/EXP/レベル、称号・フレーム・アバター、実績 118 種（進捗バー・「あと少しで解除」付き）、共有URL（挑戦状）、任意ログインによるクラウド同期・相互フレンドの詳細ステータス閲覧。運営向けに **お知らせ**（ホーム表示）と **意見箱**（匿名可）、管理者用の `admin.html`（模試管理・新規模試作成・過去成績集約・お知らせ CRUD・意見トリアージ）を持つ。
- **ホスティング**: 静的ホスティング（Vercel 想定）。Web Push の送信は Vercel の関数 `api/push/send.js`。1 分ごとの呼び出しは外部の cron-job.org が行う（Vercel の cron は Hobby プランで 1 日 1 回までなので使わない）。`.vercel/` は gitignore。
- **主要ファイル**: `index.html`（アプリ本体）、`js/core.js`（称号・ゾーン・画面遷移の基盤）、`js/mock-exam.js`（全国一斉模試）、`js/mock-worker.js`（模試の能力値推定Worker）、`js/cloud-sync.js`（Supabase 認証・クラウド同期・フレンド）、`js/quiz-engine.js`（出題エンジン・到達度テスト・タイマー）、`js/quiz-resume.js`（つづきからの保存データ）、`js/cloud-merge.js`（苦手単語・克服記録のクラウド統合）、`js/content-report.js`（データの誤り報告の本文組み立て）、`js/chunk-quiz.js`（チャンク問題の生成・選択肢）、`js/summary-quiz.js`（まとめ問題の保存・優先度付き一覧）、`js/team-battle.js`（チーム対抗戦の純粋ロジック）、`js/realtime-battle.js`（リアルタイム対戦の純粋ロジック）、`js/leaderboard.js`（全国ランキング用の公開集計）、`js/effects.js`（紙吹雪・演出 ON/OFF・コンボ効果音の音程）、`tests/`（`resume` / `cloud-merge` / `effects` などの単体テスト）、`js/ui-stats-dict.js`（辞典・単語詳細・参考資料・実績・ショップ）、`js/classic-mode.js`（初期版UI＝クラシック表示モード）、`assets/css/app.css`（アプリ固有 CSS）、`admin.html` ＋ `js/admin.js`（管理者ダッシュボード）、`supabase_config.js`（Supabase 公開設定の共有）、`words_data.js`、`examples_data.js`、`chunks_data.js`（頻出コラムから生成したチャンク）、`reference_data.js`、`affix_data.js`、`mock_schools_data.js`（模試の志望校マスタ）、`difficulty_data.js`（Part別の難易度）、`updates_data.js`（アプリ内の更新履歴）、`kobun/kobun_words_data.js`、`kobun/kobun_details_data.js`、`sw.js`、`manifest.json`、`supabase/schema.sql`（DB/RLS・模試集計RPC・意見箱RPC）、`supabase/migration_leaderboard.sql`（全国ランキングRPC `get_leaderboard`）、`supabase/migration_rank_seasons.sql`（シーズン制・階級RPC）、`supabase/migration_realtime_battles.sql`（リアルタイム対戦のルームRPC）、`supabase/admin_roles.sql`（管理者の一覧・付与・解除RPC）、`supabase/migration_mock_public.sql`（模試の公開スケジュールRPC）、`LEAP単語データ/`・`古文単語データ/`（元データ）、`patches/`（データ生成・一括改修スクリプト）。

---

## 1. サービス概要

| 項目 | 内容 |
|---|---|
| 名称 | LEAP 4択英単語クイズ（PWA 名: LEAP Quiz） |
| 目的 | 大学受験用英単語帳「LEAP」の語義を、4択クイズで素早く・反復して覚える |
| 対象 | 高校生・受験生（スマホ利用が主。ホーム画面に追加してアプリ風に使う） |
| 言語 | UI は日本語。学習対象は英単語（＋古文単語） |
| 課金 | なし。コインは学習で貯まるゲーム内通貨のみ |
| アカウント | 任意（Google OAuth / Supabase）。未ログインでも全機能をプレイ可能 |
| 端末間同期 | ログイン時のみ Supabase 経由で同期（未ログインは localStorage のみ） |
| フレンド | ログイン時のみ。フレンドコード検索 → 申請 → 承認で相互フレンド成立 |
| オフライン | Service Worker により、初回読み込み後はオフライン起動可（Supabase 通信は対象外） |
| 公開 | 静的ファイル一式をそのまま配信（ビルド工程なし） |

### コンセプト

「SIMPLE & SPEEDY」。1問あたりの操作を極力少なくし、正解テンポを保ったまま反復量を稼ぐ。
ゲーム的な報酬（コンボ、コイン、レベル、称号、実績）で継続を後押しする。

### 2つのゾーン（subject）

| key | 表示名 | 内容 | Part 定義 |
|---|---|---|---|
| `leap` | LEAP 英単語（表の世界） | 英単語 2,300 語 | Part 1〜5（ID 1〜2300） |
| `kobun` | 🌌 裏世界（古文単語） | 古文単語 330 語（1〜5章・全章収録済み） | Part 101〜105（ID 10001〜10330） |

- ゾーンはホーム画面上部のトグルで切替。選択は `LEAP_SUBJECT_V1` に保存。
- **進捗データは共通の `userData` に入るが、単語 ID 空間を分けている**（英単語 1〜2300 / 古文 10001〜）ため、学習履歴・苦手・辞典・実績が混ざらない。
- 古文ゾーンで使える出題スタイルは「通常4択」と「📝 例文（古典の例文の空所補充）」の2つ。読み上げは日本語（`ja-JP`）。
- 古文の追加構想・設計メモは `docs/古文単語330_追加構想.md`（5章330語。2026-12-05 に No.1〜330 の全330語が揃った）。

---

## 2. 技術構成

| 層 | 採用技術 | 備考 |
|---|---|---|
| マークアップ | 単一 `index.html` | 画面（section）＋モーダル。アプリ本体 JS（`js/user-state.js` / `js/games-affix.js` / `js/home-view.js` / `js/app-init.js`）と基盤 JS・CSS は外部ファイル |
| スタイル | Tailwind CSS（CDN: `cdn.tailwindcss.com`）＋ `assets/css/app.css` | 旧インライン `<style>` を分離（結果カード画像の専用スタイルもここ）。ダークモードは `html.dark` / `data-theme="dark"` の CSS 上書き |
| フォント | Google Fonts（Inter / Noto Sans JP） | |
| 画像生成 | html2canvas 1.4.1（CDN） | 結果カードのスクリーンショット保存（`#result-share-card` を撮影） |
| 音声 | Web Speech API（`speechSynthesis`） | 英単語は `en-US`、古文は `ja-JP` |
| 永続化 | localStorage（＋任意で Supabase） | キー一覧は §11 |
| クラウド（任意） | Supabase JS v2（CDN） / Postgres / Auth / RLS | `supabase_config.js` が未設定なら初期化しない。anon / publishable key のみ使用（service_role は使わない） |
| 管理画面 | `admin.html` ＋ `js/admin.js`（別ページ・`noindex`） | Supabase Auth ＋ `admin_users` 許可リスト。`admin.html` と `js/admin.js` は SW のキャッシュ対象外（Network-First）。`js/admin.js` は `?v=` 付きで読み込む |
| オフライン | `sw.js`（Cache API） | キャッシュ名 `leap-v141`、Network-First。Supabase・認証コールバック・`admin.html`・`js/admin.js` は Network-Only |
| PWA | `manifest.json`、アイコン各種 | standalone 表示、theme `#059669` |
| ビルド | なし | `.js` データは `<script>` で直接読む |

### キャッシュ更新の仕組み

- `index.html` 冒頭の `APP_VER`（現在 `leap-v117-kobun-vertical`）が `localStorage.LEAP_APP_CACHE_VER` と違えば、全 Cache を削除。
- `sw.js` は `install` で `skipWaiting()`、`activate` で旧キャッシュ削除＋`clients.claim()`。
- 新しい Service Worker が `installed` になったときは**勝手にリロードせず**、画面下に「✨ 新しいバージョンがあります / 更新する」バナー（`#app-update-banner`、`showAppUpdateBanner` / `applyAppUpdate`）を出す。
- 取得は Network-First（HTML は常に最新、オフライン時のみキャッシュ）。
- **フロントを更新したら `sw.js` の `CACHE` 名と `index.html` の `APP_VER` を上げる**のが運用ルール。

### 画面（section）一覧

`SCREENS` 配列で管理し、`navigate(id)` で切替（ブラウザ戻る/進むにも対応）。

| id | 画面 | 役割 |
|---|---|---|
| `screen-home` | ホーム | ゾーン切替、お知らせ（模試のお知らせは模試ページへの直リンク付き）、次回模試バナー（開催中は残り時間）、はじめてガイド（学習履歴ゼロの人だけ）、クイズ／デイリーの主導線、**プレイヤーカード＋今日の目標リング**（`DAILY_GOAL_COUNT`=20問／日、`dailyLog` で進捗、達成でトースト。1枚に統合）、連続学習、苦手バナー、**常時表示の準メニュー**（3列のコンパクトタイル＝テスト［到達度テスト／全国模試］・学習記録・語源ラッシュ・コレクション［ショップ／実績］・フレンド、3列のツール＝辞典・ご意見・設定、その下にアップデート情報）、つづきからバナー（`LEAP_QUIZ_RESUME_V1`）、前回の到達度テストカード（`examHistory`）、**要約＋展開のカード**（今日のクエスト＝デイリー3件・ウィークリー3件・全達成で紙吹雪、志望校ロードマップ。既定は閉じ、開閉状態は `LEAP_HOME_LAYOUT_V1`）、最近の学習履歴 |
| `screen-select` | 出題範囲＆設定 | スタイル／ゲームモード／Part・カスタム範囲／出題数／学習状況フィルタ |
| `screen-quiz` | クイズ | 問題カード、4択、タイマー、コンボ、次へ |
| `screen-result` | 結果 | スコア、正答率、間違い一覧、共有・画像保存・再挑戦 |
| `screen-shop` | ショップ | 前称号／後称号／フレーム／アバターの購入・装着 |
| `screen-friends` | 👥 フレンド（ハブ） | 自分のカード（フレーム・アバター・称号・Lv・連続学習・フレンドコード＋コピー／招待／更新）、通知バッジ（申請＋未読共有）、5タブ（👥フレンド＝申請・🎯共同目標・一覧／📨申請／📥共有／🏆順位／⚔️対戦＝非同期1対1対戦の作成・挑戦・結果・リベンジ）。未ログイン時はローカルプレビュー（この端末の称号・Lv・連続日数・コイン）＋ログイン導線 |
| `screen-social` | ☁️ アカウント・同期 | Google ログイン、フレンドコード、公開範囲設定、表示名、手動同期（フレンドの申請・共有は `screen-friends` へ分離） |
| `screen-dictionary` | 単語辞典 | 検索・Part/ID範囲/学習状況フィルタ・ページ送り・単語詳細・本誌ビュー（見開き） |
| `screen-reference` | 参考資料 | 語源・接頭辞・接尾辞・発音・英作文の解説と確認クイズ |
| `screen-kobun-reference` | 📜 古文まとめ・付録 | 古文ゾーンの辞典から開く古文総まとめ・実戦問題・付録（`KOBUN_REFERENCE_TEXT`）。本文を章タブ（17章）・節カード・問題カードに自動整形して表示（`parseKobunReferenceText` / `renderKobunReference`） |
| `screen-affix` | 語源ラッシュ ハブ | ラッシュ／神経衰弱への入口、ベスト記録 |
| `screen-affix-rush` | 語源ラッシュ | 60秒・接辞の4択ラッシュ |
| `screen-affix-memory` | 接辞神経衰弱 | カードめくりで語根と意味を一致させる |
| `screen-reader` | レベル別リーダー | 例文から長文を自動生成して読む（**現在 UI 入口なし＝休眠機能**） |
| `screen-exam` | 🎓 到達度テスト | 範囲（全範囲／Part単位）を選んで 50問・25分のテスト。S〜D判定と過去の記録を表示 |
| `screen-stats` | 📊 学習記録 | 直近12週の日別ヒートマップ（学習カレンダー）、連続学習・累計解答・マスター/定着/苦手語数、Part別の定着率（定着＋マスター） |
| `screen-classic-home` ほか4画面 | 🕰️ クラシックUI | 初期版のシンプルUI一式（ホーム／範囲選択／クイズ／称号ショップ／結果）。設定の「表示モード」で切替。データは現在のものを共有（§7.3） |
| `screen-mock-exam` | 🏫 全国一斉模試 | 開催スケジュール一覧、カウントダウン、志望校（第1〜第5）エントリー、制限時間つき受験、偏差値・順位・志望校判定・全大学×文理群の目安一覧、模試ごとの共有リンク（`?mock=<examId>`）。**受験はログイン不要**（結果は端末保存）、ログイン時に全国集計へ提出。Supabase 未設定でもオフライン練習模試（30問・20分）を表示 |

モーダル／ダイアログ: **設定・その他シート（`settings-modal`）**、**使い方ガイド（`guide-modal`）**、**お知らせ一覧（`announcements-modal`）**、**意見箱（`feedback-modal`）**、**データの誤り報告（`content-report-modal`）**、**まとめ問題一覧（`modal-summary-words`）**、実績、苦手単語一覧、単語詳細シート、フレンド詳細ステータスシート、結果のフレンド共有シート、初回ログイン時の競合解決ダイアログ、リーダー単語ポップ、確認ダイアログ（`showConfirm`/`showAlert`）、トースト。

画面外のページ: `admin.html`（管理者ダッシュボード。`SCREENS` には含めない独立ページ）。意見箱の新着は1分ごとに確認し、トースト・ブラウザ通知・タブバッジ・タイトルで知らせる。

ホームの副次的な入口（実績・ショップ・アカウント／同期・自分の詳細・音声ON/OFF・追加JSON読込）は「⚙️ 設定」シートに集約している（`openSettingsModal` / `closeSettingsModal`）。各ボタンは既存IDを保つため、バッジやラベルの自動更新はそのまま動作する。

ホームの導線は「主導線を上・副次機能を下」の順に並べる。学習ツールとツール（辞典・ご意見・設定）は **`#home-more-menu` として常時表示**する（以前は「📚 ほかのメニュー」の `<details>` に折りたたんでいたが、ショップなどの準メイン機能が設定経由でしか開けず見つけにくかったため廃止）。2026-12-18 の整理で、`#home-more-menu` は「学習・テスト」（テスト／学習記録／語源ラッシュ）・「交流・コレクション」（コレクション／フレンド）・「ツール」（単語辞典／ご意見／設定）・「お知らせ・アプリ」（アップデート情報／StudySync）の見出し付きグループに分けた。2026-12 のホーム整理で、到達度テスト＋全国模試は「🎓 テスト」、ショップ＋実績は「🛍️ コレクション」の1タイルに統合し、タップで `#home-hub-modal` のシートから選ぶ（画面は残したまま入口だけ畳む）。今日のクエストと志望校ロードマップは `<details class="home-fold">` の要約カード（既定は閉・サマリに達成数と今日のノルマ）にし、開閉状態を `LEAP_HOME_LAYOUT_V1` に保存する。苦手バナーの下には、時間がかかった問題・間違えた問題がたまったときだけ「📝 まとめ問題」バナー（`#home-summary-banner`）を出す。ヘッダーのコイン表示（`#header-coins-btn`）もタップでショップへ遷移する。ヘッダーの「?」ボタンと設定シートの「使い方ガイド」から `guide-modal`（3ステップ＋学習状況の見かた＋使える機能＋データ保存の説明）を開ける。`home-onboarding` は `totalQuizzes === 0` かつ `scoreHistory` と `wordStats` が空のときだけ表示し、閉じると `LEAP_ONBOARDING_DISMISSED_V1` に記録して以後は出さない。ガイドの「10問でためす」は先頭100語から10問を学習状況フィルタなしで開始する（`startBeginnerQuiz`）。

模試の共有リンク `?mock=<examId>` で開くと、Supabase クライアントの初期化だけを待ってから該当模試を開く（`checkMockExamLink` → `scheduleLinkedMockExam` → `openLinkedMockExam`）。**ログインは不要**。お知らせの本文かタイトルに「模試」を含む場合、お知らせ一覧モーダルに「模試ページを開く」ボタンが出る（`announcementAction`。ホームの2件表示には付けない）。

---

## 3. 学習データ

すべて JS ファイル内の `const` として定義（fetch ではない）。`index.html` の `<head>` で読み込み。

### 3.1 英単語 `words_data.js`

```js
const LEAP_WORDS_DATA = [
  { id: 1, word: "agree", meaning: "賛成する、意見が一致する、(気候・食べ物が)合う", part: 1 },
  ...
];
```

- 収録: **2,300 語**（ID 1〜2300、欠番なし）。
- `meaning` は日本語語義。複数語義は読点・中黒で列挙。
- `part` は 1〜5。

| Part | 範囲 | 語数 | 位置づけ |
|---|---|---|---|
| 1 | 1–400 | 400 | 重要・基礎単語 |
| 2 | 401–1000 | 600 | 標準・頻出単語 |
| 3 | 1001–1400 | 400 | 応用・発展単語 |
| 4 | 1401–2000 | 600 | 最難関・発展単語 |
| 5 | 2001–2300 | 300 | +α 難単語 |

> Part 定義は `index.html` の `LEAP_PARTS`。データに存在する ID 範囲だけが「利用可能 Part」として表示される（`isPartAvailable`）。

### 3.2 単語詳細・例文 `examples_data.js`

2つの定数を持つ。

```js
const LEAP_WORD_DETAILS = {
  "1": {
    id: 1, word: "agree", ipa: "əgríː",
    senses: [{ tag: "自", text: "①賛成する ②…" }],
    senseText: "自：①賛成する ②…",
    posTags: ["vi"],
    notes: ["コラム：…", "頻出：agree with ～ …"],
    examples: [{ en, ja, plain, prompt, answer, hasBlank }]
  }, ...
};

const LEAP_EXAMPLE_DATA = {
  "1": { en: "I agree with you.", ja: "（…）", pos: "vi" }, ...
};
```

- `LEAP_WORD_DETAILS`: **2,300 語分（ID 1〜2300）**。IPA・語義タグ・品詞・コラム/頻出表現・例文。
- `ipa` は **ID で `words_data.js` の単語と対応**する（表示するのは `words_data.js` の `word`、発音記号はこの `ipa`）。この対応は `node patches/build_leap_data.js` が元テキストの見出し番号から決めるため、**元テキストの番号が `words.json` とずれると別単語の発音記号が表示される**（2026-11-28 に 615=obey / 616=resist の入れ替わりを修正済み）。発音記号を直したときは、`words_data.js` の `word` と `examples_data.js` の `word` / `ipa` が同じ単語を指しているかを確認すること。
- 例文付きの詳細: **2,000 語分（ID 1〜2000）**。`examples[].prompt` は空所化済みの問題文、`hasBlank` が true のものを例文クイズに使用。
- `LEAP_EXAMPLE_DATA`: **2,000 語分（ID 1〜2000）**。例文クイズ・品詞バッジ用の軽量データ。
- `LEAP_WORD_DETAILS[id].word` は全 2,300 語で `words_data.js` と一致させる。`patches/build_leap_data.js` の `parseHead()` は `vending machine` / `according to` / `afterward(s)` / `on behalf of ~` のような複数語・括弧付き見出しも切り出し、`〜` を `~` に正規化する（2026-12-25 に 887・999・1399・1400 の不一致を修正）。
- 例文の `【…】` 変換は `looksLikeTarget()` が不規則活用（froze / sold / wore / wept / woke / swept / shrunk / media / criteria / millennia）と句（cope with → coping with）も対象語として扱う。2026-12-25 に未変換だった 39 例を `【…】`・`hasBlank` 付きに修正し、323 の余分な `[at]`、292・1962 の入れ子括弧も直した。
- 例文の `ja` は空にしない（No.482 ②・No.1366 ①の訳抜けを補完。`LEAP_EXAMPLE_DATA` の 1366 も補完）。`tests/examples-data.test.js` が `word` 不一致・未変換の対象語括弧・空欄不整合・訳抜けを検査する。
- ID 2001〜2300 は「語義＋詳細（IPA/語義/コラム）」のみで、例文クイズ対象外。

### 3.3 参考資料 `reference_data.js`

```js
const LEAP_REFERENCE_DATA = [
  { title: "第1部", subtitle: "重要な基本動詞（pp.8-21）", words: [...], blocks: [...] },
  ...
];
```

| 章 | 内容 | 形 |
|---|---|---|
| 第1部 | 重要な基本動詞（43語） | `words[]`（IPA・語義・頻出・コラム） |
| 第2部 | 語源の捉え方 | `blocks[]` テキスト |
| 第3部 | ディスコースマーカー一覧 | `blocks[]` |
| 第4部 | 発音・アクセントのルール | `blocks[]` |
| 第5部 | 英作文で役立つ英単語の使い方 20問 | `blocks[]` を ①/② 選択クイズに変換 |

- 第5部は `parseReferenceQuiz()` が `blocks` から問題を抽出し、画面上で ①/② を選ぶと正解が表示される（記録は保存しない）。
- 語源・接辞の「一覧解説」はこの画面、**出題ゲーム**は `affix_data.js` 側。

### 3.4 接辞 `affix_data.js`

```js
const AFFIX_DATA = {
  prefixes: [{ affix: "pre-", meaning: "前に", note: "時間・位置が「前」", roots: [
    { root: "dict", core: "言う", word: "predict", ja: "予測する" }, ...
  ]}, ...],
  suffixes: [ ... ]
};
```

- 接頭辞 **16 グループ**、接尾辞 **16 グループ**、語根合計 **132**。
- 1グループ = 共通の接辞＋語根4〜5個。`core` は語根のコアイメージ。
- 語源ラッシュの4択は「この接辞＋語根でできる単語の意味は？」形式。神経衰弱は語根と意味のペア合わせ。

### 3.5 古文単語 `kobun/kobun_words_data.js`

```js
const KOBUN_WORDS_DATA = [
  { id: 10001, num: 1, word: "おどろく", reading: "おどろく",
    meaning: "（はっと）気づく。、（ふと）目を覚ます。", part: 101, subject: "kobun" },
  ...
];
const KOBUN_PARTS = [
  { id: 101, name: "1章 読解必修語", desc: "読解必修語", start: 10001, end: 10050, numStart: 1, numEnd: 50 },
  { id: 102, name: "2章 入試必修語", desc: "入試必修語", start: 10051, end: 10150, numStart: 51, numEnd: 150 },
  { id: 103, name: "3章 最重要敬語", desc: "最重要敬語", start: 10151, end: 10180, numStart: 151, numEnd: 180 },
  { id: 104, name: "4章 入試重要語", desc: "入試重要語", start: 10181, end: 10280, numStart: 181, numEnd: 280 },
  { id: 105, name: "5章 入試攻略語", desc: "入試攻略語", start: 10281, end: 10330, numStart: 281, numEnd: 330 }
];
```

- 収録: **330 語**（ID 10001〜10330、欠番なし）。`num` は冊子の通し番号。
- ID ルール: `id = 10000 + 冊内番号`。Part は章に対応（101=50語、102=100語、103=30語、104=100語、105=50語）。
- **5章すべてを `KOBUN_PARTS` に定義済みで、全章にデータが入っている**。出題範囲画面の「COMING SOON／今後追加予定」表示（`isPartAvailable()`）は、未収録の章がある場合のフォールバックとして残している。
- 範囲表記は `numStart` / `numEnd`（冊内番号）を使う。未定義でも `id - 10000` で補完する。
- 構成は `docs/古文単語330_追加構想.md` の 5章330語（103=敬語30語、104=入試重要100語、105=入試攻略50語）で完成。
- **詳細データ**: `kobun/kobun_details_data.js` の `KOBUN_WORD_DETAILS`（`id` キー）。見出し漢字・活用/品詞・重要度（★1〜3）・コアイメージ・語義（`important` 付き）・解説/入試/関連（`notes[{label,text}]`）・例文（原文・現代語訳・出典・補足・`prompt`/`answer`）を持つ。`js/core.js` の読み込み時に各語の `detail` と `pos` へ紐づける。
- 例文は 330 語中 329 語に計 698 件（No.254 は原本のページ欠損で例文なし）。うち見出し語の訳に対応し空所を作れる 667 件を例文クイズに使い、関連語の例文や `【…】` の無い例文は辞典表示のみ（329 語が出題対象。No.32 かたち ①は対応訳語が「連語「かたちを変ふ」」だが空所ありのため対象に含め、No.254 いうなり のみ対象外）。原文の `【…】` が空所・強調の対象。
- 元データは `古文単語データ/*.txt`（Drive の「古文単語データ」13ファイル）。No.1〜293 は `node patches/build_kobun_details.js` で、No.294〜330 は `node patches/build_kobun_294_330.js` で生成する（どちらも生成物は手編集しない。後者は 1〜293 を保ったまま 294〜330 を差し替える追記専用スクリプト）。`patches/build_kobun_details.js` の `quizEligible` は対応訳語が `①`〜`⑳` のほか `連語「…」` の例文も対象にする。
- No.294〜330 は元テキストの OCR 崩れを次のように手当てした: **No.303 ③**（原文に「やう」が残らず例文が成立しない）は例文から削除、**No.312 ②**（原文・訳から「はやう」が欠落）は訳の「すでに」に合わせて原文を補完。**No.311** は見出しが「副詞・名詞」の二品詞なので `form` を空にした。
- `kobun/kobun_config.js` と `kobun/kobun_loader.js` は**未使用の足場**（`KOBUN_CONFIG.enabled = false`、`index.html` から読み込んでいない）。実装済みの統合は `index.html` 内の `SUBJECTS` / `applySubject()` 側。

### 3.6 元データ `LEAP単語データ/`

アプリ用データの生成元。

| ファイル | 内容 |
|---|---|
| `001_101.txt` 〜 `2001_2300.txt`（13ファイル） | 単語番号ごとの語義・IPA・コラム・頻出表現のテキスト |
| `code_artifact.txt` | 参考資料（基本動詞・語源・発音など）の元テキスト |
| `words.json` | 英単語の JSON 版（`LEAP_WORDS_DATA` と同形式） |

---

### 3.7 全国一斉模試の志望校マスタ `mock_schools_data.js`

```js
const MOCK_UNIV_GROUPS = {
  doshisha_bun: { name: "同志社大学（文系）", univ: "同志社大学", tier: 2, category: "関関同立" },
  ...
};
const MOCK_FACULTIES = [
  { id: "doshisha_bun_law", univ: "同志社大学", faculty: "法学部", groupId: "doshisha_bun" },
  ...
];
const MOCK_TIER_LABELS = { 1: "最難関", 2: "難関", 3: "中堅", 4: "チャレンジ" };
```

- **画面では大学＋学部を選ぶ**が、**集計・判定は `groupId`（大学×文理）単位**。
- `tier`（1=最難関 / 2=難関 / 3=中堅 / 4=チャレンジ）と `category`（国公立 / 関関同立 / 産近甲龍 / 早慶 / MARCH など）をグループに持たせ、母数不足時のフォールバック集計に使う。
- 収録: 関西の国公立（京都・大阪・神戸・大阪公立・京都府立・**京都工芸繊維**・滋賀県立・兵庫県立・神戸市外国語・教育大系 ほか）、関関同立、産近甲龍、関西中堅私立（大阪工業・関西医科・大阪医科薬科・武庫川女子・神戸学院・立命館APU ほか）、関東の難関（東京・一橋・東京科学・千葉・横浜国立・金沢・熊本・早慶・上智・MARCH・東京理科・芝浦工業 ほか）。
- 志望校の選択 UI は **検索＋カテゴリ＋難易度（tier）の絞り込み** 付き。絞り込みは `mockSchoolFilter`（画面内の状態）で行い、大学セレクトは該当大学だけ、学部セレクトはその大学の該当学部だけを出す（該当件数を「◯大学・◯学部」と表示、「条件をクリア」で解除）。絞り込みはエントリーの下書きには保存しない。
- 学部を追加するときは `MOCK_FACULTIES` に1行追加（既存 `groupId` を使えば同じ集計単位に入る）。新しい大学×文理を作る場合は `MOCK_UNIV_GROUPS` も追加する。
- `sw.js` の `ASSETS` に含める（キャッシュ更新時は `CACHE` と `APP_VER` も上げる）。

---

## 4. 出題（クイズ）ロジック

### 4.1 範囲の決め方

- **Part から選択**: Part を複数選択（`selectedRange.partIds`）。全選択／全解除あり。
- **カスタム範囲**: 開始 ID・終了 ID を直接入力（`getCustomRangeSelection()`）。ゾーンごとに保存キーが別。
- 出題数: 10 / 20 / 50 / 100 / 全問 / 自由入力（1〜1000）。
- 学習状況フィルタ（複数選択・OR）: `すべて` / `未学習` / `苦手` / `学習中` / `定着` / `マスター`。各チップには現在の範囲でその出題スタイルに出題できる語だけの該当語数を表示する（`updateQuizStatusCounts` / `statusFilterEligiblePool`。例文は例文データのある語、チャンクは頻出コラムのある語）。**設定は出題スタイルごとに別々**に持ち、`getQuizStatusFilters()` が今のスタイル（`leap:|kobun:` ＋ `effectiveQuizStyle()`）の配列を返す。保存は `LEAP_QUIZ_STATUS_FILTER_V3`（`{"leap:normal":["weak"], ...}`）。見出しの `#quiz-status-scope` に「通常4択 の設定」のように対象スタイルを出す。
- 例文・文脈テストでも同じ `wordStats` を更新するため、学習状況は通常4択と共通。例文モードでは「例文のある語」に絞ったうえで学習状況フィルタを適用し、ヒントに `該当 n 語 / 例文あり m 語` を表示する。

学習状況の判定（`getWordStatus` / `LeapWordStatus.statusOfStyle`）:

| 状態 | 条件（出題スタイル別） |
|---|---|
| 未学習 | そのスタイルの出題回数 0（`byStyle[style].total === 0`） |
| 苦手 | そのスタイルの正答率 50% 未満 |
| 学習中 | そのスタイルの正答率 50% 以上（定着条件は未達） |
| 定着 | そのスタイルで正解 3 回以上 かつ 正答率 90% 以上 |
| マスター | 単語全体の別枠（重複可）。英→日（`normal`/`context`/`listening`/`spelling` の合算）と日→英（`ja_to_en`）の**両方**で正解 3 回以上・正答率 90% 以上。**古文は `normal`（通常4択）と `context`（例文）の両方が定着でマスター。例文クイズの無い No.254 いうなり は `normal` のみでマスター**（`opts.kobun` / `hasContext`）。分野別の状態（未学習/苦手/学習中/定着）はマスターに置き換えず、その分野の記録だけで判定する。フィルタで「マスター」を選ぶとマスター済みの語だけを表示し、他の状態と重なってもよい |

判定は `js/word-status.js` の `LeapWordStatus.statusOf()`（単語全体）と `statusOfStyle()`（分野別）に一元化している（`STRICT_MASTER = true`）。`isMastered()` は単語全体のマスターを別枠で判定する。辞典一覧・単語詳細・出題設定のフィルタでは、分野別の状態（未学習/苦手/学習中/定着）と別枠の「👑マスター」を重ねて表示し、マスター済みでもリスニング未プレイならリスニングは「未学習」のまま見える。**更新時にすでにマスターだった単語は、記録を 0 にしないため、英→日（`normal`）と和英（`ja_to_en`）に定着条件（3回以上・90%以上）を満たす記録を補って引き継ぐ（`ensureMasteredStyles()`・語ごと `styleMasterMigrated: true` で一度だけ）。** 新しくマスターになる語は実際の記録どおりで、補完はしない。読み込み時（`loadUserData`）とクラウド統合時（`mergeUsers`）に移行する。**旧データ（`byStyle` がない語）は、和英（`jaToEnStats`）の記録だけ残し、それ以外の分野は未学習（0）から始める。旧データですでに両方向マスターだった語は `mastered: true` を残してマスターを維持する**（`legacyMastered()`）。クラウド同期の `wordStats` 統合も `byStyle` を分野ごとに多い方の端末から残す。ロードマップの残り語数・Part 別進捗・フレンド比較の達成数は「定着以上」（`LeapWordStatus.isSettled()` / `statusOf()`）で数える。古文では `statusOf(stat, { kobun: true, hasContext })` のように語ごとのオプションを渡す（`hasContext` は例文クイズ対象の例文があるか）。`stylesFor(opts)` は古文で `["normal", "context"]` だけを返し、`summaryOf` / `aggregateOf` / `countStatuses`（id ごとのオプション関数も可）・`nextStep`・`recordAnswer`・`ensureMasteredStyles` が同じ条件を使う。辞典・単語詳細・出題設定・学習記録・クイズ回答時・クラウド統合/移行・フレンド比較（`tallyWordIds`）が同じオプションを渡す。

### 4.2 出題スタイル

| スタイル | 内容 | 制約 |
|---|---|---|
| `normal`（通常4択） | 英単語を見て日本語の語義を4択で選ぶ | 選択肢表示前に「自力想起」の待ち時間（`brainFirstDelayMs()`: 通常1200ms / スプリント800ms） |
| `context`（例文・文脈テスト） | 例文の空所に入る語を4択で選ぶ。和訳表示・例文読み上げあり | 英単語ゾーン。古文では同じ `context` を「📝 例文」として使い、古典の例文の空所に入る古語を4択で選ぶ |
| `listening`（リスニング4択） | 見出し語を隠し、音声だけを聞いて日本語の語義を4択で選ぶ。解答後に見出し語・IPAを開示 | 英単語ゾーンのみ（古文ではボタンを表示せず計測しない）。音声は `voiceEnabled` に関係なく出題時に自動再生（🔊で再再生） |
| `spelling`（スペル入力） | 日本語の語義（＋品詞バッジ）を見て英単語を入力する。大文字・小文字は区別しない | 英単語ゾーンのみ（古文ではボタンを表示せず計測しない）。選択肢は表示しない |
| `ja_to_en`（和英4択） | 日本語の語義（＋品詞バッジ）を見て英単語を4択で選ぶ。解答後に見出し語・IPAを開示 | 英単語ゾーンのみ（古文ではボタンを表示せず計測しない）。音声は出題時に自動再生しない（答えが見えるため） |
| `chunk`（🧩 チャンク） | 「頻出」コラムのコロケーションを穴埋めする。空欄の前後を英文で見せ、前置詞・動詞・名詞の4択を選ぶ。解答後にパターン全体と日本語訳を表示 | 英単語ゾーンのみ（古文ではボタンを表示せず計測しない）。頻出コラムのある単語だけを出題（455語・642パターン） |

- 出題スタイルは `LEAP_QUIZ_STYLE_V1` に保存（`normal` / `context` / `listening` / `spelling` / `ja_to_en` / `chunk`。未知の値は `normal` にフォールバック）。
- 古文ゾーンではスタイルボタンを「通常4択」と「📝 例文」の2つだけ表示し、リスニング・スペル・和英・チャンクのボタンは `hidden` で画面から外す（`syncModeUi()`）。`setQuizStyle()` のガードも残し、単語詳細の分野別表・辞典の分野別判定も `stylesFor({ kobun: true })` で2分野だけを扱う。出題設定の説明文（`#quiz-status-note`）もゾーンごとに切り替える。
- スペル入力では `quiz-spelling-box`（語義＋入力欄＋決定）を表示し、見出し語と選択肢を隠す。採点は `submitSpellingAnswer()` が入力値を突き合わせ、**コイン・EXP・苦手登録・実績・学習状況は4択と同じ `handleAnswer()` に委譲**する（学習記録の整合性を保つため）。解答後は見出し語・IPAを開示し、誤答時は「あなたの解答 / 正解」を表示する。
- **入力補助**: 出題時に `focusSpellingInput()` で入力欄を自動フォーカスし、毎問の「入力欄タップ」を省く（`renderQuestion()` のスペル分岐から `requestAnimationFrame` + 40ms で呼ぶ。スペルボックスの余白をタップしてもフォーカスされる）。端末キーボードはそのまま使う（`lang="en"` / `autocapitalize="off"` / `enterkeyhint="go"`）。スマホではキーボードを英字（ABC）に切り替える必要がある旨を入力欄下に明記する。**アプリ内キーボード（`quiz-spelling-pad`）は 2026-11-28 に廃止**（端末標準キーボードで十分との判断）。出題語の文字数（`n文字`）を入力欄の横に表示する（`#quiz-spelling-length`）。リスニングでも `#quiz-listening-length` に同じ文字数ヒントを出す。


- チャンク（`chunk`）は、`chunks_data.js` の `LEAP_CHUNK_DATA`（`patches/build_chunk_data.js` が「頻出：…」コラムから生成）を使う。1語につき前置詞タイプを優先して1パターンを出題し、`quiz-chunk-box`（`#quiz-chunk-sentence` に空欄つき英文、`#quiz-chunk-ja` に和訳）を表示して見出し語は隠す。選択肢は `LeapChunkQuiz.buildOptions()` が「正解＋同じ種類の空欄語→全体→前置詞プール」の順で3つ補充する（チャンクの選択肢には `opt.word` を付けない＝語義が漏れない）。解答後は `revealChunkAnswer()` が空欄を緑で埋め、和訳と見出し語・IPAを開示する。出題時の自動読み上げは答えが見えるため行わない。正誤は `wordStats[id].byStyle.chunk` に記録し、英→日/日→英のマスター判定（`directionStats`）には数えない。範囲に頻出コラムが無い場合は案内を出して開始しない。「つづきから」でも同じ問題に戻れるよう、語ごとの出題パターンは固定（`LeapChunkQuiz.pick()`）。
- 和英4択では `quiz-ja-box`（語義＋品詞バッジ）を表示し、`quiz-word-row`（見出し語・IPA）を隠す。選択肢は `buildQuizQuestion(targetWord, "word", …)` で英単語を作り、解答後に `revealJaToEnAnswer()` が見出し語・IPAを開示して読み上げる。出題時の自動読み上げは答えが分かってしまうため行わない。正誤は `wordStats[id]` の共通記録に加えて `wordStats[id].jaToEnStats`（`{ correct, total }`）にも別枠で残す（2026-12 以降は `wordStats[id].byStyle.ja_to_en` と同じ値を維持）。単語詳細シートの「分野別の学習状況」（和英・チャンクを含む6分野の表）に表示する。ダミー選択肢は共通の `pickDistractorWords()`（同品詞・苦手・似た綴り優先）。
- リスニングでは `quiz-listening-box` を表示し、`quiz-word-row`（見出し語・IPA）を隠す。出題直後に `speakListeningWord()` で再生し、選択肢の自力想起マスクは他スタイルと同じく `brainFirstDelayMs()` だけ待つ。解答後は `revealListeningAnswer()` が見出し語を開示する。古文の読み上げは、表示の歴史的仮名遣いではなく `js/kobun-reading.js`（`LeapKobunReading`）で現代仮名遣いに直した読みを `ja-JP` で読む（例:「あはれなり」→「あわれなり」）。
- 例文クイズは `LEAP_WORD_DETAILS` の `examples[].prompt`（空所化済み）を優先。無ければ `LEAP_EXAMPLE_DATA` から `buildCloze()` で空所化。
- 例文があるのは ID 1〜2000。範囲に例文付き単語が無い場合は UI が「例文あり 0 語」と警告。
- **古文の例文クイズ**: `getContextData()` が古文ゾーンでは `w.detail.examples` から「見出し語の訳に対応し空所を作れる例文（`quizEligible` かつ `answer` あり）」をランダムに選び、`prompt`（`【…】` を `[ ____ ]` にした原文）を出題する。選択肢は古語（`optionMode = "word"`）で、各選択肢の下に語義を添える。訳（`【…】` ハイライト）は出題時から表示し、解答後に原文の該当語をハイライト＋出典を開示する。例文が無い語だけ従来の「現代語訳 → 古語」にフォールバックする。読み上げは `ja-JP`。
- 例文モードで正解・不正解した単語も `userData.wordStats[id]` に加算され、辞典・出題絞り込みの学習状況（未学習/苦手/学習中/定着/マスター）に反映される。

### 4.3 ダミー選択肢（`pickDistractorWords`）

- 同じ品詞を優先。
- 苦手単語・つづりが似た語（共通接頭辞長 `sharedPrefixLength`）を混ぜる。
- クイズセット内の他の正解を `blocked` にして「メタ読み」を防止。
- **全問出題などで `blocked` がプール全体を覆うと候補が尽きる**ため、最後に `blocked` を外して補充するパスを持つ（同一語・同一語義は重複させない）。補充元はプール → `ALL_WORDS` の順で、ID 空間（英単語 1〜 / 古文 10001〜）をまたがない。これにより出題数「全問」や語数の少ないカスタム範囲でも必ず4択になる。
- 古文は同じ subject（古文）からダミーを作り、英語が混ざらない。古文の例文クイズでも同じ意味の語をダミーから除外する。

### 4.4 ゲームモード

| モード | key | ルール |
|---|---|---|
| 通常 | `normal` | 時間制限なし。スコアは `100 / 出題数` を1問正解ごとに加算 |
| 60秒スプリント | `sprint` | 60秒開始。5コンボごとに +3秒、誤答で -2秒。1問10点 |
| サドンデス | `sudden` | 1問8秒。誤答または時間切れで即終了。1問10点 |
| 到達度テスト | `exam` | ホーム→`screen-exam`から開始。50問（範囲の語数が少ない場合はその語数）・25分・通常4択固定。S/A/B/C/D判定 |

- 定数: `SPRINT_TOTAL_MS=60000` / `SPRINT_BONUS_MS=3000` / `SPRINT_PENALTY_MS=2000` / `SUDDEN_MS=8000`。
- 選択は `LEAP_GAME_MODE_V1` に保存。
- **忘却曲線復習とデイリーチャレンジは、この設定を引き継がず通常モード・通常4択**で出題。
- 正解後の「次へ」はボタン／画面タップで進行。誤タップ防止に 350ms のクールダウン。

### 4.5 報酬（コイン・EXP・レベル）

1問正解ごと（`handleAnswer`）:

- **コイン**: 基本 +10。コンボ 3 以上 +2（計12）、5 以上 +5（計15）、10 以上 +10（計20）。
- **EXP**: +10（`EXP_PER_CORRECT`）。
- コインと EXP は**1問ごとに即保存**（途中終了でも失わない）。

レベル:

```js
expRequiredForLevel(level) = 100 + (level - 1) * 50
```

- レベル上限 999。`getLevelState(totalExp)` が `{ level, intoLevel, required }` を返す。
- ホーム／ヘッダーに Lv・EXP バー・称号を表示。
- 画面上部の共通ヘッダーは、コイン・実績・ダークモード切替を常に表示する。狭い画面（`sm` 未満）では折り返しを許し、称号チップ（`#header-title`）は省略する（`sm` 以上で表示）。

### 4.6 デイリーチャレンジ

- ホームの「🌟 デイリーチャレンジ」。1日1回、**30問**（`DAILY_CHALLENGE_QUESTIONS`）、データ全体からランダム範囲。報酬は段階制（`DAILY_REWARDS`: 完走 +80／正答率70%以上 +60／全問正解 +150／7日連続 +200、最大 **490** コイン）。連続日数は `userData.dailyStreak`（前日にクリアしていれば +1、空くと1に戻る）。
- その日の初回クリア時のみ段階報酬を加算（`lastDailyDate` で判定、`dailyClears` 加算）。2回目以降はボーナスなし。
- クリア済みでも再プレイ可能（ボーナスなし）。

### 4.7 苦手・忘却曲線復習

- 不正解時（`registerWrongAnswer`）: `weakWords[id]` に登録 or リセット。`stage=1`、`nextReview=翌日`。あわせて `source` に直近の誤答元（`quiz` / `mock` / `exam` / `review` / `daily`）を記録し、苦手単語データ帳に「クイズ」「模試」「到達度テスト」などのバッジで表示する（`weakSourceLabel`）。
- 復習の間隔は **SM-2（`js/sm2.js` の `LeapSM2`）** で決める。正答までの時間から想起の質を出し（1.5秒未満=5 / 3秒未満=4 / それ以上=3、誤答=0）、`EF' = EF + (0.1 − (5−q)(0.08 + (5−q)×0.02))`（初期2.5・下限1.3）と `I1=1日 / I2=3日 / In=round(I(n-1)×EF')` で次回間隔を伸ばす。状態は `userData.sm2Data["<id>"] = { ef, interval, repetitions, lastReviewed }` に保存する。
- 旧データ（`stage` だけの `weakWords`）は読み込み時に `LeapSM2.fromStage()` で SM-2 状態へ移行する（stage1=間隔1日・reps0 〜 stage4=間隔14日・reps3）。ステージ表示（1〜4）は `repetitions + 1` から作るので、既存のバッジ・実績はそのまま動く。
- 「本日復習」対象 = `nextReview <= 今日` の苦手単語。
- **克服（次回間隔が20日以上＝定着）** すると `weakWords[id]` を削除し、`graduatedWords[id] = 今日` を記録する（旧「ステージ4クリア」と同じ回数目安）。この記録がないと、クラウド統合で他端末の古い `weakWords` から復活してしまう。間違え直すと `graduatedWords[id]` は削除される。
- ホームの苦手バナーから「特訓する」（`startWeakWordsQuiz`）または「一覧」（モーダルで個別削除・ゾーン単位リセット）。バナーには学習記録と同じ単語全体の状態 `weak`（正答率50%未満）の語数と、忘却曲線の復習期日・復習キューの語数を分けて表示する。
- 復習は**通常モード・通常4択固定**。完了で `reviewClears` 加算。
- **復習の出題プールは `ALL_WORDS` の単語オブジェクトに置き換える**。`weakWords` の保存レコードは `id / word / meaning / 復習状態` だけを持ち、`detail.ipa` や品詞を持たない。以前はこのレコードをそのまま出題していたため、**復習クイズだけ発音記号が出なかった**（`startWeakWordsQuiz` の `canonical()`）。
- 発音記号は `wordIpa(w)` が `detail.ipa` → `w.ipa` → `LEAP_WORD_DETAILS[String(w.id)].ipa` の順で引く。詳細データが未展開の単語（クラウドから復元した苦手など）でも表示できる。苦手単語一覧・結果画面の誤答一覧・模試の弱点分析レポートの誤答一覧にも同じヘルパーで発音記号を表示する。

### 4.8 連続学習（ストリーク）と身代わり保護

- `recordPlayDay()` がクイズ完走時に `lastPlayDate` / `streak` を更新（前日なら+1、同日据え置き）。
- **ストリーク・フリーズ（身代わりチケット）**: 体調不良等で1日空いてしまった場合、`userData.streakFreezeCount > 0` であれば自動で1個消費して連続日数を保護（+1継続）し、通知トーストを表示する。ショップ（`screen-shop`）の「❄️ アイテム」タブで 500 Coin で購入可能（最大所持数 2 個）。ホーム画面の連続学習表示に所持バッジ（`❄️×N`）を表示。
- ホームに「連続学習 n 日」を表示。

### 4.8.1 間違い直しの連続復習ループUX

- 結果画面の「🔥 間違えた単語だけ復習」（`reviewResultMistakes()`）を開始すると、間違い直しモード（`isMistakeReviewLoop: true`、ラウンド数追跡）として出題。
- 再度ミスが出た場合、結果画面のボタンが「🔥 残り n 問 をさらに復習（あと少し！）」に変化してシームレスにループ継続。
- すべて正解（ミス 0 問）で完走した瞬間に「🎉 間違い直し完全制覇！」の専用祝福カードとトーストを表示し、そのセッション内での完全克服を実感できる。

---

### 4.8.2 まとめ問題（時間がかかった問題・間違えた問題）

- 全クイズ（通常・例文・和英・チャンク・到達度テスト・模試など）の解答ごとに、問題表示から解答までの秒数を `quizState.answerTimes` に記録する（模試の時間配分ログと共通）。
- **8秒以上かかった問題（正解・不正解を問わない）**と**間違えた問題**を、`js/summary-quiz.js`（`LeapSummaryQuiz`）を通じて localStorage の `LEAP_SUMMARY_QUIZ_V1` に自動でまとめる（ゾーン別。`{ [id]: { id, word, meaning, subject, slow, wrong, lastElapsedMs, lastAt } }`、最大200語）。素早く正解した問題は追加しない。
- ホームの「📝 まとめ問題」バナー（`#home-summary-banner`）から「解く」（`startSummaryQuiz`）／「一覧」（`openSummaryModal`、個別削除・全消去）を開ける。優先度（ミス×2＋時間超過）の高い順に最大20語を、通常モード・通常4択で出題する（`isSummaryMode`）。
- まとめ問題モードでは、**8秒未満で正解できた語はプールから自動で外れる**。遅い正解や誤答は残る。
- 結果画面には `#result-summary-section` を表示し、そのセットで時間がかかった語数とまとめ問題の残り語数を知らせる。
- まとめ問題は「つづきから」の保存対象外（`canSaveResume` で除外）。

### 4.9 到達度テスト（`screen-exam`）

- ホームの「🎓 到達度テスト（50問・25分）」から。`navigate("screen-exam")` で `renderExamScreen()` が描画される。
- **範囲**: 「全範囲」（現在のゾーン全体）または Part 単体（現在のゾーンの有効 Part）。選択は `LEAP_EXAM_RANGE_V1` に保存。
- **出題**: 選んだ範囲からランダムに `EXAM_QUESTION_COUNT = 50` 問（範囲の語数が50未満ならその語数）。スタイルは通常4択固定（リスニング・例文は使わない）、学習状況フィルタは適用しない。
- **制限時間**: `EXAM_TOTAL_MS = 25分`の全体カウントダウン（`startExamClock()`、1秒刻み、延長・誤答ペナルティなし）。0で `finishQuiz(false, "examtime")`。残り時間は既存の `quiz-timer-wrap` に `分:秒` で表示。
- **判定**: 正答率で5段階（`examGradeFor`）。S=95%以上 / A=85%以上 / B=70%以上 / C=55%以上 / D=55%未満。
- **記録**: `userData.examHistory`（最大20件）に `{ id, date, subject, range, correct, total, accuracy, grade, seconds }` を保存。中断時は保存しない（コイン・EXPの獲得分は残る）。
- 結果画面の `result-exam-banner` に判定・範囲・前回比を表示。再挑戦は `retryCurrentQuiz()` が到達度テストを再開する。
- クイズのゲームモード定義（`GAME_MODES`）には `exam` を含むが、出題範囲画面のモードボタンには出さない（専用画面から開始する）。

---

### 4.10 全国一斉模試（`screen-mock-exam`）

日時を揃えた「時間割制」の模試。**受験はログイン不要**で、未ログインでも受験・採点・復習・端末保存ができる。全国集計（偏差値・順位・志望校判定）への提出と `get_mock_exam_report` は Supabase ＋ ログイン時のみ。Supabase 未設定／通信不可のときは、端末内の単語から作る「いつでも実力診断模試」（Part 1〜5 を均等に混ぜた30問・20分・何度でも受験可）を一覧の先頭に表示する。診断模試も難易度つき採点で偏差値・志望校判定の目安を出す。

- **スケジュール**: `mock_exams` を新しい順に取得し、開催中／開催前を先、終了済みを後に並べる。`start_at` / `end_at` で次の3状態を判定（`mockPhase`）。バッジは `mockExamBadge` が決め、開催中は「受験受付中」、開催前は「開催前」、終了後は「終了済み」を出す。その回を受験済み（`mockHasTaken`: 端末内の結果 `LEAP_MOCK_LOCAL_RESULTS_V1` または成績履歴 `LEAP_MOCK_HISTORY_V1` に記録あり）なら、開催中でも終了後でも「受験済み」と表示する（詳細カード `mockRenderStatus` も同じ）。
  - 開催前（`now < start_at`）: 開始までのカウントダウンと志望校登録。
  - 受験時間枠内（`start_at <= now <= end_at`）: 「模試を開始する」。制限時間は開催回の `duration_sec`（既定 1500 秒 = 25 分）。
  - 終了後（`now > end_at`）: 成績表（確定 or 暫定）と志望校判定を表示。
- **出題**: `mock_exams.question_ids` の単語をそのまま出題（`subject` = `leap` / `kobun`）。通常4択固定。診断模試（`mockBuildOfflineExam`）は Part ごとに均等な30問を組み立てる（古文は全5章で、`range_label` も「古文 全5章」）。
- **難易度（Part）つき採点**: `difficulty_data.js` の Part 別困難度 b（Part 1 = -1.7 / 2 = -1.0 / 3 = -0.3 / 4 = 0.5 / 5 = 1.2、`LEAP_DIFFICULTY.words` で語ごとに上書き可）を使い、4択の当て推量 c=0.25 を考慮した **3PL で能力 θ を EAP 推定**する（`js/mock-score.js`。事前分布 N(0,1)、θ は -4〜4 を 0.1 刻み）。偏差値 = 50 + 10θ（20〜80 にクリップ）。素点ではなく難易度で重み付けされるため、Part 1 だけ全問正解しても 75 に張り付かず、発展（Part 4–5）を取ると上がる。**受験者が 0 人でも算出できる**（母集団をモデルで仮定するため、人数が集まらなくても偏差値が出る）。
- **Web Worker 採点（⑫）**: 端末内採点・未ログイン模試の能力値推定は `js/mock-worker.js`（`importScripts("./mock-score.js")`）で別スレッド実行する。メインから `{ type: "CALCULATE_ABILITY", requestId, items }` を送り、`ABILITY_RESULT` を受ける。計算中は成績表に「📊 能力値を多次元解析中...」のスケルトンを表示する。Worker 非対応・エラー・2.5秒タイムアウト時は同期版 `LeapMockScore.estimateAbility` に戻る。
- **サーバ側の同一実装**: `mock_ability_deviation(p_exam, p_answers)` が同じ式で計算する（`supabase/migration_mock_difficulty.sql` / `schema.sql`）。`mock_exams.question_levels`（Part 1..5）が未設定の回は従来の素点式にフォールバックする。回答 `answers[{ id, correct, sec }]` を `question_ids` と突き合わせて難易度に変換する。
- **信頼区間と判定**: 事後分布の SD から 90% 区間を出し、成績表に「偏差値 62.8（目安 51–74）」と表示。**判定は区間の下限**を使う（`mockJudgeFor` → `LeapMockScore.judgeTier`。tier 別 A/B/C しきい値は tier1 65/58/50、tier2 62/55/47、tier3 58/50/43、tier4 53/45/38）。モデル推定があるときは N<5 でも「判定保留」にせず、N の注記つきで判定を出す。
- **難易度別の内訳**: `mockRenderDifficultyCard` が Part ごとの正答数・正答率・難易度ラベル（基礎〜難関）を成績表に表示する。
- **志望校（ロードマップ）判定**: `userData.roadmap` があれば、未ログイン・オフラインでも志望校 tier で A〜D 判定と合格圏ギャップを表示する（`mockRenderRoadmapJudge`）。
- **開始時刻の保持**: 開始時に `mockExamStartedAt` を記録し、`elapsed_sec` を提出。終了時刻を過ぎた提出は `is_late = true`（参考記録）として保存し、正規受験の集計から除外する。
- **エントリー**: 第1〜第5志望を `mock_exam_entries.choices`（jsonb 配列）に保存。各要素は `{ facultyId, univ, faculty, groupId, groupName, tier, category }` の自己記述形式で、これだけで大学×文理／tier／category の集計ができる。ローカル下書きは `LEAP_MOCK_CHOICES_V1`。
  - 選択 UI は「大学名・学部名の検索」＋「カテゴリ」「難易度（tier）」の絞り込みを備え、該当する大学・学部だけをセレクトに出す（件数表示・条件クリア付き）。
- **成績表**: `get_mock_exam_report` の返却値を表示。偏差値・順位・上位パーセンタイル・受験者数 N・平均・トリム平均・理論平均・実効SD・志望校判定（A/B/C/D または判定保留）・全大学×文理群の目安一覧（カテゴリ見出し付き・スクロール）。
- **判定**（`mockJudgeFor`）: モデル推定があるときは偏差値の**信頼区間下限**を使う（無いときは偏差値そのもの）。`tier` 別しきい値で A〜D を決め、志望者内パーセンタイルが上位25%なら1段上げ、下位20%なら1段下げる。モデル推定が無い旧記録で N < 5 のときだけ「判定保留（暫定）」。
- **合格圏ギャップ**（`mockJudgeGap`）: 志望校カードに、tier 別の A 基準偏差値と現在の偏差値（下限）の差を「🎯 合格圏（A）まで あと偏差値 X」として表示する（到達済みなら「✅ 合格圏（A）に到達しています」）。偏差値が算出できないときは表示しない。
- **ログイン不要の受験**: 開催スケジュールは未ログインでも読める公開 RPC `get_mock_exam_schedule()` で取得する（`question_ids` は受験時間枠内だけ返る。RPC 未適用ならログイン時のみ `mock_exams` を直接 SELECT）。志望校エントリーはローカル下書き（`LEAP_MOCK_CHOICES_V1`）に保存し、ログイン時のみ `mock_exam_entries` へ upsert。受験結果は未ログイン／通信エラー時 `LEAP_MOCK_LOCAL_RESULTS_V1`（`{ [examId]: { score, total, elapsed_sec, answers, is_late, submitted_at } }`）に保存し、結果画面は「端末内の採点結果」カード（得点・正答率・所要時間）を表示する。ログイン後に同じ回を開くと「☁️ 全国集計に提出する」（`resubmitLocalMockResult`）から `mock_exam_results` へ提出でき、成功したら端末側の記録は削除する。
- **弱点分析レポート**（`mockRenderWeaknessCard`）: 提出済みの `answers`（`[{ id, correct, sec }]`）を単語データへ引き直し、Part（古文は章）別の正答率バー・最も弱い分野のひとことコメント・間違えた単語の一覧（最大12件、語義つき）を成績表の下に表示する。全国集計・端末内採点の両方で動く（`mockBuildWeaknessAnalysis`）。
- **リマインド**: 開催回ごとに「⏰ リマインド設定」を切り替えられる（`toggleMockReminder`）。設定は `LEAP_MOCK_REMINDERS_V1` に保存し、開始24時間前〜終了までの間、起動時に1日1回トーストで知らせる（`mockCheckReminders`、同日重複は `LEAP_MOCK_REMINDER_SEEN_V1` で抑止）。終了から1日以上たった設定は自動で削除する。一覧にも「⏰ リマインド設定済み」を表示。
- **時間配分ログ**（`mockRenderTimeCard`）: 問題表示から解答までの秒数を `quizState.answerTimes` に記録し、`answers[i].sec` として提出する（クイズ側は `renderQuestion` で `questionShownAt` を更新）。成績表に解答合計・1問平均・最速/最遅・序盤/中盤/終盤の正答率・時間がかかった問題 TOP3 を表示する（`mockBuildTimeAnalysis`）。`sec` が無い旧記録ではカード自体を出さない。
- **振り返りメモ**: 成績表の下に 500 字までのメモ欄を表示し、`LEAP_MOCK_NOTES_V1` に模試ごとに保存する（`saveMockNote` / `deleteMockNote`、更新日時は `mockFormatDateTime`）。
- **成績履歴**（`mockRenderHistoryCard`）: 提出・端末保存のたびに `LEAP_MOCK_HISTORY_V1` へ1件記録する（`mockRecordHistory`、同じ模試は最新1件に置き換え、最大20件）。偏差値は `mockDeviationView()` の値を画面・成績履歴・保存画像で共通に使い、サーバー集計があるときはサーバー値を優先する。成績表に直近8件の正答率バー（古い→新しい）・自己ベスト・直近6件の一覧（得点・正答率・偏差値・日時）を表示する。ログイン前からあった記録も、成績表を開いたときに未登録なら遡って記録する（`mockBackfillHistory`）。
- **復習導線**: 結果画面と同じく間違えた単語を `startQuizWithPool` で復習できる（`reviewMockMistakes`）。直近の受験直後はその場のミス一覧（`mockLastMistakes`）を使い、再読み込み後や別端末の記録では保存済み `answers` から誤答を復元する（`mockSavedMistakes` / `mockMistakePool`）。同じ誤答を「🧠 間違えた単語を苦手に登録」（`registerMockMistakesToWeak`）で `weakWords` へまとめて登録でき、`source="mock"`・`stage=1`・翌日復習として忘却曲線に乗る（既存の苦手はミス回数を加算）。`html2canvas` の `#result-share-card` に偏差値・得点・要復習を流し込んで画像保存できる（`downloadMockResultImage`、要復習の一覧も同じ復元ロジックを使う）。
- **ホームの次回模試バナー**: 開催中または次に開催される模試があるとき、ホームのお知らせの下にバナーを出す（`mockRenderHomeBanner`、`#home-mock-banner`）。開催中は「受験受付中・終了まで ◯」、開催前は「次回の模試・開始まで ◯」と表示し、タップで `screen-mock-exam` へ遷移する。候補は「模試画面で取得済みのスケジュール → 起動時に公開 RPC で取得したもの（`mockRefreshHomeBanner`）→ リマインド設定 `LEAP_MOCK_REMINDERS_V1`」の順に探し、60秒ごとに残り時間を更新する。練習模試は対象外。
- **中断**: 模試中に中断した場合は提出せず、成績表画面へ戻る（コイン・EXP の獲得分は残る）。

---

### 4.11 中断したクイズの再開（`LEAP_QUIZ_RESUME_V1`）

- 通常モード（ゲームモード `normal`）のクイズは、問題を表示するたびに `saveResumeState()` で現在地を保存する（模試・到達度テストは対象外）。
- ホームに「⏯ 前回の続きがあります（範囲 ・ n / m 問目から）」バナー（`#home-resume-banner`）を出し、「つづきから」で `resumeQuiz()`、「破棄」で `discardResumeQuiz()`。
- 再開は保存した単語 ID・並び・スタイル・スコア・誤答を復元して同じ問題から続ける（正解数・コンボ・コインも引き継ぐ）。1問目のみの状態（`index < 1`）はバナーを出さない。
- **古文も再開対象**: `subject: "kobun"` の保存も `isResumable()` を通し、同じ古文ゾーンでバナー表示・`resumeQuiz()`（`normal` / `context`、単語 ID 10001〜10330、範囲ラベル）から再開できる。LEAP と古文の保存は `subject` で区別し、別ゾーンの保存ではバナーを出さない。
- **上書きは「2問目以降に進んだとき」だけ。** 新しいクイズを開始して1問目を表示しただけでは、前回の保存を消さない（`LeapQuizResume.canOverwrite(index)` が `index === 0` を拒否）。別のクイズを始め直してホームに戻っても、前回の「つづき」バナーは残る。
- **完走／中断時は、いま終えたクイズの保存だけを削除する**（`clearResumeStateIfCurrent()` → `LeapQuizResume.matchesQuiz()`）。別のクイズの保存は残る（例: 1問だけの別クイズを完了しても上書き・削除されない）。
- 保存形式・妥当性・上書き可否は DOM 非依存の `js/quiz-resume.js`（`LeapQuizResume`）に集約し、`tests/resume.test.js` で検証する。

### 4.12 正誤の効果音・バイブ

- `handleAnswer()` が `playAnswerFeedback(isCorrect, combo)` を呼ぶ。`navigator.vibrate`（正解 10ms / 不正解 18-40-18ms）と WebAudio の短いビープ（正解 880Hz / 不正解 220Hz）。
- 正解音はコンボ数で**半音ずつ上がる**（`comboFeedbackFrequency(combo, base)`。12コンボで頭打ち、不正解は 220Hz のまま）。
- 設定シートの「🔔 効果音・バイブ ON/OFF」（`LEAP_FEEDBACK_V1`）で切り替え。初期値は ON。

### 4.12.1 演出（紙吹雪・演出アニメーション ON/OFF）

- `js/effects.js` が担当（`launchConfetti()` / `isMotionEnabled()` / `toggleMotionEffects()` / `comboFeedbackFrequency()`）。
- **紙吹雪**: 全問正解（結果画面）、到達度テストの **S判定**、**新しい実績の解除**（`checkAchievements()` で `newly.length > 0` のとき）に、全画面固定の `<canvas>`（`pointer-events:none`、`z-index:40`）で粒子を描く。DOM は描画後に自動削除し、演出 OFF・タブ非表示（`document.hidden`）・canvas 非対応時は何もしない。外部ライブラリは使わない。
- **ON/OFF**: 設定シートの「💫 演出アニメーション ON/OFF」（`LEAP_MOTION_V1`、`"1"` / `"0"`）。未設定時は OS の `prefers-reduced-motion: reduce` に従う（reduce なら OFF）。OFF のときは `html.leap-motion-off` を付けて `.combo-pop-anim` / `.option-reveal` / `.fade-in` / ブレインマスクの CSS アニメーションも止める。

### 4.13 今日の目標

- ホームのリング（SVG、`#home-goal-ring`）が `userData.dailyLog[today]` / 目標問数を表示。目標は通常 20 問だが、**志望校ロードマップがあれば「1日の新規語数 ＋ 復習期限の来た苦手語数」**（`roadmapDailyTarget()`）に置き換わる。20問に到達した日は `LEAP_DAILY_GOAL_SEEN_V1` で1日1回だけトーストを出す。

### 4.13.1 デイリー＆ウィークリークエスト（計画書 ⑦）

ホームの「🎯 今日のクエスト」カード（`#home-quests-card`）に、デイリー3件とウィークリー3件を進捗バー付きで表示する。判定・付与は `js/quests.js`（`LeapQuests`、DOM 非依存・`tests/quests.test.js` で検証）。

| 期間 | クエスト | 判定に使う記録 | 報酬 |
|---|---|---|---|
| デイリー | ✍️ 20問に解答する | `dailyLog[today]` | 30 コイン |
| デイリー | 🎯 15問正解する | `correctLog[today]`（旧データは `expLog[today] ÷ 10`） | 40 コイン |
| デイリー | 🏁 クイズを1回やりきる | `quizLog[today]` | 30 コイン |
| ウィークリー | 📚 100問に解答する | 今週（月曜〜今日）の `dailyLog` 合計 | 100 コイン |
| ウィークリー | 🌟 70問正解する | 今週の `correctLog` 合計（旧データの日は `expLog ÷ 10`） | 120 コイン |
| ウィークリー | 🔥 4日学習する | 今週 `dailyLog > 0` の日数 | 80 コイン |

- **付与**: `updateUserUI()` の先頭で `checkQuests()` を呼び、未付与の達成分だけコインを加算する。達成済みは `userData.quests`（`dailyDate` / `daily[]` / `weeklyStart` / `weekly[]`）に残すので二重付与しない。クイズ完走時は `recordQuizCompletion()` が `bumpQuizLog()` で `userData.quizLog` を +1 する。
- **リセット**: 日付が変わるとデイリー、週（月曜）が変わるとウィークリーの達成記録を破棄する（進捗は日別記録から再計算するため、追加のカウンタ移行は不要）。
- **演出**: 今日の3件をすべて達成した日は、`LEAP_QUEST_ALL_DONE_V1` で1日1回だけ `launchConfetti()` を実行する（設定の演出 ON/OFF に従う）。
- **クラウド同期**: `quizLog` は日付ごとに大きい方、`quests` は期間が新しい端末を正とし、同じ期間なら達成済みの和集合を採る（`js/cloud-sync.js`）。

### 4.14 志望校ロードマップ（`screen-roadmap`）

志望校を主軸に、試験日から逆算した学習計画を出す。ログイン不要・端末内で完結する。

- **保存**: `userData.roadmap = { label, tier, grade, examType, targetDeviation, examDate, startDate, createdAt, updatedAt }`（クラウド同期対象）。`grade` は `k1` / `k2` / `k3` / `ronin`、`examType` は `private`（私大一般 2/1）/ `national`（国公立2次 2/25）。志望校は `MOCK_FACULTIES` の候補から選ぶと tier が入る（自由入力も可。その場合は tier 3）。
- **逆算**（`LeapRoadmapPlan.computePlan`、DOM 非依存・`tests/roadmap.test.js` で検証）: `remaining = 総語数 − 定着以上の語数`、`wordsPerDay = ceil(remaining / 残り日数)`。**定着以上＝3回以上正解かつ正答率90%以上**（旧マスター。`LeapWordStatus.isSettled()`）。マスター（英→日・日→英の両方）はさらに上だが、ロードマップは従来と同じ「定着以上」で数える。一度解いただけの単語は残り語数に含める。Part ごとの `done` も定着以上の数。
- **試験日の初期値**: 学年と入試区分から `LeapRoadmapPlan.defaultExamDate(grade, examType, today)` で求める（学年の基準は4月始まり。高3→翌年2月、高2→2年後、高1→3年後、既卒→直近の2月。3月以降の既卒は翌年）。日付入力は自由に上書きでき、上書きした値がそのまま保存される。
- **Part ごとの期限**: Part 順に残り語数を累積し、残り日数を按分して「Part n は YYYY-MM-DD まで」を出す（完了済み Part は「完了」）。最終 Part の期限は試験日。
- **予定線との差**: `expectedDone = 総語数 × 経過日数 / (経過日数 + 残り日数)` と比較し、`ahead` / `ontrack` / `behind` と遅れ日数を表示。試験日を過ぎていれば `overdue`。
- **ホーム常設カード**（`#home-roadmap-card`）: 志望校・試験日・今日のノルマ（新規＋復習）・マスター率バー・予定との差を表示。未設定なら「計画を作る」ボタン。今日の目標リングもこのノルマに連動する。
- **専用画面**: 学年・入試区分（選ぶと試験日を自動設定、個別編集可）・志望校・目標偏差値の入力、保存／解除、逆算プラン（残り日数・1日の新規語数・残り語数・Part 別マイルストーン）。志望校は入力に合わせて候補を絞り込む**タップ選択リスト**（`#roadmap-school-results`、最大40件・難易度ラベル付き、`filterRoadmapSchools()`）で選び、一覧に無い場合はそのまま入力して自由登録できる。模試成績表の「志望校判定（ロードマップ）」からも開ける。

### 4.15 アップデート情報（`updates-modal`）

- 変更点は `updates_data.js` の `LEAP_UPDATES`（新しい順）に `{ version, date, tag, title, items[] }` で持つ。アプリ内の「📣 アップデート情報」モーダルがこれを描画する（`renderUpdatesList`）。`SERVICE.md` の更新履歴とは別で、**利用者向けの言葉**で書く（開発メモは SERVICE.md 側）。
- 入口: ホーム下部の「📣 アップデート情報」と、設定シートの「アップデート情報」。
- 未読は `LEAP_UPDATES_SEEN_V1`（最後に開いた `version`）と先頭エントリを比べ、NEW バッジを出す（`renderUpdatesBadge`）。モーダルを開いた時点で既読化。
- 表示: タグ（新機能/改善/修正/データ）、version、日付、タイトル、箇条書き。先頭に「最新」バッジ。

---

## 5. 単語辞典

- ホーム「📖 単語辞典（番号順）」から。**現在のゾーンの単語だけ**を ID 順に表示。
- 検索: **英単語・日本語語義・単語番号**に対応（`normalizeSearchText`）。
- **頭文字ジャンプ**（`#dict-letter-jump`）: 英語は A–Z、古文は あ〜わ の行チップで先頭文字絞り込み（`setDictionaryLetter` / `kanaRow`、状態は `dictionaryFilter.letter` に保存）。古文は読み（`reading`）でも検索できる。
- フィルタ（複数選択可、AND 結合）:
  - Part（ゾーンの有効 Part から動的生成。古文は「1章/2章/3章/4章一部」）
  - ID 範囲（開始・終了）
  - 学習状況（未学習／苦手／学習中／定着／マスター）
- フィルタパネルは**sticky＋折りたたみ**。状態は `LEAP_DICTIONARY_FILTER_V1` / `LEAP_DICT_FILTER_OPEN_V1` に保存。
- **100 件／ページ**（`DICT_PAGE_SIZE`）。前後＋先頭末尾＋省略記号のページャ。
- 行タップで**単語詳細シート**: 見出し語・IPA・品詞バッジ・語義（タグ付き）・コラム/頻出・例文（和訳ハイライト・読み上げ）・学習状況バッジ。
- 古文の行は `num`（冊内番号）を表示し、読みが異なる場合は「読み：〜」を添える。
- 古文の詳細シートは「古文情報」カードに **読み・見出し漢字・活用/品詞・重要度（★）・収録章・単語番号** を出し、語義（重要な語義は太字）・コアイメージ・解説/入試/関連・例文（原文＋訳＋出典＋補足、`【…】` をハイライト）を表示する。例文は 🔊 で `ja-JP` 読み上げ（LEAP の品詞・IPA・コラム欄は出さない）。
- **古文まとめ・付録のクイズ表示**: `KOBUN_REFERENCE_TEXT` の `□` 問題（全83問）は、設問・本文・選択肢を先に表示し、`→` 以降の解答・訳は `<details>`（初期状態は閉じ）にまとめる。`{{…}}` は傍線部（下線）、`[ ]` は重要語・正解（赤太字）。入試古文実践講義1〜3の例題には `{{…}}` で傍線部を付ける。

### 5.1 本誌ビュー（`js/dict-book.js`）

LEAP 本誌／古文単語330 の見開きを再現して読み進めるビュー（現在のゾーン `ALL_WORDS` が対象）。

- **開き方**: 辞典ヘッダーの「📖 本誌」（`openDictBook()`）、または単語詳細シートの「📖 本誌ビュー」（`openDictBookFromDetail()`、`currentDetailWord` の単語から開く）。古文ゾーンでも同じボタンから古文単語の本誌ビューが開く。
- **紙面（LEAP）**: 見開き1組＝8語（左4語/右4語）。1語＝本誌の1エントリを3カラムで再現（左＝淡い青のパネルに番号・見出し語・IPA・品詞、中＝品詞の赤い小枠＋語義①〜（赤）・▸付きの頻出/派生メモ、右＝①②の例文と訳、`【…】` を赤太字）。各ページ上部に赤いリボンのセクション見出し、右ページ上部に `Active Vocabulary（基幹語）` の running head、左右ページの外側下にノンブル、右端に Part の縦タブ。データは `LEAP_WORD_DETAILS` の `ipa` / `senses` / `notes` / `examples` を使う。
- **紙面（古文）**: `dict-book--kobun` を付けた縦書きの見開き。右ページから左ページへ読み、1ページ2語（見開き4語）を右から左へ並べる。クリーム色の紙面に、縦書き（`writing-mode: vertical-rl`）の大きな見出し語、黒い番号バッジ、重要度★、色付きの円形シール、赤い①・語義、赤枠の POINT（コア・解説・入試・関連）、例文（原文の `【…】` を赤太字、訳・出典・補足）。ページ外側に縦書きの「古文単語330 読解必修語」と章ラベル、外側下にノンブル。バータイトルは「古文単語330 本誌ビュー」。データは `KOBUN_WORD_DETAILS` の `reading` / `kanji` / `pos` / `form` / `frequency` / `senses[{mark,text}]` / `core` / `notes` / `examples[{sentence,ja,source,note}]` を使う。
- **ページめくり**: `dictBookStep(±1)` で前後のページへ。ボタン／左右スワイプ（45px以上）／←→キー、Esc で閉じる。めくりは 0.16s のスライド＋フェードのみ（`flip-next` / `flip-prev`、演出OFF・`prefers-reduced-motion` では即時）。位置は LEAP が `LEAP_DICT_BOOK_POS_V1`、古文が `LEAP_KOBUN_DICT_BOOK_POS_V1` に保存し、開いた語は `db-entry--current` でハイライトする。
- **レイアウト**: 紙面ページ `pageIndex` で位置を数える。LEAP は1ページ=4語（見開き8語）、古文は1ページ=2語（見開き4語、右ページが前のページ）。768px 以上は見開き、未満は片面。カウンタは `p.12–13 / 全575ページ`（古文は `p.28–29 / 全165ページ`）のように紙面ページで表す。本誌らしさを優先し、ダークモードでも紙面は明るいまま。
- **発音（🔊）**: 各単語カードの見出し語の右にある 🔊 を押すと読み上げる（`dictBookSpeak(id)`）。LEAP は `speakEnglish(w.word, { lang: "en-US", rate: 0.9 })`。古文は `speakQuizWord(w)`（`ja-JP`・`LeapKobunReading` の現代仮名遣い、無ければ `speakEnglish` にフォールバック）。読み上げの可否は端末の音声合成に依存し、非対応環境ではトーストで知らせる。

---

## 6. 語源ラッシュ／接辞神経衰弱

### 6.1 語源ラッシュ（`screen-affix-rush`）

- 接頭辞／接尾辞を切替（`LEAP_AFFIX_TYPE_V1`）。
- 60秒・4択。出題形式は「接辞＋語根 → 完成単語の意味」。
- 正解でスコア・コンボ。誤答でコンボリセット。終了後にベスト記録を表示。
- 記録は `userData.affixStats` に保存。
- 古文ゾーンではホームのメニュータイル `#home-affix-tile` を非表示にし、`openAffixHub()` も「語源ラッシュはLEAP専用です」の案内で止める（古文では語源ラッシュを提供しない）。

### 6.2 接辞神経衰弱（`screen-affix-memory`）

- カードをめくって「語根」と「意味」のペアを揃える。
- 手数・時間・ミスを HUD 表示。全ペア成立で完了。記録は `affixStats`。

---

## 7. ショップ・称号・実績

### 7.1 ショップ（`screen-shop`）

| タブ | 内容 | 点数（現在） |
|---|---|---|
| 🏷️ 前称号 | 「〜の」「〜な」で終わる修飾語（シーズン限定3種を含む） | 89 |
| 🎖️ 後称号 | 助詞なしの名詞（肩書き） | 84 |
| 🖼️ フレーム | アバター枠 | 27 |
| 🎭 アバター | 絵柄（絵文字） | 17 |

- 通貨は**コイン**。購入は即時反映（確認ダイアログあり）。
- 装着中の「前称号＋後称号」がプレイヤー名（例:「始まりのビギナー」）。`getFullTitle()` が連結ルールを処理。
- フレーム・アバターは `ownedFrames` / `ownedAvatars` と `equippedFrame` / `equippedAvatar` で管理。
- 称号は価格順ソート表示（`getPriceSortedPrefixList` など）。
- 初期所持: `pre_init`（始まりの）、`suf_beginner`（ビギナー）、`frame_normal`、`avatar_auto`（🦉）。
- 各タブの分母／分子バッジは `renderShop()` の冒頭で全タブ分をまとめて最新化する（タブを開くまで古い値が残らないように）。
- タブ帯（`#shop-tabs-scroll`）は**横スクロール式**。6タブを均等幅で圧縮しないため、狭い画面でもタブ名とバッジが重ならない。
  - 続きがあることが分かるよう、**細いスクロールバーを常時表示**し、端に達していない側へ**フェード（`#shop-tabs-fade-left` / `#shop-tabs-fade-right`）**を出す（`updateShopTabScrollHints()`、スクロール・リサイズ時に更新）。
  - タブ選択時は `centerShopTab()` がタブ帯だけをスムーズに横スクロールして選択タブを中央へ寄せる（`scrollIntoView` は使わない＝ページ全体が横に動かない）。ショップを開いたときは `initShopTabs()` が現在のタブ位置とフェード状態を初期化する。

### 7.2 実績（`ACHIEVEMENTS`）

- 総数 **118**（基本配列 ＋ `ACHIEVEMENTS.push()` による追加分）。ヘッダー／ホームのカウンタは動的計算。
- カテゴリ: `basic` / `correct` / `level` / `combo` / `accuracy` / `collection` / `words` / `review` / `daily` / `shop` / `exam`（到達度テスト） / `game`（語源ラッシュ・神経衰弱） / `kobun`。実績モーダルのタブもこの並び。
- **進捗表示**: 数値系の実績は `progress(userData) => [現在値, 目標値]` または `ACHIEVEMENT_PROGRESS`（ID→関数の対応表）を持ち、未達成の項目には進捗バーと「n / m」を表示する。モーダル上部の「🎯 **あと少しで解除**」には未達成のうち達成率が高い上位3件を出す（`achievementProgress()`）。
- 各実績は `condition(userData)` で判定し、達成時にコイン報酬（`price`）を付与。
- 2026-12-05 追加分: **両方向マスター 10 / 50 / 100 語**（`both_master_10` / `both_master_50` / `both_master_100`、カテゴリ `words`）。「定着」（旧マスター）ではなく、英→日・日→英の**両方**で正解3回以上・正答率90%以上を満たした語だけを数える。判定は `LeapWordStatus.countStatuses(userData.wordStats).mastered`（＝`statusOf`）に一元化し、辞典・学習記録のマスター数と同じ定義にした。進捗バー付き。
- 2026-11-28 追加分の内訳: 到達度テスト 6（初受験・B/A/S判定・5回受験・満点）／語源ゲーム 5（ラッシュ 500/1500/3000点・神経衰弱クリア・両方クリア）／学習量 10（累計 500/2000/5000問、1日 100/300問、単語 1000/1500語、300語マスター、Part 4・5 制覇）／裏世界 2（188語踏破・30語マスター）／継続 3（60日連続・デイリー30回・復習50回）／累計正解 2000。
- 達成済み ID は `LEAP_ACHIEVEMENTS_V1` に保存。旧 ID は `sanitizeAchievements()` で掃除。
- 代表例: 初正解、初勝利、累計正解 10/30/…/1000、Lv 2/5/10/20/30、コンボ 3/5/10/15/20/30、正答率90%・100%、完走 5/10/25/50 回、苦手 1/10/30 語、ストリーク 3/7/14/30 日、デイリー 5/10 回、Part 1〜3 の8割カバー、称号・フレーム・アバター収集、古文 初回/10語/50語/10語マスター/表裏両方 など。

### 7.3 表示モード（クラシックUI／`js/classic-mode.js`）

初期版（`LEAP-5209097e71ee42705da3e8e8186bfcdb34b6177f/` のシンプルな1ファイル版）の見た目を再現した**クラシックUI**を、設定から切り替えられる。

- **切替**: 設定・その他シート →「表示モード」→「🕰️ クラシックUI（初期版）」（`toggleClassicUiMode()`）。保存先は `localStorage` の `LEAP_UI_MODE_V1`（`"modern"` / `"classic"`、既定は `modern`）。
  - クラシック保存中は起動時に `screen-classic-home` で開く。`navigate()` はクラシック表示中に限り `screen-home` / `screen-shop` を `screen-classic-home` / `screen-classic-shop` に読み替える（ヘッダーのロゴやコインのタップもそのまま動く）。
  - クラシック側ホームの下に「⚙️ 設定（表示モードの切り替え）」があり、設定シートから現在UIへ戻せる。
- **画面**（`index.html` 内の `screen-classic-*` 5画面）: ホーム（SIMPLE & SPEEDY／ハイスコア／装着中の称号）、範囲選択（Part／カスタムID範囲／10・20・30・全問）、クイズ（進捗バー・コンボ・4択・1〜4キー）、称号ショップ（旧8種）、結果（スコア・正答率・最大コンボ・獲得コイン/EXP・間違い復習・X/LINE/コピー共有）。
- **ロジックは共有実装を使う**（クラシック専用のクイズ処理は持たない）。`classic-mode.js` は「初期版の見た目」だけを担当し、以下はすべて `js/quiz-engine.js` の共通関数:
  - 出題セット生成: `buildQuizQuestions(pool, questionCount)` → `buildQuizQuestion()` → `pickDistractorWords(..., pool)`（Part 1〜5 の語数・ID範囲は `LEAP_PARTS` とデータから自動算出）。
  - 正解報酬: `correctAnswerCoinBonus(combo)`（10 ＋コンボボーナス 2/5/10）＋ `grantCorrectAnswerReward(word, coinBonus)`（コイン・EXP・`wordStats`・レベル）。
  - 誤答記録: `recordWrongAnswer(word, source)`（`wordStats.total` 加算・`weakWords` 登録・`graduatedWords` の解除）。クラシックは `source: "classic"`（表示は「🕰️クラシック」）。
  - 完走記録: `recordQuizCompletion(entry)`（`totalQuizzes`・`maxComboEver`・`scoreHistory`・`recordPlayDay()`・保存・実績・クラウド送信）。
  - 学習カレンダー: `bumpDailyLog()`。
  - 単語は `LEAP_WORDS_DATA`（ゾーンに関係なく常に LEAP 英単語）をプールとして渡す。
- **共有するデータ**: コイン `userData.coins`、EXP `userData.exp`、レベル、`wordStats`、`weakWords`、`graduatedWords`、`dailyLog`、`scoreHistory`（`range` に「🕰️クラシック」）、`totalQuizzes`、`maxComboEver`、`streak`、実績。*「つづきから」と到達度テスト等の現代UI専用データは対象外。
- **切り離すもの**: 旧ショップの称号8種（単語ビギナー／見習いチャレンジャー／コツコツ努力家／単語コレクター／難関大突破／京大志望／東大志望／LEAPマスター）は **`js/core.js` の `CLASSIC_TITLES`**（称号マスタの集約先、既定は `CLASSIC_DEFAULT_TITLE_ID`）に定義し、`userData.classic = { highScore, ownedTitles, equippedTitle }` に保存する。前称号／後称号・フレーム・アバターとは無関係。クラシック表示中はヘッダーの称号チップもこの称号を表示する。表示用の文言・価格はマスタのみが持ち、HTML や cloud-sync 側に氏名をハードコードしない。
  - 初回は `userData.purchasedTitles` / `equippedTitle` / `highScore`（初期版の保存キーを V3 へ引き継いだ残り）があればそれらをクラシック側へ移行する。
  - クラウド統合（`mergeProgressData()`）では `classic.ownedTitles` は和集合、`highScore` は最大値を取る。

---

## 7.5 学習記録（`screen-stats`）

- ホームの「📊 学習記録（カレンダー）」から `navigate("screen-stats")` で開き、`renderStatsScreen()` が描画する。対象は**現在のゾーン**。
- **集計カード**: 連続学習（`userData.streak`）／累計解答（`LeapWordStatus.lifetimeAnswers(userData)` = `dailyLog` 合計・`wordStats` 合計・`totalAnswers` の最大）／マスター語数・定着語数・苦手語数（現在のゾーンの `ALL_WORDS` を `LeapWordStatus.statusOf()` の単語全体判定で数える。古文は語ごとに `{ kobun: true, hasContext }` を渡す。苦手は `weakWords` ではなく状態が `weak` の語）。**単語詳細・フレンド比較の「累計解答」も同じ関数**を使う。
- **学習カレンダー**: 直近12週（今日を含む・日曜始まり・最大84日）のヒートマップ。`userData.dailyLog` の日別解答数で色を段階分け（0 / 1–9 / 10–29 / 30–59 / 60+）。セルの `title` に日付と解答数を表示。スタイルは `assets/css/app.css` の `.cal-cell`（ダークモードは `html.dark` / `data-theme="dark"` で上書き）。
- **Part別の定着率**: 現在のゾーンの有効 Part ごとに、定着＋マスター語数・割合バー（濃色＝マスター／淡色＝定着）・学習済み語数・内訳を表示。古文では見出しを「章別の定着率（定着＋マスター）」、対象なしを「対象の章がありません。」に切り替える。
- **記録の仕組み**: `bumpDailyLog()` がクイズの1問解答ごと（正誤共通）に `dailyLog[today]` を +1 する。400日を超えた古い記録は削除。
- 端末間の統合では同じ日付の解答数を**大きい方（max）**で採用する（合算による二重計上を避けるため）。

### 7.6 フレンド内の期間ランキング（今週・今月）と月間MVP（R1・R6）

- フレンド画面（`screen-friends`）の「🏆 順位」タブ。**今週（月曜はじまり〜今日）**と**今月（1日〜今日）**の獲得EXP・正解数でフレンド内の順位を出す。ランキング自体は DB スキーマの変更なしで、同期済みの `user_progress.user_data`（＋ローカルの `userData`）から集計する。
- 集計は `js/weekly-ranking.js`（`LeapWeeklyRanking`）の純粋ロジック。`userData.expLog`（日別の獲得EXP）を期間の範囲で合計し、正解数は `userData.correctLog`（日別の正解数）を合計する。旧データなど `correctLog` が無い日だけ `expLog ÷ 10` で補う（対戦報酬のEXPを正解数に含めないため）。`weekStart` / `monthStart` / `resolveRange` / `periodStats` / `buildRanking` / `topEntry` などを公開。
- 期間は「今週 / 今月」のタブ（`switchRankingPeriod()`）、指標は「EXP / 正解数」のタブ（`switchRankingMetric()`）で切替。同値は同順位、自分は青枠＋「あなた」表示、1〜3位はメダル。
- **月間MVP（R6）**: 「今月」表示のとき、1位（0より大きい場合）をパネル上部に「👑 今月のMVP」として表示する（`LeapWeeklyRanking.topEntry`）。
- **称賛（R6）**: MVP と各フレンド行に「👏 称賛」ボタン。`supabase/migration_friend_praises.sql` の `friend_praises`（`from_id` / `to_id` / `month` で一意）に1人1回/月で保存する（`praiseFriend()`）。送信済みは `loadPraises()` の結果を `cloudState.myPraises` に持ち、ボタンを出さない。**SQL未適用の環境ではエラーを握りつぶしてボタンを出さない**（ランキング・MVP表示はそのまま動く）。
- 未ログイン時は自分の成績のみ＋ログイン導線、フレンド0人時は「フレンドを追加すると順位が出ます」。
- `expLog` / `correctLog` は最大120日分を残して古い順に削除。端末間の統合は同じ日付の**大きい方（max）**（`dailyLog` と同じ方針で二重計上を避ける）。`totalCorrect` も累計の大きい方（wordStats の正解合計以上）を採用する。

### 7.7 共同目標（S3: 相互目標・共同クエスト）

- フレンド画面の「👥 フレンド」タブに「🎯 共同目標」カードを表示する。フレンドを選び、目標の種類と値を選んで「目標を作成」すると `friend_goals` テーブルに1件保存される（期限は7日後）。
- 目標の種類: `questions`（2人合計の解答数）/ `correct`（2人合計の正解数）/ `streak`（どちらかの連続学習日数の最大）。純粋ロジックは `js/friend-goals.js`（`LeapFriendGoals`）。
- 進捗: 解答のたびに `noteFriendGoalAnswer()` が端末内の `LEAP_FRIEND_GOALS_PENDING_V1` に解答数・正解数をため、フレンド画面を開いたとき・更新したときに `flushGoalProgress()` が RPC `advance_friend_goal(p_goal_id, p_amount)` を呼ぶ（解答ごとには通信しない）。進捗の加算と達成判定はサーバー側で行い、クライアントからの直接 UPDATE は RLS で禁止している。`streak` は `userData.streak` の値を自分の列に反映する。
- 達成コイン: RPC `claim_friend_goal_reward(p_goal_id)` が行ロック付きで、実データの合計が `target_value` 以上かつ期限切れ・キャンセルでないことを確認し、作成者・相手それぞれに1回だけ `true` を返す（`rewarded_creator` / `rewarded_partner` を立てる）。クライアントは `true` のときだけ 🪙 50 コインを付与し、`LEAP_FRIEND_GOAL_REWARDS_V1` にも記録する。これにより、**進捗を偽って completed にしても報酬は出ず、同じアカウントの複数端末で同時に受け取ってもコインは1回だけ**になる。作成者は進行中の目標を RPC `cancel_friend_goal` で `cancelled` にできる。
- **SQL未適用の環境では共同目標の取得・作成だけが使えず、通常のフレンド機能はそのまま動く**。移行SQLは `supabase/migration_friend_goals.sql`（何度実行しても安全。既存環境でも再実行が必要）。

### 7.8 非同期1対1対戦（B1）

- **週間対戦リーグ（B3）**: フレンド画面の「⚔️ 対戦」タブ上部に、今週（月曜 00:00〜来週月曜未満）に確定したフレンドとの対戦を勝点（勝ち=3 / 引き分け=1 / 負け=0）で集計した順位表を表示する（`LeapFriendBattles.weeklyLeague`）。自分とフレンドを並べ、同点は勝数→引分数→敗数→自分優先の順で並ぶ。追加SQL不要（`friend_battles` の最新100件から集計）。
- フレンド画面の「⚔️ 対戦」タブ。フレンドと出題範囲（LEAP Part 1〜5 / 古文 1〜5章）を選び「対戦を作成して挑戦する」を押すと、`friend_battles` に10問のセット（`question_ids`）を保存し、そのまま自分が挑戦する。相手は「⚔️ 挑戦する」から同じ問題を同じ順番で解く。期限は7日間。結果共有からの挑戦状（B5）はクイズの問題数（1〜1000問）をそのまま `question_ids` に保存する。
- 出題は通常4択・通常モード固定。勝利判定は正解数が多い方が勝ち、同点なら時間が短い方が勝ち、両方同じなら引き分け（`winner_id` は null）。
- 純粋ロジックは `js/friend-battles.js`（`LeapFriendBattles`: 問題ID選定・期限・承諾/断り可否・勝敗計算）。
- サーバー側: 直接 UPDATE は禁止し、承諾は RPC `accept_friend_battle`、断りは RPC `decline_friend_battle`、結果送信は RPC `submit_friend_battle_result`（自分の1回分だけ記録し、両者そろったら勝利判定して `completed`）。`supabase/migration_friend_battles.sql`（要適用、未適用でも通常のフレンド機能は動く）。
- クイズ終了時に `quiz-engine.js` から `onFriendBattleFinished()` を呼び、スコアと時間を送信して結果画面の `#result-battle-banner` とフレンド画面の対戦一覧に勝敗を表示する。敗者・引き分け・期限切れの対戦からは「⚔️ リベンジ」で同じ問題の再戦を作成できる。
- **対戦報酬**: 勝敗確定後（`status = completed` かつ両者のスコアあり）に、勝利で 🪙 100 Coin + ✨ 50 EXP、引き分けで 🪙 50 Coin + ✨ 25 EXP を、挑戦者・相手の両方がそれぞれ受け取れる（敗者は 0）。受取は RPC `claim_friend_battle_reward` が行ロック付きで `rewarded_challenger` / `rewarded_opponent` を立てるため、1人1回だけ・同じ対戦で二重に受け取れない。結果画面の終了時とフレンド画面を開いた/更新したときに `claimBattleRewards()` が受取済みのない確定対戦を確認し、`true` のときだけ `grantBattleReward()` でコイン・EXP（と日別 `expLog`）を加算する。この対戦報酬のEXPは正解数に含めない（正解数は `correctLog` / `totalCorrect` で別に数える）。処理済み ID は `LEAP_FRIEND_BATTLE_REWARDS_V1` にも保存する。
- **通算戦績・因縁（B4）**: フレンド詳細モーダルに「⚔️ 対戦戦績」を表示する（`LeapFriendBattles.headToHead`）。2人の確定済み対戦だけを集計し、勝ち数・負け数・引き分け数・勝率（引き分けを除いて計算）と現在の連勝／連敗を出す（引き分けは連勝リセット）。データは通常の `loadSocialData()` で取得した `friend_battles`（最新100件）を使う。

---

## 8. 結果画面・共有・挑戦状

- 結果画面に表示: スコア、正答数、正答率、最大コンボ、獲得コイン、EXP、レベルアップ、称号、間違えた単語一覧、デイリーバッジ、まとめ問題への案内（`#result-summary-section`、時間がかかった語の追加と残り語数、まとめ問題を解くボタン）。
- クイズ画面の「タップして次へ」は解答直後に即表示する。誤タップ防止は `NEXT_TAP_GUARD_MS`（120ms）の短いガードのみ（旧 350ms 待ちを廃止）。
- **チーム対抗戦（B8）**: フレンド画面「⚔️ 対戦」タブの「🧑‍🤝‍🧑 チーム対抗戦（3人1組）」で、3人の今週EXP（`profiles.quick_stats.weekExp`）の合計を競う。チーム作成（名前24文字まで）・招待コード（6文字）で参加・退出/解散ができ、1人1チーム・最大3人。サーバーは `friend_teams` / `friend_team_members`（RLS有効・直接アクセス不可）と RPC `create_friend_team` / `join_friend_team` / `leave_friend_team` / `get_team_leaderboard`。クライアントは `js/team-battle.js`（`LeapTeamBattle`）と `js/cloud-sync.js` の `renderTeamBattle` がチーム名・空き枠・ランキングを描画する。チームタブ表示中は45秒ごとに自動更新し（`startTeamBattlePolling`）、手動🔄更新・オンライン/タブ復帰/フォーカス時にも `ensureTeamBattleLoaded(true)` で再取得する。更新時は `cloudPush("team")` で自分の学習データを先に反映し、最終取得時刻を表示する。移行SQLは `supabase/migration_friend_teams.sql`（**要適用**。未適用時はエラー案内）。
- **リアルタイム対戦（B2）**: フレンド画面「⚔️ 対戦」タブの「🔴 リアルタイム対戦（β）」からルームを作成し、招待リンク（`?battle=<room_id>`）をフレンドに送る。作成時に範囲（LEAP/古文の全範囲、またはPart・章）と問題数（5/10/15/20/30問）を選ぶ。参加者はルームIDまたはリンクを入力して参加し、ホストが「対戦を開始する」を押すと3秒後に両者が同じ問題（通常4択・同じ順番）を同時に解く。サーバー側は `battle_rooms` と RPC `create_battle_room` / `join_battle_room` / `start_battle_room` / `submit_battle_room_result` / `cancel_battle_room` / `get_battle_room`（すべて security definer・直接 INSERT/UPDATE 禁止・1時間期限）。クライアントは Realtime チャンネル `battle:<room_id>` の broadcast（`room` イベント）と `battle_rooms` の `postgres_changes` の両方で状態更新を受け取り、`js/realtime-battle.js`（`LeapRealtimeBattle`）が正規化・参加判定・勝敗表示を担当する。結果は両者そろうと正解数→同点は短い時間（`elapsed_sec`）で勝敗確定し、同点で時間差判定になった場合はその旨と両者の秒数を結果画面の `#result-battle-banner` と対戦タブに表示する（`LeapRealtimeBattle.decidedBy()` が `score` / `time` / `draw` を返す）。対戦中に中断した場合も途中の正解数・経過秒を送信し（0問なら0点）、ページを閉じるときは `getActiveRealtimeBattleInfo()` と `pagehide` の keepalive fetch で同じ送信を試みる。表示中は5秒ごとに `get_battle_room` で再取得し、Realtime購読が切れても状態・期限切れを反映する。オンライン復帰・タブ復帰・フォーカス時にも即時再取得する。未ログインで招待リンクを開いた場合はルームIDを `LEAP_PENDING_REALTIME_ROOM_V1` に保存し、ログイン後に自動参加する。移行SQLは `supabase/migration_realtime_battles.sql`（**要適用**。未適用時はエラー案内）。
- **挑戦状の拡張（B5・結果返送付き）**: ログイン中に結果画面の「👥 フレンドに共有」から送ると、通常クイズ（到達度テスト以外）は `friend_battles` に選択したフレンドごとの対戦を自動作成する（送信者の正解数・解答時間をその場で RPC `submit_friend_battle_result` へ送信）。`sharedResults` のエントリには宛先ごとの `battleByUser: { [friendId]: battleId }` を付け、受信側の「📥 共有」には「⚔️ 同じ問題で対戦する（N問・結果返送つき）」を表示する（`startFriendBattle`）。受信側が同じ問題を解くと `friend_battles` の勝敗が確定し、送信者の「⚔️ 対戦」タブにも結果が返る。**未ログイン時は従来のURL挑戦状（`?r=`）コピーにフォールバックする**。SQL未適用時は従来の範囲共有として動く。
- **共有URL**（`generateResultUrl`）: 現在の URL に `?r=` を付け、以下の JSON を UTF-8 安全 Base64 にしたもの。

```json
{ "s": 正解数, "t": 出題数, "a": 正答率, "c": 最大コンボ,
  "t2": "称号", "rs": 開始ID, "re": 終了ID, "rl": "範囲ラベル", "z": "leap|kobun",
  "ex": 0|1, "ep": Part ID または null }
```

- `ex: 1` は到達度テストの共有。このとき `rl` は範囲名（全範囲／Part名）、`ep` は範囲の Part ID（全範囲は `null`）。受け取った側の「⚔️ この挑戦を受けて立つ！」は `acceptChallenge()` → `startExamChallenge()` で同じ範囲の到達度テストを開始する。

- 共有先: **サービス内のフレンド共有**（ログイン中のみ。フレンドを選んで送ると、相手の「📥 共有」タブに届き、同じ範囲で挑戦できる）、X（Twitter）投稿、LINE 共有、URL コピー。
- **到達度テストの共有**: 結果カード画像は `EXAM RESULT` と「到達度テストの記録」「判定X」を表示。サービス内共有の `sharedResults` エントリには `exam: { grade, partId }` が入り、受け取った側の一覧には「🎓 到達度テスト・範囲・判定X」と「🎓 同じ範囲でテストに挑戦」（`startExamChallenge`）が出る。
- **サービス内共有の仕組み**: 専用テーブルは追加せず、送信者の `user_progress.user_data.sharedResults` に最大 20 件を保存して `cloudPush("share")` する。承認済みフレンドは RLS で `user_progress` を読めるため、受信側はフレンドの `sharedResults` から自分宛て（`to` に自分の UID を含む）のものを集めて表示する（`collectFriendShares`）。宛先が空配列なら全フレンド宛て。
- **画像保存**: 画面外の専用カード `#result-share-card`（常時ダーク配色・440px 幅）に結果を流し込み、html2canvas で PNG 化してダウンロードする（`buildResultShareCard` / `captureResultBlob`）。画面の結果カードとは独立しているため、ライト/ダークどちらでも同じ見た目になる。正答率・前回比・正解数・最大コンボ・コイン・連続学習・間違えた単語（最大6件、残りは件数）・範囲・日付を表示。
- **挑戦状**: `?r=` 付き URL を開くと結果画面に「🔥 友達からの挑戦状！出題範囲: …」を表示し、同じ範囲で再挑戦できる（`checkIncomingChallenge`）。

---

## 9. レベル別リーダー（休眠機能）

- 対象範囲（Part または ID 範囲）から例文付き単語を最大 **10 語**選び、例文を並べて長文を自動生成。
- 3レベル: 導入（中学文法・和訳表示）/ 標準（高校基礎・3文チャンク）/ 実践（高校標準・通し読み）。
- 対象単語はハイライトされ、タップで単語ポップアップ。全文読み上げ・和訳トグルあり。
- **現在ホームに入口ボタンがなく、通常 UI からは到達できない**（`screen-reader` は残存）。復活させる場合はホームに `openReader()` のボタンを追加する。

---

## 10. ダークモード・PWA・音声

- **ダークモード**: ヘッダーの月/太陽ボタン。`LEAP_DARK_MODE_V1`。Tailwind クラスを CSS で上書きする方式（`html.dark [class~="bg-white"]` など）。コントラスト確保のため独自調整あり。古文ゾーンは紫系テーマ（`body.kobun-mode`）。
- **PWA**: `manifest.json`（standalone）。ホームにインストールバナー（iOS Safari は手順文言を変更、`LEAP_PWA_BANNER_DISMISSED_V1` で非表示）。
- **音声読み上げ**: `voiceEnabled`（初期 ON）。クイズの単語、例文、辞典の詳細、リーダー本文を読み上げ。ゾーンで言語を切替。ON/OFF は設定シートのボタンと、クイズ画面（`screen-quiz`）右上の 🔊 ボタン（`#quiz-voice-toggle`）のどちらからでも切り替えられる（同じ `voiceEnabled` を更新し、`refreshVoiceButtons()` が両方の表示をそろえる）。
- **読み上げ速度調整**: `LEAP_TTS_SPEED_V1`（`0.8` / `1.0` / `1.2` / `1.5`、初期値 `1.0`）。設定シートの選択ピルまたはリスニング画面の速度ボタン（タップでサイクル切替）から変更可能。`speakEnglish` の `utter.rate` に適用。
- **古文の読み上げ**: 見出し語・例文は歴史的仮名遣いで書かれているため、TTS に渡す前に `js/kobun-reading.js`（`LeapKobunReading`）で現代仮名遣いに直してから `ja-JP` で読む（画面の表示は歴史的仮名遣いのまま）。`toModernKana()` は語中のハ行→ワ行（あはれ→あわれ / なほ→なお）、ゐ・を・ぢ・づの字種、長音（けふ→きょう / まうす→もうす）、促音化（思ひて→思って）、語尾の「ふ」→「う」（ならふ→ならう）を変換し、語頭のハ行（はべり / ふるさと / ひま）はそのまま残す。読みが崩れる語は `OVERRIDES` で個別指定し、`word.reading` があれば優先する（`wordSpeechText()`）。呼び出しは `speakQuizWord()`（クイズ・単語詳細）、`speakQuizExample()` / `speakDetailExample()`（例文）。
- **自動再生制限対策（iOS/iPadOS）**: 最初のユーザー操作（`pointerdown` / `touchstart` / `touchend` / `click` / `keydown`、capture）で `unlockSpeech()` を呼び、**空文字の発話を同期実行**して音声エンジンをアンロックする。iPadOS は `pointerdown` だけでは不十分なことがあるため `click` / `touchend` でも再試行し、アンロック用の発話は直後の `cancel()` で消さない。
- **発話の同期実行**: 操作から 1 秒以内の `speakEnglish()` はユーザー操作内とみなして `speak()` を**同期的に**呼ぶ（iOS/iPadOS は `setTimeout` 経由の初回発話を無視する）。それ以外は `cancel()` 後に短い遅延を置いて発話する。
- **声の選択**: `initSpeechSynthesis()` が `voiceschanged` を購読して声を再取得し、`pickTtsVoice()` が `en-US` / `ja-JP` に合う声を選ぶ。Safari は `utter.voice` が未設定だと発話せず止まることがある（WebKit bug 243055）ため、言語一致がなければ先頭の声を必ず割り当てる。一時エラー時は一度再試行する。
- **iPad で音が出ない場合の環境要因**: iPadOS のコントロールセンターのミュート（ソフトミュート）が ON だと、Safari の音声合成だけが無音になる（他の音は鳴ることがある）。音量・ミュート解除を確認する。iOS 26 系では特定の声・文字列で音声合成が停止する既知不具合もある（Safari 再起動で復帰）。
- **明示操作の再生**: 🔊 ボタン（`speakWord(true)`・詳細シート・例文）は `voiceEnabled` が OFF でも鳴る。自動読み上げだけが設定に従う。

### 10.1 学習リマインダー通知（Web Notification）

ブラウザ標準の Web Notification API と Service Worker（`sw.js`）による学習リマインダー通知（`js/notification.js`）。**2つの経路**がある。

1. **アプリ内通知（従来）**: アプリを開いている間、1分ごとのタイマーで `showNotification` を呼ぶ（設定時刻から 3 時間の猶予、同日は `LEAP_NOTIF_LAST_DATE` で 1 回）。**Web Push が有効（`LEAP_PUSH_SYNC_STATUS_V1 = "ok"`）のときは、アプリ起動時のローカル通知を出さない**（アプリを開いたときに通知がまとめて届く・二重になるのを防ぐ）。
2. **Web Push（アプリを閉じていても届く）**: Service Worker の購読（`pushManager.subscribe`）を Supabase の `leap_push_subscriptions` に保存し、Vercel の関数 `api/push/send.js` が 1 分ごとに送る。設定時刻から 10 分の猶予、同じ日は `last_sent_on` で 1 回。404/410 の購読は自動で無効化。
- **購読の保存方法（重要）**: `leap_push_subscriptions` は RLS で SELECT ポリシーを持たないため、`on_conflict` の upsert は RLS エラー（42501）で失敗する。クライアントは **通常の INSERT を試し、既存（409）なら `endpoint=eq.…` の PATCH** で更新する（`savePushSubscriptionToServer`）。保存結果は `LEAP_PUSH_SYNC_STATUS_V1`（`"ok"` / `"failed"`）に記録し、通知設定モーダルは失敗時に赤いエラーを表示する。

- **Web Push の設定**: `supabase_config.js` の `window.LEAP_PUSH_CONFIG.publicKey` に VAPID 公開鍵が入っている（空ならアプリ内通知のみ）。関数の環境変数は `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `SUPABASE_SERVICE_ROLE_KEY` / `VAPID_SUBJECT` / `CRON_SECRET`（Vercel に設定済み）。公開鍵と秘密鍵は同じ組で使う。鍵を作り直すと既存の購読は無効になる。手順は `docs/PUSH_SETUP.md`。
- **サーバー送信のテスト**: 設定モーダルの「📢 テスト通知を送信」はアプリ内通知と `POST /api/push/send`（本文 `{"endpoint":"..."}`）の両方を試す。
- **通知モーダルの状態表示**: `#notif-push-status` に Web Push の有効・未設定を表示する。

- **機能**:
  - **ホーム画面の許可案内バナー**: 通知が OFF（未許可または無効化）のとき、ホーム画面に通知許可案内カード（`#home-notification-banner`）を常設。「🔔 通知をONにする」をタップするとブラウザの権限要求を経て即座に通知が有効化され、バナーは自動で非表示となる。
  - **設定画面**: 設定画面（`#settings-modal`）内の「🔔 学習リマインダー通知」から通知設定モーダル（`#notification-modal`）を開いて管理。
  - **通知権限の管理**: ブラウザの通知権限（`granted` / `default` / `denied`）を判定・リクエスト。ブロック時はブラウザ設定での解除案内を表示。
  - **毎日の学習リマインダー**: 指定時刻（デフォルト `20:00`）に学習を促す通知を発行。1分ごとのタイマー判定で、同日内重複は `LEAP_NOTIF_LAST_DATE` で防止。
  - **コンテキスト連動通知**: 忘却曲線の復習待ち単語がある場合は「🧠 忘却曲線の復習が X 語待っています！」、ストリーク継続中は「🔥 連続学習 X 日目！今日も続けよう」と文面を動的最適化。
  - **動作確認テスト**: 「📢 テスト通知を送信」ボタンでその場で即座に通知動作を確認可能。
  - **タップ時の挙動**: Service Worker の `notificationclick` リスナーで通知を閉じ、既存の LEAP タブをフォーカスまたは新規オープン。
- **対応環境**:
  - PC（Chrome / Edge / Firefox / Safari）、Android Chrome。
  - iOS / iPadOS（iOS 16.4 以降）：Safari の共有から「ホーム画面に追加」した PWA として起動することで Web Push / Notification が利用可能。

---

## 11. 保存データ（localStorage）

### 11.1 キー一覧

| キー | 内容 |
|---|---|
| `LEAP_QUIZ_USER_DATA_V3` | **メインの学習データ**（旧 V2 / V1 から自動移行） |
| `LEAP_ACHIEVEMENTS_V1` | 達成済み実績 ID 配列 |
| `LEAP_DARK_MODE_V1` | `"dark"` / `"light"` |
| `LEAP_SUBJECT_V1` | `"leap"` / `"kobun"` |
| `LEAP_SELECTED_PARTS_V1` | 英単語で選択中の Part ID 配列 |
| `LEAP_KOBUN_SELECTED_PARTS_V1` | 古文で選択中の Part ID 配列 |
| `LEAP_CUSTOM_RANGE_V1` / `LEAP_KOBUN_CUSTOM_RANGE_V1` | カスタム ID 範囲（開始・終了） |
| `LEAP_QUIZ_STYLE_V1` | `"normal"` / `"context"` / `"listening"` / `"spelling"` / `"ja_to_en"` / `"chunk"`（古文は `"normal"` / `"context"` のみ） |
| `LEAP_QUIZ_RESUME_V1` | 中断したクイズの再開情報（`{ v, subject, ids[], index, style, label, correctCount, combo, maxCombo, earnedCoins, earnedExp, score, mistakeIds[], isDaily, isWeak, savedAt }`） |
| `LEAP_FEEDBACK_V1` | 正誤の効果音・バイブ（`"0"` でOFF。未設定はON） |
| `LEAP_MOTION_V1` | 演出アニメーション・紙吹雪（`"1"` / `"0"`。未設定は OS の `prefers-reduced-motion` に連動） |
| `LEAP_TTS_SPEED_V1` | 音声読み上げの速度倍率（`"0.8"` / `"1.0"` / `"1.2"` / `"1.5"`。未設定は `"1.0"`） |
| `LEAP_DAILY_GOAL_SEEN_V1` | 今日の目標達成トーストを出した日（`YYYY-MM-DD`） |
| `LEAP_QUEST_ALL_DONE_V1` | 今日のクエストを全達成して紙吹雪を出した日（`YYYY-MM-DD`） |
| `LEAP_GAME_MODE_V1` | `"normal"` / `"sprint"` / `"sudden"` |
| `LEAP_QUIZ_STATUS_FILTER_V3` | 出題スタイルごとの学習状況フィルタ（オブジェクト。キーは `leap:normal` / `leap:context` / `kobun:normal` など、値は状態名の配列） |
| `LEAP_QUIZ_STATUS_FILTER_V2` / `_V1` | 旧形式（全スタイル共通の配列／単一値）。V3 が無いときだけ読み、全スタイルへコピーする |
| `LEAP_DICTIONARY_FILTER_V1` | 辞典の Part / ID範囲 / 学習状況フィルタ |
| `LEAP_DICT_FILTER_OPEN_V1` | 辞典フィルタパネルの開閉 |
| `LEAP_DICT_BOOK_POS_V1` | LEAP 本誌ビューの位置（`{ id }`） |
| `LEAP_KOBUN_DICT_BOOK_POS_V1` | 古文単語 本誌ビューの位置（`{ id }`） |
| `LEAP_AFFIX_TYPE_V1` | 語源ラッシュの接頭辞/接尾辞 |
| `LEAP_PWA_BANNER_DISMISSED_V1` | PWA バナーを閉じたか |
| `LEAP_APP_CACHE_VER` | アプリのキャッシュバージョン（`APP_VER` と比較） |
| `LEAP_CLOUD_META_V1` | 直近にクラウドへ保存した `client_updated_at`（初回ログイン時の競合判定用） |
| `LEAP_CLOUD_SHARE_DETAILS_V1` | 詳細ログ公開フラグ（`"1"` = 公開 / `"0"` = 集計とバッジのみ） |
| `LEAP_CLOUD_DISPLAY_NAME_V1` | フレンド一覧に表示する表示名（ローカル控え） |
| `LEAP_SHARED_RESULTS_SEEN_V1` | 既読にしたフレンド共有結果の ID 配列（「📥 共有」の未読バッジ用） |
| `LEAP_FRIEND_GOALS_PENDING_V1` | 共同目標へまだ送っていない解答数・正解数（`{ questions, correct }`） |
| `LEAP_FRIEND_GOAL_REWARDS_V1` | 達成コインを付与済みの共同目標 ID 配列（最大200件） |
| `LEAP_FRIEND_BATTLE_REWARDS_V1` | 対戦報酬を処理済みの対戦 ID 配列（最大300件。最終判定はサーバー） |
| `LEAP_PENDING_REALTIME_ROOM_V1` | 未ログイン時に開いたリアルタイム対戦の招待ルーム ID（ログイン後に自動参加するため。使用後削除） |
| `LEAP_EXAM_RANGE_V1` | 到達度テストの範囲（Part ID。空文字 = 全範囲） |
| `LEAP_MOCK_CHOICES_V1` | 全国一斉模試の志望校下書き（`{ examId, choices: [...] }`）。サーバー保存前の控え |
| `LEAP_MOCK_REMINDERS_V1` | 模試のリマインド設定（`{ [examId]: { examId, title, start_at, end_at, created } }`）。開始24時間前〜終了まで通知対象 |
| `LEAP_MOCK_REMINDER_SEEN_V1` | リマインドを最後に通知した日（`{ [examId]: "YYYY-MM-DD" }`、同日の重複通知防止） |
| `LEAP_MOCK_NOTES_V1` | 模試の振り返りメモ（`{ [examId]: { text, updated } }`、1件500字まで） |
| `LEAP_MOCK_HISTORY_V1` | 模試の成績履歴（`[{ examId, title, subject, date, score, total, accuracy, deviation, elapsed_sec, is_late, offline }]`、最大20件・同じ模試は最新1件） |
| `LEAP_ANNOUNCEMENTS_SEEN_V1` | 既読にしたお知らせ ID の配列（最大100件。ホームの NEW バッジ用） |
| `LEAP_FEEDBACK_DRAFT_V1` | 意見箱の下書き（`{ category, body, rating, contact }`） |
| `LEAP_FEEDBACK_CLIENT_TOKEN_V1` | 意見箱のレート制限用クライアント UUID（端末ごとに生成） |
| `LEAP_NOTIF_ENABLED` | リマインダー通知の有効・無効（`"true"` / `"false"`） |
| `LEAP_NOTIF_TIME` | リマインダー通知の時刻（`"HH:MM"`、デフォルト `"20:00"`） |
| `LEAP_NOTIF_REVIEW` | 復習待ち単語の通知（`"true"` / `"false"`） |
| `LEAP_NOTIF_STREAK` | 連続記録（ストリーク維持）の通知（`"true"` / `"false"`） |
| `LEAP_NOTIF_LAST_DATE` | 最後にリマインダー通知を発行した日付（`"YYYY-MM-DD"`、同日重複防止） |
| `LEAP_PUSH_SYNCED_TIME_V1` | Web Push 購読を最後にサーバーへ保存できた通知時刻（`"HH:MM"`） |
| `LEAP_PUSH_SYNC_STATUS_V1` | Web Push 購読の保存結果（`"ok"` / `"failed"`。未設定は未確認） |
| `LEAP_SUMMARY_QUIZ_V1` | まとめ問題のプール（`{ [wordId]: { id, word, meaning, subject, slow, wrong, lastElapsedMs, lastAt } }`、ゾーン別・最大200語） |

### 11.2 `userData` の主なフィールド

```js
{
  coins, exp, level,
  prefix, suffix, purchasedPrefixes[], purchasedSuffixes[],
  ownedFrames[], equippedFrame, ownedAvatars[], equippedAvatar,
  wordStats: { [wordId]: { correct, total, jaToEnStats: { correct, total }, byStyle: { normal|context|listening|spelling|ja_to_en: { correct, total } } } }, // 単語別の正解/出題回数。correct/total は全スタイル合算、byStyle は分野別（2026-12 以降）
  weakWords: { [wordId]: { id, word, meaning, count, stage, nextReview, lastReviewed, source, interval, ef } }, // source: quiz / mock / exam / review / daily
  sm2Data: { [wordId]: { ef, interval, repetitions, lastReviewed } }, // 忘却曲線SM-2（ef=難易度・interval=次回間隔日数）
  scoreHistory: [ { score, correct, total, accuracy, combo, coins, range, date, isDaily } ], // 最大5件
  sharedResults: [ { id, at, to[], subject, range{start,end,label}, correct, total, accuracy, combo, score, title, exam?, battleByUser?: { [friendId]: battleId } } ], // フレンド共有 最大20件（battleByUser は B5 の挑戦状）
  examHistory: [ { id, date, subject, range, correct, total, accuracy, grade, seconds } ], // 到達度テスト 最大20件
  dailyLog: { "YYYY-MM-DD": n }, // 学習カレンダー用の日別解答数（最大400日分）
  expLog: { "YYYY-MM-DD": n }, // 日別の獲得EXP（レベル・フレンド内週間ランキング用・最大120日分）
  totalCorrect: 0, // 累計正解（のべ・単調増加。EXPから換算しない）
  correctLog: { "YYYY-MM-DD": n }, // 日別の正解数（クエスト・ランキング用・最大120日分）
  quizLog: { "YYYY-MM-DD": n }, // 日別のクイズ完走数（デイリークエスト用・最大60日分）
  quests: { dailyDate: "YYYY-MM-DD", daily: [ { id, at } ], weeklyStart: "YYYY-MM-DD", weekly: [ { id, at } ] }, // 達成済みクエスト（期間が変わるとリセット）
  totalQuizzes, maxComboEver,
  streak, streakFreezeCount, lastPlayDate, lastDailyDate, dailyClears, reviewClears,
  voiceEnabled, affixStats: {}, readerRuns, dictOpened
}
```

- `wordStats` / `weakWords` は **ID キー**。英単語 1〜2300、古文 10001〜 で衝突しない。
- 旧称号名は `SUFFIX_NAME_MIGRATION` / `PREFIX_NAME_MIGRATION` で新形式へ移行。

---

## 12. クラウド同期・フレンド（Supabase・任意）

`supabase_config.js` の `window.LEAP_SUPABASE_CONFIG`（`url` / `anonKey`）を設定したときだけ有効になる（`index.html` と `admin.html` で共有）。未設定・CDN 失敗時は `supabaseClient = null` のまま、すべてのクラウド UI が「ローカルのみ」表示になり従来動作を維持する（画面は落ちない）。

### 12.1 設定と初期化

```js
// supabase_config.js
window.LEAP_SUPABASE_CONFIG = { url: "https://xxxx.supabase.co", anonKey: "sb_publishable_..." };
```

- Supabase JS は `<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2">` で読み込む（ビルド工程なし）。
- クライアントは `auth: { persistSession, autoRefreshToken, detectSessionInUrl, flowType: "pkce" }` で生成。
- **認証状態は公開サイトと管理画面で分離**している。`index.html` は Supabase 既定の保存キー（`sb-<ref>-auth-token`）、`admin.html` は `storageKey: "leap-admin-auth-v1"` を使う。同じブラウザで「一般ユーザー」と「管理者」を別アカウントで同時にログインできる。
- OAuth プロバイダは `OAUTH_PROVIDERS` 配列。追加するとログインボタンが自動で増える（現在は Google と LINE）。
- **LINE は Supabase の組み込みプロバイダではない**ため、`custom:line` という Custom OAuth Provider として登録する（Manual 構成）。手順は `docs/SUPABASE_SETUP.md` §5。
- OAuth 失敗時はコールバック URL の `error_description` をサイト内ダイアログで表示する（`checkAuthErrorParam`）。
- ログイン導線はホームの「⚙️ 設定・その他」→「☁️ アカウント・同期」→ `screen-social`。起動直後のログインは要求しない。

### 12.2 同期フロー

1. 起動時は localStorage を読んで即描画（`loadUserData`）。ログイン済みセッションがあれば裏で `bootstrapCloudUser()`。
2. プロフィール（`profiles`）を取得。無ければフレンドコード `LEAP-XXXX` を生成して作成（衝突時は再試行）。
3. クラウドの `user_progress` を取得し、端末とクラウドの両方に学習データがあり、かつ `LEAP_CLOUD_META_V1.lastPushedAt` がクラウドの `client_updated_at` と一致しない場合だけ競合ダイアログを表示。
   - **端末のデータで上書き** → そのまま `cloudPush`。
   - **クラウドのデータを復元** → `user_data` / `achievements` を localStorage に書き戻して `loadUserData()`。
   - **統合（おすすめ）** → `mergeProgressData()` で合算。
4. 解決後に `cloudPush()` で `profiles.quick_stats` と `user_progress` を保存。

自動同期のタイミング: クイズ完走（`cloudPushSoon("quiz")`）、ショップ購入（`"shop"`）、装備変更（`"equip"`）、表示名・公開範囲の変更、手動「今すぐ同期」。1問ごとの保存では同期しない。

**Disk IO の間引き**（Supabase の Disk IO 予算対策）: ① `cloudPush()` は書き込み前に内容の指紋（`cloudPushFingerprint()`）を比べ、前回と同じなら読み取りも書き込みもしない（手動同期は必ず書く）。② `cloudPushSoon()` は前回の書き込みから 20 秒（`CLOUD_PUSH_MIN_INTERVAL_MS`）あける。③ タブを閉じる・裏に回すときは `flushCloudPush()`（`pagehide` / `beforeunload` / `visibilitychange`）で待たずに1回書く。④ `loadSocialData()` は 60 秒（`CLOUD_SOCIAL_CACHE_MS`）は読み直さない。承認・解除・申請などは `loadSocialData(true)` で強制取得する。

**書き込み前マージ**: `cloudPush()` は保存の直前にクラウドの `client_updated_at` を確認し、他端末が後から更新していれば**先に取り込んで統合**してから書き込む（`mergeNewerCloudIntoLocal`）。これがないと、別端末で進めた復習を古いローカルデータで上書きしてしまう。

### 12.3 統合（マージ）ルール

| 項目 | 扱い |
|---|---|
| `coins` / `exp` / 各種回数・`streak` | 大きい方 |
| `wordStats` | 単語ごとに「出題回数が多い方」、同数なら正解数が多い方 |
| `weakWords` | 和集合。同じ単語は **`lastReviewed` が新しい方**を正とし、同日なら `stage` が高い方 → `nextReview` が遅い方。ミス回数（`count`）は多い方を残す（`LeapCloudMerge.mergeWeakWord`）。※以前は `nextReview` が早い方を採用していたため、復習を進めた端末の結果が他端末の古いデータで巻き戻っていた |
| `graduatedWords` | 単語ごとに克服日の**遅い方**（max）を採用。克服日 ≥ `lastReviewed` の単語は `weakWords` に復活させない（克服後に間違え直していれば苦手に戻す） |
| `sm2Data` | 単語ごとに **`lastReviewed` が新しい方 → `repetitions` が多い方 → `interval` が長い方** を採用（`LeapCloudMerge.mergeSM2`）。EF は採用した側の値をそのまま使う |
| `expLog` / `correctLog` | 日付ごとに**大きい方（max）**を採用（週間ランキングの二重計上を避ける。`dailyLog` と同じ方針） |
| `totalCorrect` | 大きい方を採用し、統合後の `wordStats` の正解合計以上にする |
| `scoreHistory` | 結合して重複除去し、先頭 5 件 |
| `examHistory` | 結合して（subject・範囲・日付・正解数・出題数）で重複除去し、先頭 20 件 |
| `dailyLog` | 日付ごとに大きい方（max）を採用 |
| 所持称号・フレーム・アバター・実績 | 和集合 |
| `affixStats` | ラッシュは最大スコア、神経衰弱は手数が少ない方 |
| `prefix` / `suffix` / 装着中アイテム | 端末側を優先 |

### 12.4 フレンド機能

- 自分のフレンドコード（`LEAP-XXXX`）をコピー／招待リンク（`?friend=LEAP-XXXX`）で共有。招待リンクを開くとコード入力欄へ自動入力。
- コード検索 → 申請（`pending`）→ 相手が承認（`accepted`）で相互フレンド。拒否・申請取消・解除あり。重複申請は DB のユニーク制約で防止。
- フレンド一覧カード: アバター／フレーム／前称号＋後称号／Lv／連続学習日数／マスター率／通算正答率／実績解放状況。
- フレンドをタップ → `friend-detail-modal` に以下を表示（`accepted` のみ。RLS でも保証）。
  - 総合・LEAP 全体・古文全体・Part 1〜5 別・古文 1〜2 章別の「未学習／学習中／苦手／マスター」内訳とマスター率、累計解答・正解、最大コンボ。
  - 前称号（89）・後称号（84）・フレーム（27）・アバター（17）・実績（118）の解放率と獲得バッジ一覧。
  - 直近のプレイ履歴（`scoreHistory` 最大5件）、苦手単語 TOP10（`weakWords` ＋ 正答率60%未満の単語）、語源ラッシュ／接辞神経衰弱のベスト。
  - 苦手単語セットで自分がクイズに挑戦する導線（`startFriendWeakQuiz`）。
- **公開範囲**: `user_progress.share_detailed_logs`。`false` のときフレンドには集計率・バッジのみ表示し、履歴・苦手単語はロック表示。設定は「設定」タブから切替。
- **自分の詳細**: ホームの「⚙️ 設定・その他」→「📊 自分の詳細」、および「☁️ アカウント・同期」画面右上の「📊 自分の詳細」から、フレンド詳細と同じシート（`friend-detail-modal` + `renderFriendDetail`）を自分のローカルデータで表示する（`openSelfDetail`。ログイン不要）。このとき「解除」ボタンは隠す。
- **全国ランキング（R2 / R3）**: ランキングタブのスコープ切替（👥 フレンド / 🌏 全国）。全国は `get_leaderboard()` RPC の結果を並べ、期間（今週 / 今月）と EXP で順位を出す。Part セレクタ（全体＋LEAP Part 1〜5＋古文 1〜5章）を選ぶと「その Part の通算正解数」で並ぶ。順位付けは **`profiles.quick_stats` の公開集計だけ**を使い、`user_progress` の生データは返さない。集計項目は `exp` / `weekExp` / `monthExp` / `weekCorrect` / `monthCorrect`（`correctLog` 由来。旧データの日は `expLog ÷ 10`） / `partStats`（`{ "leap:1": {answered, correct} }`）に加え、シーズン制（R4）用の `seasonKey` / `seasonExp`（今シーズンのEXP）と `prevSeasonKey` / `prevSeasonExp`（直前シーズンのEXP）で、同期時に `js/leaderboard.js`（`LeapLeaderboard.quickStatsExtras`）が計算して `buildCloudQuickStats()` に渡す。
- **シーズン制・階級（R4）**: シーズンは暦の四半期（日本時間・`2026 Q4` など）。`supabase/migration_rank_seasons.sql` の `rank_seasons` / `rank_season_awards` と RPC `get_rank_season_status` / `claim_rank_season_award` で管理する。階級は今週の全国EXP上位％で決定（👑マスター上位1%・💎プラチナ上位5%・🥇ゴールド上位15%・🥈シルバー上位35%・🥉ブロンズ）。ランキングタブ上部の `#ranking-season-card`（`renderSeasonCard`）にシーズン名・残り日数・現在の階級・週間順位/上位％・シーズンEXP/順位を表示する。直前シーズンの最終シーズンEXPがゴールド以上なら RPC で限定前称号（`pre_season_master`「頂点を極めし」/`pre_season_platinum`「白金の」/`pre_season_gold`「黄金の」）を受け取り、`userData.purchasedPrefixes` に追加してクラウド同期する。称号はショップで「シーズン称号」として表示され、購入不可。**既存プロジェクトでは `supabase/migration_rank_seasons.sql` の実行が必要**（SQL未適用時はランキング上部に案内を表示）。
- **全国ランキングの表示**: 未ログイン時はログイン導線、SQL未適用時は適用案内を出す。**既存プロジェクトでは `supabase/migration_leaderboard.sql` の実行が必要**。関数を更新したら必ず本番DBへ再実行する（古い版のままだと `p_metric='correct'` が ELSE に落ち、正解数の欄に累計EXPが出る）。全国一覧の名前は `LeapLeaderboard.displayNameOf()` で組み立て、`display_name` に称号が入っている旧データでも二重表示しない。
- **サービス内の結果共有**: 結果画面の「👥 フレンドに共有」→ フレンド選択シート（`share-result-modal`）→ `sendResultShare` で `userData.sharedResults` に追加し `cloudPush("share")`。ログイン中の通常クイズではあわせて `friend_battles` を作成し、`entry.battleByUser` に宛先ごとの対戦 ID を保存する（B5）。受信側は「📥 共有」タブに一覧表示し、未読バッジ（`LEAP_SHARED_RESULTS_SEEN_V1`）と、対戦がある場合は「⚔️ 同じ問題で対戦する」（`startFriendBattle`）／結果表示、無い場合・SQL未適用時は従来の「⚔️ 同じ範囲で挑戦する」（`startSharedResultChallenge`）を提供。未ログイン時はURL挑戦状のコピーにフォールバックする。

### 12.5 DB / RLS（`supabase/schema.sql`）

| テーブル | 主な列 | RLS |
|---|---|---|
| `profiles` | `id`(auth.users FK), `friend_code` unique, `display_name`, `equipped_avatar/frame`, `prefix/suffix`, `quick_stats` jsonb, `updated_at` | 認証済みは SELECT 可。INSERT/UPDATE/DELETE は本人のみ |
| `friendships` | `id`, `requester_id`, `addressee_id`, `status` (pending/accepted), 日時 | 当事者のみ SELECT/DELETE。INSERT は requester 本人。UPDATE（承認）は addressee のみ |
| `user_progress` | `user_id` PK, `user_data` jsonb, `achievements` jsonb, `share_detailed_logs`, `client_updated_at`, `updated_at` | 書き込みは本人のみ。SELECT は本人または `accepted` フレンド |
| `friend_praises` | `id`, `from_id`, `to_id`, `month`（`YYYY-MM`）, `created_at`。`(from_id, to_id, month)` で一意 | SELECT は当事者（送信者・受信者）のみ。INSERT は本人が承認済みフレンドへ送る場合のみ。UPDATE/DELETE は不可（`supabase/migration_friend_praises.sql`） |
| `friend_goals` | `id`, `creator_id`, `partner_id`, `target_type` (questions/correct/streak), `target_value`, `progress_creator`, `progress_partner`, `status` (active/completed/expired/cancelled), `rewarded_creator`, `rewarded_partner`, `created_at`, `expires_at` | SELECT は当事者のみ。INSERT は作成者本人・初期進捗0・active のみ。UPDATE ポリシーは無し（進捗・状態は security definer の `advance_friend_goal` / `claim_friend_goal_reward` / `cancel_friend_goal` だけが変更できる）（`supabase/migration_friend_goals.sql`） |
| `friend_battles` | `id`, `challenger_id`, `opponent_id`, `subject`, `range_label`, `question_ids` int[], `status` (pending/accepted/completed/expired/declined), `challenger_score`, `challenger_elapsed`, `challenger_at`, `opponent_score`, `opponent_elapsed`, `opponent_at`, `winner_id`, `rewarded_challenger`, `rewarded_opponent`, `created_at`, `expires_at` | SELECT は当事者のみ。INSERT は挑戦者本人・1〜1000問セット・pending のみ。UPDATE ポリシーは無し（承諾・断り・結果送信・報酬受取は security definer の `accept_friend_battle` / `decline_friend_battle` / `submit_friend_battle_result` / `claim_friend_battle_reward` だけ）（`supabase/migration_friend_battles.sql`） |
| `rank_seasons` | `id`, `name`, `season_key`, `start_at`, `end_at`, `created_at`（2025 Q1〜2027 Q4 をシード） | SELECT はログイン済み全員。書き込みポリシー無し（管理者が SQL Editor で管理）（`supabase/migration_rank_seasons.sql`） |
| `rank_season_awards` | `season_id`, `user_id`, `tier` (master/platinum/gold), `prefix_id`, `claimed_at`（主キー `season_id, user_id`） | SELECT は本人的み。INSERT/UPDATE ポリシー無し（付与は security definer の `claim_rank_season_award` だけ）（`supabase/migration_rank_seasons.sql`） |
| `friend_teams` | `id`, `name`（1〜24文字）, `owner_id`, `invite_code`（一意な6文字）, `created_at` | RLS 有効・ポリシー無し（直接アクセス不可）。作成・参加・退出・一覧は security definer の `create_friend_team` / `join_friend_team` / `leave_friend_team` / `get_team_leaderboard` だけ（`supabase/migration_friend_teams.sql`） |
| `friend_team_members` | `team_id`, `user_id`（一意＝1人1チーム）, `joined_at`（主キー `team_id, user_id`） | RLS 有効・ポリシー無し（直接アクセス不可）。最大3人まで RPC が制限（`supabase/migration_friend_teams.sql`） |
| `battle_rooms` | `id`, `host_id`, `guest_id`, `subject`, `range_label`, `question_ids` int[], `status` (waiting/ready/playing/completed/cancelled/expired), `host_score`, `host_elapsed`, `host_at`, `guest_score`, `guest_elapsed`, `guest_at`, `winner_id`, `started_at`, `created_at`, `expires_at`（1時間） | SELECT は参加者のみ。INSERT/UPDATE/DELETE ポリシー無し（作成・参加・開始・結果送信・キャンセルは security definer の `create_battle_room` / `join_battle_room` / `start_battle_room` / `submit_battle_room_result` / `cancel_battle_room` だけ）。Realtime の `postgres_changes` 用に `supabase_realtime` へ追加（`supabase/migration_realtime_battles.sql`） |
| `mock_exams` | `id`, `title`, `subject` (leap/kobun), `range_label`, `question_ids` int[], `expected_rates` float8[], `start_at`, `end_at`, `duration_sec` (既定1500), `created_at` | 認証済みは SELECT 可（開催回マスタ）。未ログインへは公開 RPC `get_mock_exam_schedule()` 経由で開催日時・問題数のみ公開 |
| `mock_exam_entries` | `id`, `exam_id`, `user_id`, `choices` jsonb（第1〜第5志望）, `updated_at`。`(exam_id,user_id)` unique | 本人のみ SELECT / INSERT / UPDATE / DELETE |
| `mock_exam_results` | `id`, `exam_id`, `user_id`, `score`, `total`, `elapsed_sec`, `answers` jsonb, `is_late`, `submitted_at`。`(exam_id,user_id)` unique | 本人のみ INSERT / SELECT（UPDATE/DELETE 不可） |
| `admin_users` | `user_id`（auth.users FK・PK）, `note`, `created_at` | RLS 有効・ポリシーなし。`security definer` の `is_admin()` からのみ参照でき、anon / authenticated は直接読めない |

管理者の運用は `supabase/admin_roles.sql` の RPC で行う（`schema.sql` 適用後に実行）。

| RPC | 権限 | 内容 |
|---|---|---|
| `admin_list_members(p_search)` | 管理者のみ | `auth.users` を UID・メール・表示名で検索し、`providers`（`custom:line` / `google` / `email`）と `is_admin` を返す。メールが NULL の LINE ユーザーも扱える |
| `admin_grant(p_user_id, p_note)` | 管理者のみ | UID を指定して `admin_users` に追加。存在しない UID は `23503` |
| `admin_revoke(p_user_id)` | 管理者のみ | 解除。最後の1人は `23514` で拒否 |
| `admin_claim_first()` | ログイン済み本人 | `admin_users` が空のときだけ自分を最初の管理者にする（メールの insert が使えない LINE ユーザー向けのブートストラップ）。既に管理者がいれば `false` |
| `announcements` | `id`, `title`(120), `body`(4000), `level`(info/warning/success), `pinned`, `published_at`, `expires_at`, `created_by`, 日時 | anon / authenticated は**公開期間内のみ** SELECT。管理者は全件の SELECT/INSERT/UPDATE/DELETE |
| `feedback` | `id`, `category`(opinion/request/bug/praise/other), `body`(2000), `rating`(1〜5), `page`, `subject`, `user_id`, `contact`, `client_token`, `status`(new/reading/done/archived), `admin_note`, 日時 | 管理者のみ SELECT/UPDATE/DELETE。**直接 INSERT は不可**で、投稿は `submit_feedback()` RPC 経由 |

#### 模試の公開スケジュール RPC `get_mock_exam_schedule()`

`security definer`（`mock_exams` の RLS を変えずに未ログインへスケジュールを公開）。`grant execute ... to anon, authenticated`。

- 返す列: `id`, `title`, `subject`, `range_label`, `question_ids`, `expected_rates`, `question_count`, `start_at`, `end_at`, `duration_sec`（新しい順に最大 30 件）。
- `question_ids` / `expected_rates` は **受験時間枠内（`start_at <= now() <= end_at`）だけ**返し、開始前のネタバレを防ぐ。問題数は常に `question_count` で返す。
- 未適用のプロジェクトでは RPC が `PGRST202` を返し、フロントはログイン時の `mock_exams` 直接 SELECT → オフライン練習模試の順にフォールバックする。

#### 模試の集計 RPC `get_mock_exam_report(p_exam_id uuid)`

`security definer`（他ユーザーの生データは返さない）。`is_late = false` の提出だけを正規受験として集計する。

- `stats`: `n`（正規受験者数）, `n_all`, `n_late`, `mean`, `trimmed_mean`, `theory_mean`, `hybrid_mean`, `sd_sample`, `sd_effective`, `provisional`。
- `me`: 自分の `result` / `rank` / `percentile` / `deviation`。
- `groups`: 自分の各志望 `groupId` ごとの `applicants`, `avgScore`, `myRank`, `percentileWithin`, `unit`, `unitLabel`, `provisional`。母数 < 5 なら「同tier」→「同category」→「全体」へフォールバックし、`unitLabel` に集計単位を明示。
- `allGroups`: エントリー済みの全大学×文理群の志望者数・平均・最高点（終了後の目安一覧）。

**ハイブリッド偏差値の計算**（少人数のブレ対策）:

1. 理論平均 = Σ `expected_rates`（SQL では未設定・不正値を 0.55 で補完。RPC が使えないときのフロント参考値では `wordStats` の正答率を使い、なければ 0.55）。
2. 標本平均は N ≥ 8 のとき上下10%を除いたトリム平均。
3. ハイブリッド平均 μ = w·標本平均 + (1−w)·理論平均（w = N / (N + 8)）。
4. 標準偏差は 標本SD と 理論SD = √(n·p̄·(1−p̄)) を同じ重みで混合し、下限 `max(total×0.06, 2.0)`・上限 `max(total×0.35, 下限)` でクリップ。
5. 偏差値 = clamp(50 + 10·(得点−μ)/SD_eff, 25, 75)。
6. N < 5 は `provisional = true`（暫定・参考値）。

`supabase/schema.sql` には動作確認用にサンプル開催回（`00000000-0000-4000-8000-000000000001`、ID 1〜50・50問・25分）を `on conflict do nothing` で入れてある。日時はインストール時からの相対（開始 +1日 / 終了 +14日）なので、本番では適宜差し替える。

- `(least(requester_id, addressee_id), greatest(...))` のユニークインデックスで双方向の重複を防止。
- `auth.users` の INSERT トリガー `leap_handle_new_user()` がプロフィールとフレンドコードを自動作成。
- フレンドコード生成は `leap_new_friend_code()`（`LEAP-` + 英数字4桁、衝突回避ループ）。
- クライアント側でもプロフィールが無い場合に作成するフォールバックあり。
- 詳細ログの非公開はアプリ側の表示制御（RLS はフレンドに `user_progress` 全体を許可するため、機密度が高い拡張をする場合はビュー／RPC 化を検討）。

### 12.6 意見箱・お知らせ・管理ダッシュボード（Phase 1）

#### 公開側（`index.html`）

- **お知らせ**: ホーム上部に公開期間内の最新2件を表示（`pinned` → `published_at` の順）。「すべて見る」で `announcements-modal` に全件表示。未読は `LEAP_ANNOUNCEMENTS_SEEN_V1` で管理し、NEW バッジを出す。ホームの行には「模試へ」ボタンを付けない（行全体をタップで一覧を開く）。ダークモードでは面を暗いスレートにし、日付などの琥珀色文字を明るい琥珀色にする（`#home-announcements`）。**Supabase 未設定時・取得失敗時は何も表示しない**（静的フォールバックなし）。
- **データの誤り報告（🚩）**: 単語詳細シートの 🚩、本誌ビューの各単語カード、結果画面の誤答一覧から `content-report-modal` を開き、種別（語義／例文／読み・表記／その他）と任意コメント（最大500字）を送る。送信は**意見箱と同じ `submit_feedback` RPC** を使い、`category=bug`・`page=word:<単語ID>`・`subject=content:<種別>` を自動で付ける（DB の変更は不要。`admin.html` の意見一覧に page/subject が出るので、そのまま仕分けできる）。本文は `js/content-report.js`（`LeapContentReport.build`、DOM 非依存）が「単語名・章/Part・種別・コメント」を組み立てる。Supabase 未設定・オフラインのときは「コピー」で文面をコピーし、ご意見箱から送る導線にする。レート制限は意見箱と同じ（`LEAP_FEEDBACK_CLIENT_TOKEN_V1` を共用）。
- **意見箱**: ホーム下部・設定シート・模試成績表の3か所から `feedback-modal` を開く。種別（感想/要望/不具合/称賛/その他）、本文（最大2,000字）、★1〜5（任意）、連絡先（任意）、自動添付（表示中の画面名・教科・UA）。下書きは `LEAP_FEEDBACK_DRAFT_V1` に保存。
- **未ログインでも投稿可**。未設定・オフライン時は送信ボタンを案内に切り替え、「文面をコピー」で定型文をクリップボードへ。
- 投稿は `rpc("submit_feedback", ...)` を呼ぶだけ。テーブルへの直接 INSERT 権限は anon に与えない。
- **管理者向けの未対応通知**: ホームの `#home-admin-feedback` に、`feedback` の `status in ('new', 'reading')` 件数を表示する（`renderAdminFeedbackNotice`）。`feedback` の SELECT は `is_admin()` の RLS しか通らないため、**管理者以外は 0 件＝バナー非表示**（専用 RPC なし・件数のみ）。ログイン／同期時（`renderCloudAccount`）とホーム表示時（`navigate`）に更新し、「開く」で `./admin.html#feedback`（管理画面の意見箱タブ）へ遷移する（`applyHashTab`）。
- **新着の通知**: 管理者がログインしているとき、新しいご意見が届くと知らせる。①公開側（`index.html`）は `renderAdminFeedbackNotice` が未対応の最新5件も取得し、`LEAP_ADMIN_FEEDBACK_SEEN_V1` より新しい意見があれば `showToast` と `LEAP_NOTIFICATION.showNotification`（通知許可済みのとき）で通知する。②管理画面（`admin.html` / `js/admin.js`）は1分ごとに意見箱を取り直し（ページ表示中のみ）、新着があればトースト・ブラウザ通知・意見箱タブのバッジ・タイトルの `(n)` で知らせる。`#fb-notify-btn` でブラウザ通知の ON/OFF（`LEAP_ADMIN_FEEDBACK_NOTIFY_V1`、既定 ON）。既読位置は両画面で同じキーを共有するので二重には通知せず、初回（未記録）は基準を作るだけで通知しない。

#### 投稿 RPC `submit_feedback(p_category, p_body, p_rating, p_page, p_subject, p_contact, p_client_token, p_honeypot)`

`security definer`。戻り値は `{ ok: true }` または `{ ok: false, error }`。

| 検証 | 内容 |
|---|---|
| 本文 | 1〜2,000文字（trim 後）。空は `empty`、超過は `too_long` |
| 種別 | 5種以外は `other` に丸める |
| 評価 | `null` または 1〜5（範囲外は `bad_rating`） |
| ハニーポット | `p_honeypot` に値があれば**保存せず** `{ ok: true }` を返す（ボットに検知させない） |
| レート制限 | 同一 `client_token` で 5件/時、ログイン済みは `user_id` で 10件/時。超過は `rate_limited` |
| 列の上限 | `page` 120字 / `subject` 20字 / `contact` 200字に切り詰め |

#### 管理画面（`admin.html` ＋ `js/admin.js`）

- `noindex, nofollow`。`sw.js` は `admin.html` と `js/admin.js` を Network-First（オンライン時は常に最新、オフライン時のみキャッシュ）にし、古い JS が新しい HTML と組み合わさってタブが無反応になるのを防ぐ。`admin.html` 側でも `js/admin.js?v=<APP_VER>` としてブラウザキャッシュを回避する。
- Supabase Auth（**メール＋パスワード**または**LINE**）でログイン → `rpc("is_admin")` が `true` のときだけ画面を表示。権限がない場合はサインアウトせず、「初回セットアップ: このアカウントを最初の管理者にする」（`admin_claim_first`）を表示する。フロント側のパスワード判定は行わない。
- **👤 管理者タブ**: `admin_list_members` でユーザーを検索（UID・メール・表示名）し、その場で付与／解除できる。LINE ユーザーは「LINE」バッジと「メールなし」表示になり、UID をコピーして共有できる。UID を直接入力して付与する欄もある（Supabase Dashboard で確認した UUID 用）。
- **模試管理**:
  - **新規模試作成**: タイトル、科目（LEAP/古文）、出題範囲プリセット（全範囲/Part 1〜2/Part 3〜4/Part別）、問題数（25/50/100問）、単語の自動抽出（シャッフル＋ソート、理論正答率 `expected_rates` 自動生成）、開催開始・終了日時、制限時間（15〜40分）を設定して公開。既存模試の編集・削除も可能。
  - **模試一覧＆過去成績アーカイブ**: 開催前・開催中・終了済みの模試一覧。エントリー数、受験者数（提出総数・正規受験・遅延受験）、平均点（正答率）、最高点/最低点、平均所要時間を集約表示。
  - **受験者一覧・成績詳細**: 模試ごとの受験者詳細アコーディオン。表示名・フレンドコード・得点・正答率・所要時間・提出日時・区分（正規/遅延）を一覧表示。
- **お知らせ**: 作成・編集・削除、種別、ピン留め、公開日時（未来＝公開予約）、掲載終了日時。公開中／公開予定／掲載終了を一覧に表示。
- **意見箱**: 全件（最大300件）を新しい順に表示。種別・状態・キーワードで絞り込み、状態（新規/確認中/対応済み/アーカイブ）と管理メモを保存。管理メモはユーザーには公開されない。
- 破壊的操作（削除）は画面内の確認ダイアログを挟む。

#### 管理者アカウントの作成

`admin.html` は**メール＋パスワード**と**LINE**の両方でログインできる。管理者にする人は、事前にアプリ（または管理画面）へ一度ログインして `auth.users` に行がある状態にしておく。

- 最初の1人: `supabase/admin_roles.sql` を実行したうえで `admin.html` にログインし、「初回セットアップ: このアカウントを最初の管理者にする」を押す（`admin_users` が空のときだけ成功する）。
- 2人目以降: 既存の管理者が「👤 管理者」タブで UID・メール・表示名を検索して付与する。LINE ユーザーはメールアドレスを持たないため、**UID か表示名で付与する**（メールでの `insert ... where email = ...` は 0 行になる）。

1. Supabase Dashboard 左メニューの **Authentication** を開く。
2. 上部タブの **Users** を開く。
3. 右上の **Add user**（または **Create user**）→ **Create new user** を選ぶ。
4. 次を入力して作成する。
   - **Email** … 管理者のメールアドレス（例: `admin@example.com`）
   - **Password** … 管理者パスワード（6文字以上。ここで決めた値を `admin.html` のログインで使う）
   - **Auto Confirm User**（または **Auto Confirm User?**）… **ON**
     - OFF のままだと「Email not confirmed」でログインできない。ON を忘れた場合は Users 一覧のユーザー詳細から確認（Confirm）する。
5. 作成後、**Users 一覧に表示されるそのユーザーの UID（UUID）をコピー**する。
   - 一覧のユーザーをクリックすると詳細に `User UID` が表示される。
6. SQL Editor で、その UID を許可リスト `admin_users` に追加する。

   ```sql
   -- UID を直接指定（LINE ユーザーなどメールが無い場合もこれを使う）
   insert into public.admin_users (user_id)
   values ('ここにUID')
   on conflict (user_id) do nothing;

   -- メールアドレスから追加（メールを持つアカウントのみ）
   -- insert into public.admin_users (user_id)
   -- select id from auth.users where email = 'admin@example.com';
   ```

   `supabase/admin_roles.sql` を実行済みなら、SQL を書かずに管理画面の「👤 管理者」タブから付与するのが簡単。

7. 登録できたか確認する。

   ```sql
   select u.email, a.user_id, a.created_at
     from public.admin_users a
     join auth.users u on u.id = a.user_id;
   ```

8. `admin.html` を開き、手順4のメールアドレスとパスワードでログインする。

**つまずきやすい点**

- `insert` したのに 0 行 → メールアドレスの綴り・大文字小文字が違う。`select id, email from auth.users;` で実際の値を確認する。
- `violates foreign key constraint` → `admin_users` は `auth.users` にしか追加できない。先に手順3でユーザーを作る（`profiles` ではない）。
- 「メールアドレスまたはパスワードが違います」→ パスワード誤り、またはメール未確認。Users で確認状態を見る。
- 「このアカウントには管理者権限がありません」→ 手順6の `insert` が未実行、または UID が別ユーザーのもの。手順7で確認する。
- 既存の Google / LINE アカウントを管理者にしたい場合は、その UID を `admin_users` に入れれば権限は付く。`admin.html` にも LINE ログインボタンがあるため、同じ LINE アカウントで管理画面に入れる（初回は Supabase の Redirect URLs に `admin.html` の URL を含めること）。
- LINE ユーザーをメールで追加しようとして 0 行になる → LINE は `auth.users.email` が NULL。UID 指定か「👤 管理者」タブを使う。

> パスワードはリポジトリ・`supabase_config.js`・チャットに書かない。`admin_users` から行を消せば即座に権限を失う。

> **デッドロック（40P01）が出たとき**: 稼働中のアプリが `profiles` などを読み、`schema.sql` 全体の `alter table` / ポリシー再作成とロックを奪い合うと発生する。デッドロックしたトランザクションは全ロールバックされるので、アプリのタブを閉じて書き込みを止め、`migration_community.sql`（Phase 1 追加分のみ）を実行し直せばよい。

> **`column "pinned" does not exist` が出たとき**: 以前の実行が途中で止まって `announcements` / `feedback` が古い定義のまま残っている。移行SQLは `create table if not exists` の後に `add column if not exists` で不足列を補修してから索引・ポリシーを作るため、テーブルを削除せずにそのまま再実行してよい。

### 12.7 セットアップ手順（要約）

詳細・画面ごとの操作・トラブルシューティングは **`docs/SUPABASE_SETUP.md`** に集約している。

1. Supabase でプロジェクト作成 → **SQL Editor** で `supabase/schema.sql` を実行。
   **既存プロジェクトに Phase 1 だけを追加する場合は、`schema.sql` 全体ではなく `supabase/migration_community.sql` を実行する**（既存テーブルのロックを取らず、デッドロックを避けられる）。
   全国ランキングを使う場合は **`supabase/migration_leaderboard.sql`** も実行する（`get_leaderboard()` を作成。何度実行しても可）。
   シーズン制・階級（R4）を使う場合は **`supabase/migration_rank_seasons.sql`** も実行する（`rank_seasons` / `rank_season_awards` と RPC `get_rank_season_status` / `claim_rank_season_award` を作成。何度実行しても可）。
   リアルタイム対戦（B2）を使う場合は **`supabase/migration_realtime_battles.sql`** も実行する（`battle_rooms` と RPC、Realtime 配信用の publication 設定を作成。何度実行しても可）。
   チーム対抗戦（B8）を使う場合は **`supabase/migration_friend_teams.sql`** も実行する（`friend_teams` / `friend_team_members` と RPC を作成。何度実行しても可）。
2. **Project Settings → API** の Project URL と anon / publishable key を **`supabase_config.js`** に設定（`index.html` と `admin.html` が共有。`service_role` は使わない）。
3. **Authentication → URL Configuration** に Site URL（本番）と Redirect URLs（`https://本番/**`, `https://*.vercel.app/**`, `http://localhost:8000/**`）を登録。
4. **Authentication → Sign In / Providers → Google** を有効化。Google Cloud の OAuth クライアント（Web）で Authorized redirect URI に `https://<project-ref>.supabase.co/auth/v1/callback` を登録し、Client ID / Secret を貼る。
5. **LINE ログイン**: LINE Developers で「LINE ログイン」チャネル（ウェブアプリ）を作成し、コールバック URL に Supabase の Callback URL を登録。Supabase の **Custom OAuth Providers → New Provider → Manual** で以下を作成する。

   | 項目 | 値 |
   |---|---|
   | Identifier | `custom:line` |
   | Authorization URL | `https://access.line.me/oauth2/v2.1/authorize` |
   | Token URL | `https://api.line.me/oauth2/v2.1/token` |
   | UserInfo URL | `https://api.line.me/oauth2/v2.1/userinfo` |
   | Scopes | `openid profile`（メール取得承認済みなら `email` も） |
   | Allow users without email | ON |

   ※ LINE の Web ログインは ID Token が HS256 のため OIDC 自動 discovery では検証に失敗する。必ず Manual 構成にする。
6. 管理者を使う場合は `supabase/admin_roles.sql` を実行し、§12.6 の手順で `admin_users` に UID を追加する（LINE ユーザーはメールではなく UID で追加）。
7. `APP_VER` / `sw.js` の `CACHE` を更新してデプロイ。

---

## 13. ファイル構成

```
/
├── index.html                 アプリ本体（HTML + マークアップ）
├── admin.html                 管理者ダッシュボード（noindex・ログイン／お知らせ／御意見）
├── supabase_config.js        Supabase の公開設定（index.html と admin.html で共有）
├── js/
│   ├── core.js               アプリ基盤（称号・アイテムのマスタ、ゾーン、画面遷移、確認ダイアログ、escapeHtml）
│   ├── user-state.js         ユーザー状態・レベル/EXP・ホーム画面・学習データ管理（Phase 4 ⑪）
│   ├── games-affix.js        語源ラッシュ・接辞神経衰弱・リーダー/読解ビュー（Phase 4 ⑪）
│   ├── home-view.js          苦手単語・結果共有・設定・コミュニティ・バックアップ・モーダル制御（Phase 4 ⑪）
│   ├── app-init.js           TTS・ダークモード・PWA・アップデート情報・DOMContentLoaded初期化（Phase 4 ⑪）
│   ├── mock-exam.js          全国一斉模試（スケジュール・エントリー・受験・成績表・共有リンク・端末内保存）
│   ├── mock-worker.js        模試の能力値推定（3PL/EAP）を実行する Web Worker
│   ├── cloud-merge.js        苦手単語・克服記録のマージ規則（DOM 非依存）
│   ├── cloud-sync.js         Supabase 認証・クラウド同期・フレンド・共有・お知らせ／意見箱（クライアント側）
│   ├── leaderboard.js        全国ランキング用の公開集計（EXP・週間/月間EXP・Part別／DOM 非依存）
│   ├── quiz-resume.js        「つづきから」の保存データ（形式・検証・上書き可否）を扱う DOM 非依存モジュール
│   ├── quiz-engine.js        出題エンジン（範囲・Part選択、クイズ本体、採点、タイマー、到達度テスト、デイリーチャレンジ、忘却曲線、学習記録の集計）
│   ├── ui-stats-dict.js      単語辞典・単語詳細・参考資料・実績・ショップの描画と操作
│   ├── dict-book.js          単語辞典の本誌ビュー（見開き・ページめくり）
│   ├── content-report.js     データの誤り報告の本文組み立て（DOM 非依存・submit_feedback を利用）
│   ├── chunk-quiz.js         チャンク特化クイズの生成・選択肢（DOM 非依存・「頻出」コラムを解析）
│   ├── notification.js       学習リマインダー通知（Web Notification・定期チェック・権限管理）
│   ├── team-battle.js        チーム対抗戦の正規化・順位・参加可否（DOM 非依存）
│   ├── friend-battles.js     非同期1対1対戦の正規化・勝敗・報酬・週間リーグ（DOM 非依存）
│   ├── realtime-battle.js    リアルタイム対戦のルーム正規化・参加判定（DOM 非依存）
│   └── admin.js              管理画面のロジック（Auth・announcements・feedback）
├── assets/
│   └── css/app.css            アプリ固有 CSS（旧 index.html 内の <style> ほか）
├── manifest.json              PWA マニフェスト
├── sw.js                      Service Worker（キャッシュ leap-v141 / Network-First）
├── words_data.js              LEAP_WORDS_DATA（2,300語）
├── examples_data.js           LEAP_WORD_DETAILS（2,300語）+ LEAP_EXAMPLE_DATA（2,000語）
├── reference_data.js          LEAP_REFERENCE_DATA（5章）
├── affix_data.js              AFFIX_DATA（接頭辞16 + 接尾辞16、132語根）
├── mock_schools_data.js       MOCK_UNIV_GROUPS / MOCK_FACULTIES（全国一斉模試の志望校マスタ）
├── difficulty_data.js         LEAP_DIFFICULTY（Part 別の難易度 b・個別上書き）
├── updates_data.js            LEAP_UPDATES（アプリ内「アップデート情報」の履歴）
├── kobun/
│   ├── kobun_words_data.js    KOBUN_WORDS_DATA（330語）+ KOBUN_PARTS
│   ├── kobun_details_data.js  KOBUN_WORD_DETAILS（330語・例文698件。build_kobun_details.js + build_kobun_294_330.js の生成物）
│   ├── kobun_config.js        未使用の設定足場（enabled=false）
│   └── kobun_loader.js        未使用の統合ヘルパー（window.KOBUN）
├── tests/
│   ├── resume.test.js        「つづきから」の保存・検証・上書き可否の単体テスト
│   ├── examples-data.test.js 例文・単語詳細データの整合性検査テスト
│   └── cloud-merge.test.js   苦手単語・克服記録のクラウド統合の単体テスト
├── docs/
│   ├── 古文単語330_追加構想.md  古文5章330語の設計・実装手順メモ
│   ├── SUPABASE_SETUP.md      Supabase / Google / LINE ログインの詳細設定手順
│   └── ファイル分割計画.md    index.html を段階分割する手順（模試・クラウドの分離まで完了）
├── LEAP単語データ/
│   ├── 001_101.txt … 2001_2300.txt   元テキスト（語義・IPA・コラム）
├── 古文単語データ/
│   ├── 001_015.txt … 313_330.txt     元テキスト（見出し・訳語・解説・入試・関連・例文）
│   ├── code_artifact.txt             参考資料の元テキスト
│   └── words.json                    英単語 JSON
├── supabase/
│   ├── schema.sql             Supabase のテーブル・RLS・トリガー（新規プロジェクトはこれを実行）
│   ├── migration_community.sql  既存プロジェクト向け Phase 1 追加分のみの移行SQL
│   ├── migration_mock_public.sql  模試の公開スケジュールRPC（未ログイン受験用）
│   ├── migration_leaderboard.sql  全国・Part別ランキングRPC（get_leaderboard）
│   ├── migration_rank_seasons.sql  シーズン制・階級（rank_seasons / rank_season_awards / RPC）
│   ├── migration_realtime_battles.sql  リアルタイム対戦（battle_rooms / RPC / Realtime）
│   └── migration_friend_teams.sql      チーム対抗戦（friend_teams / friend_team_members / RPC）
├── patches/                   データ生成・一括改修スクリプト（開発用、実行は任意）
├── favicon.png / icon.svg / icon-192.png / icon-512.png / apple-touch-icon.png
└── SERVICE.md                 このファイル（サービス全体仕様・更新履歴）
```

### `patches/` の役割

| ファイル | 役割 |
|---|---|
| `build_leap_data.js` | `LEAP単語データ/*.txt` → `words_data.js` / `examples_data.js` を生成するビルドスクリプト（`node patches/build_leap_data.js`） |
| `analyze_ja_highlight.js` | 例文和訳のハイライト崩れ（和訳全体が強調される例）を検出 |
| `ja_highlight_overrides.json` | 上記の手動補正データ |
| `alert_to_dialog.py` | `alert()` をサイト内ダイアログへ置換 |
| `site_confirm_dialog.py` / `shop_confirm.py` | 確認ダイアログ導入・ショップ購入確認 |
| `dark_contrast_fix.py` | ダークモードのコントラスト一括調整 |
| `learning_status_filter.py` | 学習状況フィルタ（未学習/苦手/学習中/マスター）導入 |
| `multifilter_zone_achievements.py` | 辞典の複数選択フィルタ・ゾーン対応・実績追加 |
| `kobun_zone.py` | 古文ゾーン導入 |
| `zone_tts_weak_fix.py` | ゾーン別読み上げ・苦手リスト調整 |

> これらは過去の一括改修を再現するための記録。**現在の `index.html` に再度流すと二重適用になる**ため、通常は実行しない。

---

## 14. 開発・確認手順

```bash
# 依存パッケージなし。静的配信のみ。
python3 -m http.server 8000        # または任意の静的サーバー
# → http://localhost:8000/

# データ再生成（元テキストを変えた場合）
node patches/build_leap_data.js

# ロジックの単体テスト（依存パッケージなし）
node tests/resume.test.js       # つづきからの保存・上書き可否
node tests/examples-data.test.js # 単語詳細・例文データの整合性
node tests/cloud-merge.test.js  # 苦手単語・克服記録のクラウド統合
```

- 動作確認の観点: ホーム表示 → 範囲選択 → クイズ → 結果 → 辞典 → ショップ → 実績 → ダークモード → リロード後も進捗保持 → オフライン再訪。
- `localStorage` を消せば初期状態に戻る（実機ではサイトデータ削除）。
- Service Worker の更新が絡むため、変更確認時はハードリロードまたは `CACHE`/`APP_VER` の更新を行う。

### データを追加するとき

1. 英単語: `LEAP単語データ/` の元テキストを更新 → `node patches/build_leap_data.js` → `words_data.js` / `examples_data.js` を差し替え。Part 範囲を超える場合は `LEAP_PARTS` とカスタム範囲の `max` も更新。
2. 古文: `古文単語データ/*.txt` を更新 → `node patches/build_kobun_details.js` → `kobun/kobun_details_data.js` を差し替え。語を増やす場合は `kobun/kobun_words_data.js` に追記（`id = 10000 + 冊内番号`、`part` は章）し、`KOBUN_PARTS` も更新。
3. 接辞: `affix_data.js` にグループ追加（`affix`, `meaning`, `note`, `roots[]`）。
4. 参考資料: `reference_data.js` に章追加（`title`, `subtitle`, `words`, `blocks`）。
5. いずれも `sw.js` の `ASSETS` と `CACHE` 名、`index.html` の `APP_VER` を更新し、**この SERVICE.md を更新**する。

---

## 15. 既知の制約・注意点

- **クラウドは任意**。`supabase_config.js` 未設定なら端末間同期・フレンド・お知らせ・意見箱の送信は使えない（localStorage のみ）。設定してもログインしなければ従来どおり。
- **localStorage を消すと未同期の進捗は消える**（手動エクスポート機能はなし）。ログイン済みならクラウドから復元できる。
- **Supabase の通信は Service Worker でキャッシュしない**（Network-Only）。オフライン中の同期は失敗し、次回オンライン時の操作で再送される。
- **LINE ログインは追加設定が必要**。Supabase に `custom:line` の Custom OAuth Provider を作らないとボタンからログインできない（未設定時はエラーダイアログで案内）。
- 詳細ログの非公開（`share_detailed_logs`）はアプリ側の表示制御。RLS は承認済みフレンドに `user_progress` 全体を許可する。
- `index.html` のアプリ本体 JS は Phase 4 ⑪ で `js/user-state.js` → `js/games-affix.js` → `js/home-view.js` → `js/app-init.js` の4ファイルに分割した（クラシックスクリプトとして順に読み込み、`DOMContentLoaded` 初期化は `app-init.js` の最後）。**トップレベルの宣言名をファイル間で重複させない**（`const` 重複は全画面停止につながる）。
- 設定シート（`settings-modal`）の「データ」欄に **JSON エクスポート／インポート**を追加。`LEAP_` で始まる保存キーだけを `{ app: "LEAP_QUIZ_BACKUP", appVer, exportedAt, keys }` 形式で書き出し、復元は `showConfirm` の確認後に同じキーだけを上書きして再読み込みする（Supabase の認証トークンは対象外）。
- 設定シートの「🔧 詳細・診断情報」（`details#system-diag`）は、アプリ版、localStorage のキー数と使用量、クラウド接続・同期状態、対象ゾーンの収録語数、Part 別語数、SW キャッシュ名を表示する（`renderSystemDiagnostics`、開いたときに再計算）。
- **例文クイズは ID 1〜2000 のみ**（2001〜2300 は語義4択のみ）。
- **古文は 330 語（1〜5章、No.1〜330 すべて収録済み）**。出題範囲のロック表示は、将来データを増やすときのフォールバックとして残している。
- **古文の例文は元テキスト由来**で、OCR 崩れに由来する欠損・表記ゆれが一部残る（各ファイル冒頭の「OCR判読不能・要確認ログ」に一覧あり）。例文の空所は原文の `【…】` に依存するため、`【】` が無い例文は `answer` が空になりクイズ対象外になる（該当語は語義→古語の出題にフォールバック）。
- `kobun/kobun_config.js` / `kobun_loader.js` は未使用。設定を変えても現行 `index.html` には影響しない。
- **リーダー（`screen-reader`）は UI 入口なし**。コードは残存。
- 参考資料の第5部クイズは採点・保存なし（学習補助の読み物）。
- 外部 CDN（Tailwind / html2canvas / Google Fonts）に依存。オフライン時はキャッシュ済みの範囲で動作するが、初回はオンラインが必要。
- 共有 URL は Base64 化した結果情報のみ（個人情報・進捗は含まない）。
- **全国一斉模試の受験はログイン不要**。未ログインの結果は端末（`LEAP_MOCK_LOCAL_RESULTS_V1`）に保存し、ログイン後に全国集計へ提出できる。全国**順位**だけが Supabase ＋ ログインを必要とする（偏差値・志望校判定は難易度モデルで端末内でも算出）。Supabase 未設定時は「いつでも実力診断模試」を表示する。
- 模試の偏差値は難易度（Part）つきの 3PL/EAP で推定する。**受験者0人でも偏差値は出る**が、1回の結果は信頼区間が広い（30問で ±10 程度）。判定は区間の下限を使うため、1回の高得点で A 判定にはなりにくい。
- `mock_exams.question_levels`（Part 1..5）が未設定の回は従来の素点式（25〜75）で集計する。管理画面（`admin.html`）で模試を保存すると `question_ids` の単語から自動で入る。`mock_exam_results` は 1 人 1 回（`(exam_id, user_id)` unique）で、再受験分は保存されない（画面では参考表示）。
- 模試の開催回は `mock_exams` に手動で追加する（`question_ids` と `expected_rates` を同じ並びで指定）。`schema.sql` のサンプルはインストール時の相対日時。
- 模試の志望校マスタを変更したら `mock_schools_data.js` と `sw.js` の `ASSETS`／`CACHE`、`APP_VER` を更新する。
- **お知らせは Supabase 未設定時に表示されない**（静的フォールバックを置かない方針）。`announcements` を取得できない場合もホームは静かに非表示になる。
- **意見箱は匿名投稿できる**ため、スパム対策は `submit_feedback()` のハニーポットとレート制限（同一端末 5件/時・ログイン済み 10件/時）のみ。IP 制限は行っていない。
- 旧サービスと `announcements` テーブルを共用している。旧サービスは `content` 列を使い `body` が空になるため、公開側・管理画面の取得とも `body is not null` で絞り込み、旧サービスのお知らせを表示・編集対象にしない。
- **管理画面は別ページ（`admin.html`）で、SW キャッシュ対象外**。`admin_users` に UID がないアカウントはログイン直後にサインアウトされる。
- `supabase_config.js` の anon / publishable key は公開前提。**service_role キーを書かない**（全 RLS を迂回できてしまう）。
- 古文の `meaning` は「、」区切りの現代語訳で、複数語義の整形はデータ側の表記に依存。

---

## 16. 更新履歴

> ここに**日付・変更内容**を追記していく。新しいものが上。

| 日付 | 変更内容 |
|---|---|
| 2026-12-25 | 📜 **古文本誌ビューを縦書きに刷新＋例文データ・古文の「つづきから」を修正**。① 古文の本誌ビューを参考書の紙面に合わせた縦書き見開きに変更（`dict-book--kobun`）。右ページから左ページへ読み、1ページ2語（見開き4語）、`writing-mode: vertical-rl` の大きな見出し語・重要度★・番号バッジ・色付き円形シール・赤い語義・赤枠 POINT（コア/解説/入試/関連）・例文（`【…】` 赤太字）・外側の縦書き章ラベル「古文単語330 読解必修語」・外側下のノンブル。最終ページの単独ページでは空の対向ページを番号なしにし、カウンタも `p.165 / 全165ページ` にした。LEAP の本誌ビューは従来どおり。② `examples_data.js` の未変換の対象語括弧 39 例（`aging` / `sold` / `coping with` 等）を `【…】`・`hasBlank`・`prompt` 付きに修正し、323 の余分な `[at]`、292・1962 の入れ子括弧も修正。`patches/build_leap_data.js` の `parseHead()` を複数語・括弧付き見出し（`vending machine` / `according to` / `afterward(s)` / `on behalf of ~`）対応にし、`LEAP_WORD_DETAILS.word` の不一致 4 件（887・999・1399・1400）を解消。`looksLikeTarget()` に不規則活用と句の判定を追加。③ 例文の訳抜け 2 件（No.482 ②・No.1366 ①）と `LEAP_EXAMPLE_DATA[1366].ja` を補完。④ 古文 No.32 かたち ①を `quizEligible: true` にし（`build_kobun_details.js` は `連語「…」` の対応訳語も対象）、例文クイズ対象は 667 件・329 語に増加（No.254 は例文なしのまま）。⑤ `js/quiz-resume.js` から古文除外を削除し、古文クイズも「つづきから」で再開可能に（`tests/resume.test.js` の期待値を更新）。⑥ `tests/examples-data.test.js` を追加し、`word` 不一致・未変換の対象語括弧・空欄不整合・訳抜けを機械検査。`updates_data.js` v113 追加。`APP_VER=leap-v117-kobun-vertical` / `CACHE=leap-v141`。|
| 2026-12-25 | 🖋️ **古文の学習体験と表示の修正**。① 古文のマスター条件を `LeapWordStatus.statusOf(stat, { kobun: true, hasContext })` で「通常4択（`normal`）と例文（`context`）の両方が定着。例文クイズの無い語（No.32・No.254）は通常4択のみ」に変更し、`isMastered` / `nextStep` / `summaryOf` / `aggregateOf` / `countStatuses`（id ごとのオプション関数対応）/ `recordAnswer` / `ensureMasteredStyles` / `stylesFor` を追加。辞典・単語詳細・出題設定・学習記録・クイズ回答時・クラウド統合/移行・フレンド比較に同じオプションを適用。② `js/dict-book.js` を古文単語330に対応（`ALL_WORDS` / `KOBUN_WORD_DETAILS`、読み・漢字・品詞/活用・語義・コア・解説・例文・出典、`ja-JP` 読み上げ、`LEAP_KOBUN_DICT_BOOK_POS_V1`、タイトル・running head・章タブ）。③ 古文ではリスニング・スペル・和英・チャンクのボタンを `hidden` にし（`syncModeUi`）、単語詳細の分野別表・辞典の判定を `stylesFor` で通常4択／例文の2分野に限定。出題設定の説明文 `#quiz-status-note` をゾーン別に切り替え、学習記録の古文時見出しを「章別の定着率（定着＋マスター）」に変更。④ 古文まとめ・付録の `□` クイズ全83問で、解答・訳（`→` 以降）を初期状態で閉じた `<details>` に格納。`{{…}}` を下線（傍線部）として表示し、入試古文実践講義1〜3の例題に傍線を追加（`kobun/kobun_reference_data.js`・元データ `古文単語データ/code_artifact.txt` を同期）。⑤ 古文ゾーンで `#home-affix-tile` を非表示にし、`openAffixHub()` をガード。⑥ 使い方ガイドの学習状況を5段階（未学習／苦手／学習中／定着／マスター）の正しい説明に修正し、復習登録の文言・例文/文脈等の対応・Part／章表記を調整。`js/core.js` の `syncModeUi()` で出題範囲画面の案内文（`#quiz-select-hint`）を古文では「1章・10問・通常4択」に切り替え、`index.html`・`js/roadmap.js` の「Part期限」を「範囲期限」に統一。⑦ No.283 apply の例文を `【applies】`（緑字）・`prompt` 空欄・`answer: "applies"`・`hasBlank: true` に修正し、`LEAP_EXAMPLE_DATA` の en も地の文に変更。`patches/build_leap_data.js` の `looksLikeTarget()` に y→i（applies 等）と語尾 e 脱落（-ing/-ed）を追加。`updates_data.js` v112 追加。`APP_VER=leap-v116-kobun-fixes` / `CACHE=leap-v140`。|
| 2026-12-18 | 🔍 **全画面の表示数字・内部集計のずれを横断修正**。① ホームの「学習した単語」を現在のゾーンの解答済み語（`getWordStatus` が未学習以外）に統一し、苦手バナーに学習状況と同じ `weak` 語数と復習キュー語数を分けて表示。② デイリーのバッジを「最大490コイン」に修正し、結果画面の「2倍ボーナス」を「デイリーボーナス込み」に修正。③ 結果画面・共有カードの「前回比」を過去最高ではなく直前の記録（`scoreHistory[1]`）と比較。④ 共有URL・共有文の分母を終了理由（時間切れ・サドンデス・中断）に応じて `answeredCount` にし、共有カードの出題スタイルに和英・チャンクを追加。⑤ 新規 `userData.totalCorrect` / `correctLog` を追加し、`grantCorrectAnswerReward()` で実際の正解だけを記録。`js/weekly-ranking.js` `periodStats()`・`js/quests.js` `counters()`・`js/leaderboard.js` `quickStatsExtras()`・`js/ui-stats-dict.js` `_totalCorrect()` / `first_correct` の EXP 換算を廃止（旧データの日は `expLog ÷ 10` で補完）。`js/word-status.js` に `lifetimeCorrect()` を追加し、`tests/weekly-ranking.test.js`・`tests/quests.test.js`・`tests/leaderboard.test.js`・`tests/word-status.test.js` にテスト追加。`js/cloud-sync.js` の統合に `totalCorrect`・`correctLog` を追加し、対戦報酬EXPは正解数に含めない。⑥ フレンド比較の `last7Dates()` をローカル日付に修正。⑦ `buildFriendWeakRanking()` を `LeapWordStatus.statusOf()` の `weak` のみに統一。⑧ `friendQuickStats()` は進捗データがあれば現在の実装で再計算し、実績は現行 `ACHIEVEMENTS` に存在するIDだけ数える。⑨ `js/mock-exam.js` の `mockDeviationView()` はサーバー集計を優先し、履歴・保存画像も同じ値に統一。`mockRecordHistory()` は `mockDeviationView()` を使用。オフライン模試の `range_label` を古文では「古文 全5章」に修正。⑩ 実績の名称・条件を修正（`mastered_*` は「3回正解した◯語」、`kobun_master_*` は「古文を3回正解した◯語」、`kobun_50` は1章のID範囲だけ、`kobun_150` は「150語学習する」）。学習済み判定に `total > 0`（または byStyle の出題）を要求する `_hasPlayedStat()` / `_learnedCount()` を追加し、`_partCoverage()`・単語系実績・進捗に適用。`index.html` の `cloud-sync.js?v=leap-v115`・`quiz-engine.js?v=leap-v115`。`SERVICE.md` 本文（4.6・4.7・4.10・クエスト・週間ランキング・保存形式・マージ・公開集計）更新。`updates_data.js` v111 追加（v72 の最大コイン表記も490に修正）。`APP_VER=leap-v115-all-screens-count-audit` / `CACHE=leap-v139`。|
| 2026-12-18 | 🔎 **学習状況まわりの数字を横断確認して揃えた**。① `js/quiz-engine.js` に `statusFilterEligiblePool(pool, style)` を追加し、通常の語数・該当語数・出題プールのすべてを「その出題スタイルで出題できる語」（例文あり、チャンクは頻出コラムあり）に揃えた。古文の例文モードでヒントが `hasKobunExample`、実際の出題が `getContextData` と別条件だったため、ヒントも `getContextData` 基準（ラベルは「出題可」）に統一。チャンクのヒントに「チャンク出題可 n 語」を表示。② 学習記録（`renderStatsScreen`）のマスター・定着・苦手カウントを `LeapWordStatus.statusOf()` の単語全体判定に統一し、苦手は `weakWords` ではなく状態が `weak` の語を数えるよう修正（`weakWords` は復習キュー用として維持）。Part別カウントも同じ関数を使用。③ `js/cloud-sync.js` の `tallyWordIds()` が `total` 0 の旧マスター記録を先に未学習扱いしていたのを、`statusOf()` で判定してから未学習を分ける順序に修正（フレンド比較の内訳）。`index.html` の `cloud-sync.js?v=leap-v114`・`quiz-engine.js?v=leap-v114`。`SERVICE.md` 更新。`updates_data.js` v110 追加。`APP_VER=leap-v114-status-counts-audit` / `CACHE=leap-v138`。|
| 2026-12-18 | 🎯 **学習状況フィルタの語数と絞り込み結果を一致させた**。`js/quiz-engine.js` の `updateQuizStatusHint()`（該当語数・例文ありの該当語数）と `startQuiz()`（出題プールの絞り込み）が `wordMatchesStatuses()` に `style` を渡しておらず、チップの語数（出題スタイル別の `statusOfStyle()`）と該当語数・実際の出題（単語全体の `statusOf()`）が食い違っていた（例: チップは「学習中 118」なのに該当 0 語、定着の語数とマスターの重なりも不一致）。`effectiveQuizStyle()` を渡して全箇所を同じ判定に揃えた。`index.html` の `quiz-engine.js?v=leap-v113`。`SERVICE.md` 更新。`updates_data.js` v109 追加。`APP_VER=leap-v113-status-filter-style` / `CACHE=leap-v137`。|
| 2026-12-18 | 🧭 **UI・内部コードの横断レビュー修正（モーダル・戻る操作・トースト）**。`js/core.js`: `showConfirm` の重複呼び出し時に前の確認をキャンセル解決、初期フォーカスと閉じた後のフォーカス復元を追加。`closeTopMostModal()` を追加し、`popstate`（端末の戻る）で開いている全モーダルを1つずつ閉じるよう拡張。クイズ1問目で戻る操作をしたとき、対戦中なら `finishQuiz(true)` で0問の結果を送ってから範囲選択へ戻るよう修正。`js/app-init.js`: `initModalKeyboard()` で Escape キーで手前のモーダルを閉じ、Tab キーでフォーカスをダイアログ内に保つ。`js/home-view.js`: `showToast` の連続表示で前のタイマーが新しいトーストを早く消す問題を修正（`toastHideTimer`）。`index.html`: モーダル5件に `role="dialog"` / `aria-modal` / ラベルを追加、✕ボタンに `aria-label="閉じる"`、`#toast` に `role="status" aria-live="polite"`、`:focus-visible` のフォーカス枠、スクリプトの `?v=` を最新化。`SERVICE.md` 更新。`APP_VER=leap-v112-modal-a11y-toast` / `CACHE=leap-v136`。|
| 2026-12-18 | 🔴 **リアルタイム対戦の中断・切断対策とチーム情報の自動更新を追加**。`js/quiz-engine.js` で対戦中に中断（0問時を含む）しても `finishQuiz(true)` で途中結果を送信するよう変更し、`getActiveRealtimeBattleInfo()` を追加。`js/cloud-sync.js` は `pagehide` / `beforeunload` で keepalive fetch による結果送信を試行し、リアルタイム対戦の状態を5秒ごとに再取得（`startRealtimePolling`）。Realtime切断時やオンライン・タブ復帰・フォーカス時にも再取得する。チーム対抗戦は表示中45秒ごとの自動更新、手動🔄更新、更新前のクラウド反映、最終取得時刻表示を追加し、失敗時の再取得も整理。`SERVICE.md`・`ROADMAP_FEATURE_EXPANSION.md` 更新。`updates_data.js` v107 追加。`APP_VER=leap-v111-realtime-resilience-team-refresh` / `CACHE=leap-v135`。|
| 2026-12-18 | 🔴 **リアルタイム対戦の設定と同点判定の表示を改善**。`index.html` の対戦タブに問題数セレクト（5/10/15/20/30問）を追加し、範囲に「LEAP 全Part」「古文 全範囲」を追加。`js/cloud-sync.js` の `battleRangeOptions()` / `battlePartPool()` を対応させ、`createRealtimeBattle()` が選択した問題数で問題を生成（範囲の語数不足時は案内）。同点時のタイム差判定を結果画面バナー・ルーム表示に明示し（`realtimeTiebreakNote`）、`js/realtime-battle.js` に `decidedBy(row)`（score/time/draw）を追加。`tests/realtime-battle.test.js` にテスト1件追加（10件）。`SERVICE.md` 更新。`updates_data.js` v106 追加。`APP_VER=leap-v110-realtime-options-tiebreak` / `CACHE=leap-v134`。|
| 2026-12-18 | 🚀 **計画書の未実装3件（B8・⑫・⑪）を実装**。① **B8 チーム対抗戦**: 新規 `js/team-battle.js`（`LeapTeamBattle`: 正規化・週間EXP合計の順位・参加可否・空き枠）と `tests/team-battle.test.js`（6件）、新規 `supabase/migration_friend_teams.sql`（`friend_teams` / `friend_team_members`・RLS有効で直接アクセス不可・RPC `create_friend_team` / `join_friend_team` / `leave_friend_team` / `get_team_leaderboard`・1人1チーム最大3人）。`js/cloud-sync.js` に対戦タブのチームカード（作成・招待コード参加・コピー・退出/解散・週間チームランキング）と `renderTeamBattle` / `createTeamBattle` / `joinTeamBattleFromInput` / `leaveTeamBattle` / `copyTeamInviteCode` を追加、`index.html` に対戦タブの `#social-battle-team` を追加。**要SQL適用**。② **⑫ 模試採点のWeb Worker化**: 新規 `js/mock-worker.js`（`importScripts("./mock-score.js")`・`CALCULATE_ABILITY` → `ABILITY_RESULT`）と `tests/mock-worker.test.js`（3件）。`js/mock-exam.js` で端末内採点の能力値推定を Worker に委譲し、計算中は「📊 能力値を多次元解析中...」のスケルトンを表示。Worker非対応・エラー・2.5秒タイムアウト時は同期版 `LeapMockScore.estimateAbility` に戻す。③ **⑪ インラインJS分割**: `index.html` のインラインJSを `js/user-state.js`（約700行）・`js/games-affix.js`（約950行）・`js/home-view.js`（約1500行）・`js/app-init.js`（約680行）の4ファイルに抽出し、`index.html` はマークアップのみに。`sw.js` の `ASSETS` に4ファイル＋`mock-worker.js`＋`team-battle.js` を追加。`ROADMAP_FEATURE_EXPANSION.md` 更新。`updates_data.js` v105 追加。`APP_VER=leap-v109-phase4-team-worker-split` / `CACHE=leap-v133`。|
| 2026-12-18 | 🏷️ **既存マスター語の英→日/和英に定着タグを引き継ぐ移行を追加**。`js/word-status.js` に `ensureMasteredStyles(stat)` を追加し、更新時点でマスターの単語（旧 `mastered: true`・旧両方向マスター・記録から算出したマスター）の `byStyle.normal` と `byStyle.ja_to_en` が定着条件（正解3回以上・正答率90%以上）を満たさない場合、既存の回数を減らさずに最小限の記録を補って `styleMasterMigrated: true` を付ける（一度だけ・移行後の誤答で戻さない）。`index.html` の `loadUserData()` と `js/cloud-sync.js` の `mergeUsers` で適用。`recordAnswer()` の旧データ移行時にも適用。`tests/word-status.test.js` に移行テスト4件を追加（23件）。`SERVICE.md`・`index.html` の説明文更新。`updates_data.js` v104 追加。`APP_VER=leap-v108-master-settled-migration` / `CACHE=leap-v132`。|
| 2026-12-18 | 🏷️ **マスターを出題スタイル別の状態と別枠（重複可）に分離**。`js/word-status.js` の `statusOfStyle()` からマスター時の早期リターンを外し、マスター済みでも `byStyle[style]` の記録だけで未学習/苦手/学習中/定着を判定するようにした。単語全体のマスターは新規 `isMastered()` で別に判定する。`js/ui-stats-dict.js` では `isWordMastered()` を追加し、`wordMatchesStatus()` / `wordMatchesStatuses()` / 辞典の絞り込みで「マスター」を別枠として重複一致させる（マスター語でもリスニング未プレイならリスニングは「未学習」、マスター絞り込みでは引き続きヒット）。辞典一覧バッジは分野別バッジ＋「👑マスター」バッジの並記に変更。単語詳細の分野別表・`#dict-status-style-label`・出題設定の説明文も更新。`js/quiz-engine.js` の学習状況チップの語数も `wordMatchesStatus()` を使い重複を反映。`tests/word-status.test.js` にマスターと分野別状態の両立テストを追加（19件）。`SERVICE.md` 更新。`updates_data.js` v103 追加。`APP_VER=leap-v107-style-master-separate` / `CACHE=leap-v131`。|
| 2026-12-18 | 🔴 **リアルタイム対戦（計画書 Phase 3 の B2）を実装**。① 新規 `js/realtime-battle.js`（`LeapRealtimeBattle`: ルーム正規化・`battle:<room_id>` チャンネル名・招待URL/IDの解析・参加/開始/キャンセル可否・自分視点の勝敗・期限切れ判定）と `tests/realtime-battle.test.js`（9件）。② 新規 `supabase/migration_realtime_battles.sql`: `battle_rooms`（RLSは参加者のSELECTのみ、直接書込不可、1時間期限、`supabase_realtime` publication 追加・`replica identity full`）と RPC `create_battle_room` / `join_battle_room` / `start_battle_room` / `submit_battle_room_result` / `cancel_battle_room` / `get_battle_room`（security definer・行ロック付き）。**要SQL実行**。③ `index.html` の「⚔️ 対戦」タブに「🔴 リアルタイム対戦（β）」カード（範囲選択・ルーム作成・ID/リンク入力で参加・ルーム状況/招待リンクコピー/開始/キャンセル）追加。④ `js/cloud-sync.js` に `createRealtimeBattle` / `joinRealtimeBattle` / `startRealtimeRoom` / `cancelRealtimeRoom` / `subscribeRealtimeRoom`（Realtime broadcast＋postgres_changes） / `applyRealtimeRoom`（3秒カウントダウン後に同時出題） / `onRealtimeBattleFinished` / `checkRealtimeBattleParam` を追加。招待リンクは `?battle=<room_id>`。未ログイン時は `LEAP_PENDING_REALTIME_ROOM_V1` に保存してログイン後に自動参加。⑤ `js/quiz-engine.js` の `battleRun` に `realtime` フラグを追加し、終了時に `onRealtimeBattleFinished` へ振り分け。結果は `#result-battle-banner` と対戦タブに表示。`sw.js` の `ASSETS` に `js/realtime-battle.js` 追加。`SERVICE.md`・`ROADMAP_FEATURE_EXPANSION.md` 更新。`cloud-sync.js?v=leap-v106`・`quiz-engine.js?v=leap-v106`。`updates_data.js` v102 追加。`APP_VER=leap-v106-realtime-battle` / `CACHE=leap-v130`。|
| 2026-12-18 | 🏆 **シーズン制・階級（計画書 Phase 3 の R4）を実装**。① 純粋ロジック: `js/leaderboard.js` に四半期シーズン（`seasonInfo` / `prevSeasonInfo` / `seasonExpOf` / `prevSeasonExpOf`）、階級定義 `SEASON_TIERS`（マスター上位1%/プラチナ5%/ゴールド15%/シルバー35%/ブロンズ・小規模でも上位1人はマスター）、`tierFor` / `percentileOf` / `seasonAwardPrefixId` を追加。`quickStatsExtras` に `seasonKey` / `seasonExp` / `prevSeasonKey` / `prevSeasonExp` を追加し、`profiles.quick_stats` 経由で全国集計に使う。② SQL: 新規 `supabase/migration_rank_seasons.sql`（`rank_seasons` 2025Q1〜2027Q4 シード、`rank_season_awards`、RPC `get_rank_season_status` / `claim_rank_season_award`、RLSで自分の受取だけ閲覧可）。**要SQL実行**。③ UI: ランキングタブ上部に `#ranking-season-card`（`renderSeasonCard` / `loadSeasonStatus` / `claimRankSeasonAward`）を追加し、シーズン名・残り日数・階級・週間順位と上位％・シーズンEXP順位・前シーズンの称号受取ボタンを表示。④ 限定前称号3種（`pre_season_master`「頂点を極めし」/`pre_season_platinum`「白金の」/`pre_season_gold`「黄金の」）を `js/core.js` の `PREFIX_TITLES` に追加（前称号86→89）し、ショップ（`js/ui-stats-dict.js`）で購入不可の「シーズン称号」として表示。全称号実績の必要数はシーズン称号を除く。`tests/leaderboard.test.js` にシーズンのテストを追加（計11件）。`SERVICE.md`・`ROADMAP_FEATURE_EXPANSION.md` 更新。`cloud-sync.js?v=leap-v105`。`updates_data.js` v97 追加。`APP_VER=leap-v105-rank-seasons` / `CACHE=leap-v129`。|
| 2026-12-18 | 🏆 **週間対戦リーグ（計画書 Phase 2 の B3）を追加**。`js/friend-battles.js` に `weekRange` / `weeklyLeague` を追加し、今週確定した対戦を勝点（勝3/分1/負0）で集計して順位付け（同点は勝数→引分数→敗数→自分優先）。フレンド画面「⚔️ 対戦」タブ上部に `#social-battle-league`（`renderFriendsBattleLeague`）を追加し、自分とフレンドの順位・勝分敗・勝点を表示。`tests/friend-battles.test.js` に1件追加（計10件）。追加SQL不要。`SERVICE.md`・`ROADMAP_FEATURE_EXPANSION.md` 更新。`cloud-sync.js?v=leap-v104`。`updates_data.js` v96 追加。`APP_VER=leap-v104-weekly-battle-league` / `CACHE=leap-v128`。|
| 2026-12-18 | ✉️ **挑戦状の拡張（計画書 Phase 1 の B5・結果返送付き）を実装**。`index.html` の `sendResultShare()` を拡張し、ログイン中の通常クイズ共有時に宛先フレンドごとの `friend_battles` を作成して送信者の結果（正解数・解答時間）を RPC `submit_friend_battle_result` で登録するようにした。`sharedResults` エントリに `battleByUser` を保存し、「📥 共有」タブでは対戦があれば「⚔️ 同じ問題で対戦する（N問・結果返送つき）」／完了後の勝敗表示を出す（`startFriendBattle`）。未ログイン時は従来のURL挑戦状コピー（`shareResult('copy')`）にフォールバック。`supabase/migration_friend_battles.sql` の INSERT 条件を1〜1000問に緩和し、結果スコア上限を1000に変更（**要再実行**）。`js/cloud-sync.js` の対戦スコア表示を問題数基準に変更。`SERVICE.md`・`ROADMAP_FEATURE_EXPANSION.md` 更新。`cloud-sync.js?v=leap-v103`。`updates_data.js` v95 追加。`APP_VER=leap-v103-friend-challenge` / `CACHE=leap-v127`。|
| 2026-12-18 | 📊 **非同期対戦の通算戦績・因縁表示（計画書 Phase 1 の B4）を追加**。`js/friend-battles.js` に `headToHead(battles, userId, opponentId)` を追加し、2人の確定済み対戦だけを時系列で集計して勝ち・負け・引き分け・勝率（引き分けを除く）・現在の連勝/連敗（引き分けでリセット）を計算。`js/cloud-sync.js` の `renderFriendDetail` に「⚔️ 対戦戦績」（3勝2敗（勝率60%）・🔥現在◯連勝中 など）を追加し、`loadSocialData` の `friend_battles` 取得上限を100件に拡大。`tests/friend-battles.test.js` に `headToHead` テストを追加（9件）。`SERVICE.md`・`ROADMAP_FEATURE_EXPANSION.md` 更新。`cloud-sync.js?v=leap-v102`。`updates_data.js` v94 追加。`APP_VER=leap-v102-friend-battle-record` / `CACHE=leap-v126`。|
| 2026-12-18 | 🏆 **非同期対戦の勝利報酬（コイン・EXP）を追加**。`js/friend-battles.js` に `rewardFor()` と報酬定義（勝利 🪙100 Coin + ✨50 EXP / 引き分け 🪙50 Coin + ✨25 EXP / 敗北 0）を追加。`supabase/migration_friend_battles.sql` に `rewarded_challenger` / `rewarded_opponent` 列と RPC `claim_friend_battle_reward`（`status = completed` かつ両者スコアありのときだけ対象、行ロック付きで1人1回だけ付与）を追加。`js/cloud-sync.js` の `claimBattleRewards()` / `grantBattleReward()` が結果確定時・フレンド画面の更新時に受取を行い、コイン・EXP・日別 `expLog` を加算（`LEAP_FRIEND_BATTLE_REWARDS_V1` に処理済み ID）。`tests/friend-battles.test.js` に報酬テストを追加（8件）。`SERVICE.md`・`ROADMAP_FEATURE_EXPANSION.md` 更新。`supabase/migration_friend_battles.sql` は**既存環境も再実行が必要**。`cloud-sync.js?v=leap-v101`。`updates_data.js` v93 追加。`APP_VER=leap-v101-friend-battle-reward` / `CACHE=leap-v125`。|
| 2026-12-18 | ⚔️ **非同期1対1対戦（計画書 Phase 1 の B1）を実装**。新規 `js/friend-battles.js`（`LeapFriendBattles`: 問題ID選定、7日期限、勝敗計算、プレイ/断り可否）と `tests/friend-battles.test.js`（7件）。`index.html` / `js/cloud-sync.js` に対戦タブのUI（フレンド・範囲選択、作成して挑戦、一覧、挑戦する、断る、リベンジ、勝敗・スコア・時間表示）を追加。`js/quiz-engine.js` に `battleRun` を追加し、同じ `question_ids` を同じ順番で通常4択・通常モードで出題、終了時に `onFriendBattleFinished()` が RPC `submit_friend_battle_result` へ結果を送信、結果画面の `#result-battle-banner` に勝敗を表示。新規 `supabase/migration_friend_battles.sql`（RLS は SELECT/INSERT のみ、承諾・断り・結果送信は security definer RPC、直接 UPDATE 不可。**要適用**）。`sw.js` の `ASSETS` に `js/friend-battles.js` を追加、`cloud-sync.js?v=leap-v100`。`ROADMAP_FEATURE_EXPANSION.md` の B1 を実装済みに更新。`updates_data.js` v92 追加。`APP_VER=leap-v100-friend-battles` / `CACHE=leap-v124`。|
| 2026-12-18 | 🛡️ **共同目標の達成コインが二重に付与される問題を修正**。①`friend_goals` に `rewarded_creator` / `rewarded_partner` を追加し、クライアント直接 UPDATE の RLS ポリシーを削除（進捗・状態は security definer 関数だけが変更）。②進捗加算は RPC `advance_friend_goal`（行ロック・自分の列のみ・上限付き・合計が目標到達で completed）、達成判定は RPC `claim_friend_goal_reward`（実データの進捗が目標未満なら status が completed でも false、本人ごとに1回だけ `rewarded_*` を立てて true）、取り消しは RPC `cancel_friend_goal`。③`js/cloud-sync.js` の `flushGoalProgress` / `claimGoalRewards` / `cancelFriendGoal` を RPC 経由に変更。コイン付与はサーバーが true を返したときだけ。これにより未達成なのに completed にしてコインだけ受け取る偽装と、複数端末で同時に受け取る二重付与を防ぐ。`supabase/migration_friend_goals.sql` 更新（**既存環境も再実行が必要**）。`cloud-sync.js?v=leap-v99`。`updates_data.js` v91 追加。`APP_VER=leap-v99-friend-goal-reward` / `CACHE=leap-v123`。|
| 2026-12-18 | 🤝 **共同目標（計画書 Phase 1 の S3: 相互目標・共同クエスト）を実装**。新規 `js/friend-goals.js`（`LeapFriendGoals`: 目標種別 `questions`/`correct`/`streak`、7日期限、合計・最大進捗、達成判定、コイン報酬計算）と `tests/friend-goals.test.js`（6件）。フレンド画面の「👥 フレンド」タブに「🎯 共同目標」カード（フレンド選択・種類・値の選択、作成、進行状況バー、やめる、終わった目標）を追加（`index.html` / `js/cloud-sync.js` の `renderFriendsGoals`・`createFriendGoal`・`cancelFriendGoal`）。解答のたびに `noteFriendGoalAnswer()` が端末内にため、画面を開く/更新するときに `flushGoalProgress()` が `friend_goals` の自分の列へ反映する。達成で双方に 🪙 50 コインを1回だけ付与（`claimGoalRewards()`）。移行SQL `supabase/migration_friend_goals.sql` 追加（要適用、未適用でも通常のフレンド機能は動く）。保存キー `LEAP_FRIEND_GOALS_PENDING_V1` / `LEAP_FRIEND_GOAL_REWARDS_V1`。`sw.js` の `ASSETS` に `js/friend-goals.js` を追加、`cloud-sync.js?v=leap-v98`。`ROADMAP_FEATURE_EXPANSION.md` の S3 を実装済みに更新。`updates_data.js` v90 追加。`APP_VER=leap-v98-friend-goals` / `CACHE=leap-v122`。|
| 2026-12-18 | 🗂️ **学習状況を出題スタイル別に完全分離**。①`js/word-status.js`: `statusOfStyle(stat, style)` を追加し、分野別は `byStyle[style]` の正解数・正答率だけで判定。マスターは単語全体の状態（英→日と和英の両方が定着）として扱い、分野別フィルタでもマスター済みはマスター。②旧データ移行: `byStyle` が無い語は和英（`jaToEnStats`）だけ残し、他分野は未学習（0）から開始。旧データで両方向マスターだった語は `mastered: true` を保存して維持（`legacyMastered()` / `recordAnswer()`）。③`js/quiz-engine.js`: 出題設定の学習状況フィルタ・語数・開始時の絞り込みを `effectiveQuizStyle()` 基準に変更（`wordMatchesStatuses(id, statuses, style)`）。④`js/ui-stats-dict.js` / `index.html`: 辞典の学習状況フィルタ・一覧バッジを選択中の出題スタイル基準にし、`#dict-status-style-label` を追加。単語詳細の分野別表に判定列を追加。⑤`js/cloud-sync.js`: `wordStats` クラウド統合で `byStyle` を分野ごとにマージし、`mastered` を引き継ぐ。⑥`tests/word-status.test.js` を分野別・旧データ移行の内容に更新（18件）。`updates_data.js` v89 追加。`APP_VER=leap-v97-style-status` / `CACHE=leap-v121`。|
| 2026-12-18 | 📝 **まとめ問題とホームメニューの項目分けを追加し、通知がアプリ起動時にまとめて来る不具合を修正**。①**まとめ問題**（新規 `js/summary-quiz.js` / `tests/summary-quiz.test.js`）: 全クイズの解答時間を記録し、8秒以上かかった問題と間違えた問題を `LEAP_SUMMARY_QUIZ_V1` に自動でまとめる（ゾーン別・最大200語）。ホームの `#home-summary-banner` から最大20語を通常4択で解け、8秒未満で正解できた語は自動で外れる。結果画面に `#result-summary-section`、一覧モーダル `#modal-summary-words` を追加（`isSummaryMode`・`startSummaryQuiz`）。②**ホームの下部メニュー**（`#home-more-menu`）を「学習・テスト／交流・コレクション／ツール／お知らせ・アプリ」の見出し付きグループに整理。③**通知修正**（`js/notification.js`）: `leap_push_subscriptions` は SELECT ポリシーが無いため upsert が RLS エラーで失敗していた（実測: INSERT 201 / PATCH 204、upsert 42501）。保存を「INSERT を試し、409 なら PATCH」に変更し、保存結果を `LEAP_PUSH_SYNC_STATUS_V1` に記録して設定画面にエラー表示。Web Push が有効なときはアプリ起動時のローカル通知を抑止。`sw.js` の `ASSETS` に `js/summary-quiz.js` を追加。`updates_data.js` v88 追加。`APP_VER=leap-v96-summary-quiz` / `CACHE=leap-v120`。|
| 2026-12-10 | 🔊 **単語辞典の本誌ビューで発音を聞けるようにした**。各単語カードの見出し語（`.db-word`）の右に 🔊 ボタン（`.db-speak`）を追加し、押すと見出し語を読み上げる。実装は `js/dict-book.js` の `dictBookSpeak(id)`（`list` または `ALL_WORDS` から語を引く）が index.html の `speakEnglish(word, { lang: "en-US", rate: 0.9 })` を呼ぶ（読み上げ設定・音声選択は既存の共通処理）。オーバーレイのクリック処理で `.db-speak` を `.db-report` より先に判定し、ページめくりに巻き込まない。CSS は `assets/css/app.css` の `.db-speak`（見出し語の横に並ぶ丸ボタン、ダークモード対応）。`APP_VER=leap-v99-dict-audio` / `CACHE=leap-v123`。|
| 2026-12-10 | 🗄️ **Supabase の Disk IO 予算切れ対策として、同期の書き込み・読み取りを間引いた**（`js/cloud-sync.js`）。① `cloudPush()` の先頭で内容の指紋（`cloudPushFingerprint()`＝`userData` / `achievements` / 公開範囲 / 表示名 / フレンドコード）を前回の書き込みと比べ、同じなら `mergeNewerCloudIntoLocal()` の読み取りも upsert もせずに終える（`reason="manual"` のときだけ必ず書く）。② `cloudPushSoon()` は前回の書き込みから 20 秒あける（`CLOUD_PUSH_MIN_INTERVAL_MS`）。③ `pagehide` / `beforeunload` / `visibilitychange(hidden)` で `flushCloudPush()` を呼び、待たずに1回書く（取りこぼし防止）。④ `loadSocialData(force)` は 60 秒（`CLOUD_SOCIAL_CACHE_MS`）は再取得しない（フレンドの大きい `user_data` の読み取りを減らす）。承認・拒否・取消・解除・申請送信・手動同期・ログイン直後は `loadSocialData(true)` で強制取得する。ログアウト時に `socialLoadedAt` / `pushedFingerprint` を戻す。`index.html` の読み込みを `cloud-sync.js?v=leap-v98` に変更。`APP_VER=leap-v98-cloud-io` / `CACHE=leap-v122`。|
| 2026-12-10 | 🎯 **学習状況フィルタを出題スタイルごとに分けた**。`js/quiz-engine.js` の `quizStatusFilters`（配列）を `quizStatusFiltersByStyle`（オブジェクト）に変え、`quizStatusStyleKey()`（`leap:` / `kobun:` ＋ `effectiveQuizStyle()`）ごとに別の配列を持つようにした。新しい `getQuizStatusFilters()` をチップ表示・語数・出題絞り込みの全箇所で使う。保存は `LEAP_QUIZ_STATUS_FILTER_V3` で、旧 `_V2`（配列）／`_V1`（単一値）しか無い場合はその値を全スタイルへコピーして引き継ぐ。`updateQuizStatusHint()` の先頭で `syncQuizStatusUi()` を呼び、スタイル切替時（`setQuizStyle` は既存の `updateQuizStatusHint()` 経由、画面遷移は `navigate()` 経由）にチップの選択状態も切り替わる。`index.html` のフィルタ欄に `#quiz-status-scope`（例: 「和英4択 の設定」）を追加し、説明文を更新。`quiz-engine.js` の読み込みに `?v=leap-v97` を付けて旧キャッシュを避ける（`sw.js` の `ASSETS` も同じ）。`APP_VER=leap-v97-style-status` / `CACHE=leap-v121`。|
| 2026-12-10 | 🚫 **StudySync への導線を全撤去し、ホームに免責事項・プライバシーポリシーを追加**。① `index.html` から StudySync の案内バナー（`#home-studysync-banner`）・常設リンク・`renderHomeStudySyncBanner()` / `dismissHomeStudySyncBanner()` と描画呼び出しを削除。② `admin.html` のヘッダーから StudySync の意見箱・お知らせ管理へのリンクを削除。③ ホーム下部（最近の学習履歴の直後）に `#home-disclaimer` を追加（免責事項・プライバシーポリシーを `<details>` で表示、`dark:` 対応）。`updates_data.js` に利用者向け告知（v88）を追加。`APP_VER=leap-v96-disclaimer` / `CACHE=leap-v120`。|
| 2026-12-09 | 🔔 **Web Push を追加し、アプリを閉じていても設定時刻に通知が届くようにした**（従来はアプリを開いている間だけ）。① **クライアント**（`js/notification.js`）: `isPushSupported` / `getPushSubscription` / `syncPushSubscription` / `unsubscribePush` / `sendPushTestNotification` を追加。通知をONにしたとき・時刻を変えたとき・OFFにしたときに購読を Supabase の `leap_push_subscriptions` へ upsert（`on_conflict=endpoint`、anon キーの REST）／無効化する。`supabase_config.js` に `window.LEAP_PUSH_CONFIG`（`publicKey`・`sendEndpoint`）を追加し、公開鍵が空なら従来どおりアプリ内通知のみで動く。② **Service Worker**（`sw.js`）: `push` イベントで `showNotification`（失敗時は最小構成で再試行）。③ **送信**（新規 `api/push/send.js`＋`package.json`＋`vercel.json`）: Vercel の関数が 1 分ごとに動き、タイムゾーン別の時刻判定（設定時刻〜10分の猶予）、`urgency: high` と `TTL 6h`、同日 1 回（`last_sent_on`）、404/410 の自動無効化、`GET` は一括送信・`POST` はテスト送信。④ **DB**（新規 `supabase/migration_push_subscriptions.sql`）: `leap_push_subscriptions`（RLS は anon の insert/update/delete のみ許可、SELECT なし）。⑤ 手順書 `docs/PUSH_SETUP.md` を追加。`tests/notification.test.js` に非対応環境のテストを追加（9件）。`APP_VER=leap-v95-web-push` / `CACHE=leap-v119`。|
| 2026-12-09 | ⏰ **学習リマインダーの判定を「分の完全一致」から「猶予付き」に修正**（`js/notification.js`）。1分ごとのタイマーは遅延で分をまたぐことがあり、設定時刻ちょうどのチェックを外すとその日は通知されなかった。`isReminderDue(time, now, graceMinutes)` を追加し、設定時刻から 0〜180 分の間なら送る（同日 1 回は従来どおり）。`isTimeToNotify` は猶予 0 の別名として残した。タブが再表示されたとき（`visibilitychange`）にもチェックする。`tests/notification.test.js` に猶予のテストを追加。`APP_VER=leap-v94-reminder-window` / `CACHE=leap-v118`。|
| 2026-12-09 | 🌏 **全国ランキングの名前二重表示と「正解数」欄にEXPが出る不具合を修正**。① 名前: 表示名を決めていないユーザーは `profiles.display_name` に「前称号＋後称号」が入る（`cloudDisplayName()`）。`renderGlobalRanking()` が `prefix + display_name + suffix` を連結していたため、名前が2倍になっていた（例: 京都の京都の京大志望京大志望）。純粋関数 `LeapLeaderboard.displayNameOf(row)` を追加し、`display_name` が称号だけ（`prefix+suffix` / `prefix` / `suffix`）ならそのまま、それ以外は `prefix+表示名+suffix` を返す。`tests/leaderboard.test.js` にテストを追加。② 正解数: リポジトリの `supabase/migration_leaderboard.sql` には `weekCorrect` / `monthCorrect` / `correct` の分岐があるが、**本番DBの `get_leaderboard()` は古い版のままで、`p_metric='correct'` が ELSE に落ちて累計EXPを返していた**（正解数のタブに大きなEXPが並ぶ）。同ファイルを SQL Editor で再実行して関数を更新する必要がある（コード変更なしで直る）。`APP_VER=leap-v93-ranking-fix` / `CACHE=leap-v117`。|
| 2026-12-06 | 🔗 **ホームに StudySync への常設リンクと管理画面への相互リンクを追加**。ホームのメニュー下部（アップデート情報の直下）に「⏱ StudySync（集中タイマー）を開く ↗」リンク（README §3-4 の snippet）を追加。管理画面（`admin.html`）のヘッダーに StudySync の意見箱・お知らせ管理画面へのリンクを追加した。`APP_VER=leap-v92-studysync-link` / `CACHE=leap-v116`。|
| 2026-12-06 | ⏱ **ホーム画面に姉妹アプリ「StudySync」の案内カードを追加**。通知許可バナー（`#home-notification-banner`）の直後・PWA バナーの前に `#home-studysync-banner` を追加した（初期は `hidden`）。見出し・本文・補足・主ボタン（`<a href="https://studysync-iota-ten.vercel.app/timer" target="_blank" rel="noopener">`）・副ボタン「あとで」を持ち、ログイン状態に関係なく表示する。表示制御は `index.html` の `renderHomeStudySyncBanner()` / `dismissHomeStudySyncBanner()`（`renderHomeResumeBanner()` の隣、ホーム描画時に通知バナーと並べて呼ぶ）。閉じた案内バージョン（定数 `STUDYSYNC_BANNER_VERSION = "2026-12"`）を `LEAP_STUDYSYNC_BANNER_V1` に try/catch 付きで保存し、一致する間だけ隠す（バージョンを上げれば再表示）。見た目は通知バナーと同じ `rounded-2xl` カードで淡い sky→indigo のグラデーション＋`dark:` クラス、ボタンは `flex-wrap` で折り返し対応。外部サイトのため SW のキャッシュ対象外（`ASSETS` 追加なし）。`updates_data.js` に利用者向け告知（v84）を追加。`APP_VER=leap-v91-studysync-banner` / `CACHE=leap-v115`。|
| 2026-12-05 | 🌏 **全国ランキングの期間に「通算」を追加**。期間ボタンに `ranking-period-all`（通算）を加え、全国スコープのときだけ表示する。`p_period='all'` を送ると RPC の ELSE 分岐で累計EXP（指標が正解数なら累計正解数）が返るため、**SQLの変更は不要**。フレンドに戻すと「通算」は隠れ、選択中なら今週に寄せる（フレンドは週/月の期間集計のみ）。ラベルは「全国 ・ 通算 ・ EXP」「全国 ・ 通算 ・ 正解数」と表示。`APP_VER=leap-v90-leaderboard` / `CACHE=leap-v114`。|
| 2026-12-05 | 🌏 **全国ランキングで期間・指標を切り替えても選択状態が変わらない不具合を修正**。`renderRankingControls()` がスコープボタンしか更新しておらず、期間・指標のハイライトはフレンド一覧の描画時（`renderFriendRanking()`）にしか適用されていなかった。そのため全国表示では押したボタンが白くならず、フレンドへ戻ると反映されて見えていた。期間・指標のクラス適用を `renderRankingControls()` に移して両スコープ共通にし、あわせて全国の案内カード（未ログイン・データなし）にも現在の条件（例:「全国 ・ 今月 ・ 正解数」）を表示するようにした。`APP_VER=leap-v89-leaderboard` / `CACHE=leap-v113`。|
| 2026-12-05 | 🌏 **全国ランキングの「正解数」がEXP順になっていた不具合を修正**。`get_leaderboard()` に `p_metric='correct'` の分岐が無く、ELSE（累計EXP）に落ちていた。`quick_stats` に `weekCorrect` / `monthCorrect`（EXP÷10。EXPは正解時のみ加算）を追加し、RPC は 週間/月間/通算（`correct`）で正解数を返すようにした。クライアントは `p_metric` をそのまま渡し（`correct` を `exp` に丸めない）、全国リストの単位も「正解数なら問」に修正してラベルと一致させた。`supabase/migration_leaderboard.sql` は再実行が必要。`tests/leaderboard.test.js` に換算のテストを追加（7件）。`APP_VER=leap-v88-leaderboard` / `CACHE=leap-v112`。|
| 2026-12-05 | 🌏 **全国ランキング（Phase 2 の R2 / R3）を追加**。ランキングタブにスコープ切替（👥 フレンド / 🌏 全国）と Part セレクタ（全体＋LEAP Part 1〜5＋古文 1〜5章）を追加した。全国は新規 RPC `get_leaderboard(p_metric, p_period, p_part, p_limit)`（`supabase/migration_leaderboard.sql`・security definer）が `profiles.quick_stats` の公開集計だけを読んで順位を返す（`user_progress` の生データは返さない）。公開集計は新規 `js/leaderboard.js`（`LeapLeaderboard`、DOM 非依存）が計算し、`js/cloud-sync.js` の `buildCloudQuickStats()` が `exp` / `weekExp` / `monthExp` / `partStats`（`{"leap:1":{answered,correct}}`）を追加する。期間は今週/今月/通算（通算は全国のみ。週は月曜はじまり、未来日は数えない。`p_period='all'` を渡すとRPCのELSE分岐で累計EXP/通算正解数になる）、Part を選ぶとその Part の通算正解数で並ぶ。未ログインはログイン導線、RPC未作成（PGRST202）は SQL 適用案内を表示。`tests/leaderboard.test.js`（6件）を追加。`js/cloud-sync.js` の読み込みに `?v=leap-v88` を付与。`sw.js` の `ASSETS` に `js/leaderboard.js` を追加。`APP_VER=leap-v88-leaderboard` / `CACHE=leap-v112`。|
| 2026-12-05 | 🧩 **チャンク特化クイズ（Phase 2 の ①）を追加**。出題スタイルに `chunk` を加え、範囲選択に「🧩 チャンク」ボタン（`#style-btn-chunk`）、問題画面に `quiz-chunk-box` を追加した。データは新規 `chunks_data.js`（`LEAP_CHUNK_DATA`、**455語・642パターン**）で、生成は `patches/build_chunk_data.js`（再実行可能・単語ID＋英文で重複排除）。生成ロジックは `js/chunk-quiz.js`（`LeapChunkQuiz`、DOM 非依存）に置き、`examples_data.js` の `notes[]` にある「頻出：…」コラムを「英語パターン＋「和訳」」に分解して空欄を決める（前置詞は括弧の外側を優先、前置詞が無ければ動詞・名詞）。`agree with ～ / that SV「訳」` のように訳が次の区画に付くものは継続語（that/to/do…）のときだけ前のパターンに結びつける。正解の選択肢は `buildOptions()` が同種の空欄語→全体→前置詞プールの順で補充。出題は頻出コラムのある単語のみ（1語1パターン固定で「つづきから」も同じ問題）。解答後は `revealChunkAnswer()` が空欄を正解で埋めてパターン全体・和訳・IPAを表示する。正誤は `wordStats[id].byStyle.chunk` に記録し、`js/word-status.js` の `STYLES` に `chunk` を追加（英→日/日→英のマスター判定には数えない）。古文では案内を出して通常4択に固定。`tests/chunk-quiz.test.js`（8件）を追加し、`tests/word-status.test.js` の未プレイ分野の期待値を更新。`sw.js` の `ASSETS` に `chunks_data.js` と `js/chunk-quiz.js` を追加。`APP_VER=leap-v85-chunk-quiz` / `CACHE=leap-v108`。|
| 2026-12-05 | 🚩 **データの誤り報告（ワンタップ報告）を追加**（ロードマップ Phase 3 の ⑨）。単語詳細シートの 🚩・本誌ビューの各単語カード・結果画面の誤答一覧から `content-report-modal` を開き、種別（語義／例文／読み・表記／その他）と任意コメントで送れる。送信は意見箱と同じ `submit_feedback` RPC を使い、`category=bug`・`page=word:<単語ID>`・`subject=content:<種別>` を自動付与（**DB 変更なし**）。本文の組み立ては新規 `js/content-report.js`（`LeapContentReport`、DOM 非依存）に切り出し、単語名・章/Part・種別・コメントを1つの本文にする。オフライン時はコピー→ご意見箱にフォールバック。`tests/content-report.test.js`（6件）を追加。`sw.js` の `ASSETS` に `js/content-report.js` を追加。`APP_VER=leap-v84-content-report` / `CACHE=leap-v107`。|
| 2026-12-05 | 🥇 **両方向マスターの実績を追加**（`docs/総合計画_2026-12.md` で未追加としていた分）。`js/ui-stats-dict.js` の `ACHIEVEMENTS` に `both_master_10` / `both_master_50` / `both_master_100`（「両方向の10語／50語／100語」、カテゴリ `words`、報酬 300/900/1800、進捗バー付き）を追加し、実績は 115 → **118 種**。条件は「英→日・日→英の両方でマスター」で、判定は `js/word-status.js` に新しく置いた `LeapWordStatus.countStatuses(wordStats)`（`statusOf` の集計）を `_masteredCount()` 経由で使う。既存の `mastered_*`（定着＝3回以上正解）は解除済みを維持するためそのまま。`tests/word-status.test.js` に `countStatuses` のテストを追加。`APP_VER=leap-v83-both-master` / `CACHE=leap-v106`。|
| 2026-12-05 | 📜 **古文単語 294〜330 を追加し、5章330語が完成**。`古文単語データ/294_312.txt`・`313_330.txt` から `kobun/kobun_words_data.js`（ID 10294〜10330・part 105）と `kobun/kobun_details_data.js`（330語・例文698件、うち例文クイズ対象666件）を生成した。生成は新規 `patches/build_kobun_294_330.js`（追記専用・何度実行しても同じ結果。1〜293 の手直し済み解説は読み込んでそのまま書き戻す）。単語と例文の対応は、前回のずれの原因だった「番号と見出しの食い違い」を避けるため、同じ txt の見出し番号から `num` / `id` / `word` / 訳語 / 例文を一括生成し、全37語で例文の空所がその語の活用形になっていることを確認した。OCR 崩れの手当ては No.303 ③の例文削除（原文に「やう」が無い）、No.312 ②の原文補完（「はやう」欠落）、No.311 の `form` 空化（副詞・名詞の二品詞）。`updates_data.js` に利用者向け告知を追加。`APP_VER=leap-v82-kobun330` / `CACHE=leap-v105`。|
| 2026-12-04 | 🔔 **管理者向けの新着意見通知を追加**。①**管理画面**（`admin.html` / `js/admin.js`）: ログイン中は `loadFeedback(true)` を1分ごとに実行し、`LEAP_ADMIN_FEEDBACK_SEEN_V1` より新しい `new`/`reading` の意見があれば「📮 新しいご意見が n 件届きました」をトースト＋ブラウザ通知（`new Notification`、`tag: leap-admin-feedback`）で知らせる。クリックで意見箱タブを開く。意見箱タブには未対応件数バッジ（`#admin-feedback-badge`）、ページタイトルにも `(n)` を出す。`#fb-notify-btn` で通知の ON/OFF（`LEAP_ADMIN_FEEDBACK_NOTIFY_V1`、既定 ON、初回クリックで許可リクエスト）。ポーリングはページ表示中のみ・ログアウトで停止。②**公開側**（`index.html`）: `renderAdminFeedbackNotice` が件数に加えて未対応の最新5件を取得し、新しい意見があれば `showToast`＋`LEAP_NOTIFICATION.showNotification`（学習リマインダーと同じ通知許可を使う）で知らせる。既読位置は両画面で同じキーを共有し、二重通知しない（初回は基準を作るだけで通知しない）。`js/admin.js` の読み込みクエリを `?v=leap-v19-admin-notify` に更新。`APP_VER=leap-v81-admin-notify` / `CACHE=leap-v104`。|
| 2026-12-04 | 👑 **総合計画 R6 を実装**（④ マスター基準の厳格化＋中間段階「定着」）。① `LeapWordStatus.STRICT_MASTER` を **true** にし、5段階を有効化した。**定着**＝正解3回以上・正答率90%以上（従来のマスター）、**マスター**＝定着に加えて英→日（`normal`+`context`+`listening`+`spelling`）と日→英（`ja_to_en`）の両方で同じ条件を満たすこと。`statusOf()` / `nextStep()` は従来から両対応で、既定値を切り替えただけ。`LeapWordStatus.isSettled()`（旧マスター基準）を追加。② 辞典・出題範囲の絞り込みに「定着」チップを追加（`WORD_STATUSES` に `settled`、`WORD_STATUS_LABEL` に「定着」）。③ 学習記録は「マスター / 定着」の2値表示にし、Part別バーを定着（淡色）＋マスター（濃色）の積み上げに変更（`stats-settled` を追加）。④ ロードマップの残り語数・Part進捗・ホームカードの分母は **定着以上**（`isSettled`）で数え、従来と同じ数字になるよう揃えた（表示は「定着以上 n / m 語」）。⑤ フレンド比較（`tallyWordIds`）も `statusOf` を使い、Part別バーは「定着以上」、内訳に定着を追加。⑥ 実績 `mastered_*` は従来どおり「3回以上正解」＝定着基準のまま（解除済みは維持）。`tests/word-status.test.js` を16件に更新（既定strict・`strictMaster:false`・`isSettled`）。`APP_VER=leap-v80-master-strict` / `CACHE=leap-v103`。|
| 2026-12-04 | 🧭 **総合計画 R5 を実装**（⑧ 分野別の学習状況＋② ホーム整理）。① **分野別の記録**: `handleAnswer()` が `LeapWordStatus.recordAnswer(wordStats[id], activeQuizStyle(), 正誤)` を呼び、`wordStats[id].byStyle`（`normal` / `context` / `listening` / `spelling` / `ja_to_en`）に `{correct,total}` を加算する。`byStyle` が無い旧データは最初の解答時に、和英は `jaToEnStats`、残りは通常4択へ寄せて引き継ぐ（過去の内訳は復元不可。`SERVICE.md` と `updates_data.js` に明記）。従来の `total`/`correct` と `jaToEnStats` はそのまま維持。② **単語詳細の分野別表**: 「分野別の学習状況」を1行サマリ（状態・既プレイ分野の単純平均・最弱分野・`LeapWordStatus.nextStep()`）＋タップ展開の表（5分野すべて、未プレイも「未プレイ」で表示）にした。従来の和英ブロックはこの表に統合。③ **辞典一覧のバッジ**: 合算の正答率から、`LeapWordStatus.summaryOf()` による**既プレイ分野の単純平均＋最弱分野**に変更（絞り込み判定は従来どおり `getWordStatus`）。④ **ホーム整理**: プレイヤーカードと今日の目標リングを1枚に統合。今日のクエストと志望校ロードマップを `<details>` の要約カード（既定は閉・サマリに「達成数」「今日 n問・pct%」・開閉状態を `LEAP_HOME_LAYOUT_V1` に保存）にした。準メニューのタイルを7→5に統合し、「🎓 テスト」（到達度テスト／全国模試）と「🛍️ コレクション」（ショップ／実績）は `#home-hub-modal` のシートから選ぶ。`tests/word-status.test.js` に `recordAnswer` の3件を追加（計14件）。`APP_VER=leap-v79-style-home` / `CACHE=leap-v102`。|
| 2026-12-04 | 📖 **総合計画の R1〜R4 を実装**（本誌ビュー・辞書の次へ・累計解答の統一・デイリー・復習Part絞り）。① **共通基盤 `js/word-status.js`**（新規・DOM非依存）を追加し、`statusOf`（未学習/苦手/学習中/定着/マスターの5段階・`strictMaster` 既定false=従来のマスター）・`byStyleOf`・`directionStats`・`summaryOf`・`nextStep`・`lifetimeAnswers` を集約。`getWordStatus()`（`js/ui-stats-dict.js`）とフレンド集計（`js/cloud-sync.js`）が同じ関数を使う。②**本誌ビュー**（`js/dict-book.js` 再設計）は `spreadIndex` をやめ**紙面ページ `pageIndex`（1ページ=4語）**に統一。768px以上は見開き、未満は片面表示。めくりは 0.16s のスライド＋フェードのみ（`rotateY` の 0.38s を廃止、演出OFF/reduced-motion では即時）。ページ位置を `LEAP_DICT_BOOK_POS_V1` に保存し、開いた語を `db-entry--current` でハイライト。③**単語詳細の前/次**（`openWordDetail(id, {ids})`・`detailStep(±1)`・`#word-detail-nav`・←→キー）。辞典一覧から開いたときは絞り込み後の並びを文脈にする。④**累計解答の統一**: `bumpDailyLog()` で `userData.totalAnswers` を単調増加し、学習記録と詳細（`computeProgressSummary`）が `LeapWordStatus.lifetimeAnswers()`（`dailyLog` 合計・`wordStats` 合計・`totalAnswers` の最大）を使う。⑤**デイリー**: 30問（`DAILY_CHALLENGE_QUESTIONS`）、コイン2倍を廃止して段階報酬 `DAILY_REWARDS`（完走80＋70%以上60＋全問正解150＋7日連続200）と `userData.dailyStreak` を追加。⑥**復習のPart絞り込み**: `LEAP_REVIEW_FILTER_V1`（`partIds`・`limit` 既定20）、`reviewPriority()`（期日超過×間隔×誤答回数）で上位だけ出題、苦手一覧モーダルに Part チップ。テスト `tests/word-status.test.js`（11件）を追加（`sw.js` の `ASSETS` に `js/word-status.js`）。`APP_VER=leap-v78-dict-nav` / `CACHE=leap-v101`。|
| 2026-12-04 | 🗒️ **総合計画 `docs/総合計画_2026-12.md` を追加**（ドキュメントのみ・コード変更なし）。8つの要望（①本誌ビューのページ概念と軽いめくり／②ホームのシンプル化／③忘却曲線のPart絞り込み／④マスター基準の厳格化と中間段階「定着」／⑤デイリーチャレンジ改善／⑥累計解答の統一／⑦辞書の「次の単語」／⑧和英・英和など分野別の学習状況）について、現状のコード事実・方針・実装案・追加の改善/別視点/発展・影響ファイル・検証・リスク・リリース単位まで整理した。§9.5 に共通基盤 `js/word-status.js`（判定・集計の一元化）を提案。実装は未着手。`APP_VER` / `CACHE` は変更なし。|
| 2026-12-03 | 🔊 **古文の読み上げを現代仮名遣いの読みに修正**。これまでは TTS が画面の歴史的仮名遣いをそのまま読むため、「あはれなり」を「あはれなり（aharenari）」、「なほ」を「なほ」と読んでいた。新規 `js/kobun-reading.js`（`LeapKobunReading`、DOM 非依存）を追加し、読み上げ時だけ現代仮名遣いに変換する。①語中のハ行→ワ行（あはれ→あわれ / なほ→なお / いふ→いう / おほす→おおす）、②ゐ・を・ぢ・づの字種（ゐる→いる / をかし→おかし / めづ→めず）、③長音（けふ→きょう / せう→しょう / まうす→もうす / やう→よう / ぎやうがう→ぎょうごう）、④促音化（思ひて→思って / いひたる→いったる）、⑤語尾の「ふ」→「う」（ならふ→ならう）。語頭のハ行（はべり / ふるさと / ひま）は変えない。自動変換で崩れる語（つかうまつる・あらまほし・なでふ・いうなり など）は `OVERRIDES` で個別指定し、`word.reading` があれば優先する。適用先は `speakQuizWord()`（クイズ・単語詳細）、`speakQuizExample()` / `speakDetailExample()`（古文の例文）で、音声は `ja-JP`。例文クイズ・和英4択の解答後読み上げも同じ関数を通す。画面表示・保存データは変更なし。単体テスト `tests/kobun-reading.test.js`（11件）を追加し、古文293語の変換結果を目視確認。`sw.js` の `ASSETS` に追加。`APP_VER=leap-v77-kobun-tts` / `CACHE=leap-v100`。|
| 2026-12-03 | 🇯🇵→🇺🇸 **和英4択（Active語彙化）モード（計画書 Phase 2 の ②）**。出題スタイルに `ja_to_en` を追加し、範囲選択のスタイル行に「🇯🇵 和英」ボタン（`#style-btn-ja-to-en`、5列。狭い画面では折り返し）を追加した。日本語の語義＋品詞バッジを問題文（`#quiz-ja-box`）に出し、選択肢は `buildQuizQuestion(targetWord, "word", …)` の英単語4択（ダミーは同品詞・苦手・似た綴り優先の共通 `pickDistractorWords()`）。解答後に `revealJaToEnAnswer()` が見出し語・IPAを開示して読み上げ、出題時は答えが見えるため自動読み上げをしない。選択肢の下の語義表示は和英では出さない。正誤は `wordStats[id]` の共通記録に加えて `wordStats[id].jaToEnStats` に別枠記録し、単語詳細シートに和英正答率を表示（`js/cloud-sync.js` の統合も `jaToEnStats` を保持）。古文ゾーンでは押すと案内を表示して通常4択に固定。`APP_VER=leap-v76-ja-to-en` / `CACHE=leap-v99`。|
| 2026-12-03 | 🎯 **デイリー＆ウィークリークエスト（計画書 Phase 2 の ⑦）**。ホームに「🎯 今日のクエスト」カード（`#home-quests-card`）を追加し、デイリー3件（20問解答・15問正解・クイズ1回完走）とウィークリー3件（100問解答・70問正解・4日学習、月曜はじまり）を進捗バー付きで表示する。判定・付与は新規 `js/quests.js`（`LeapQuests.normalize` / `counters` / `evaluate`）に集約し、進捗は既存の `dailyLog`・`expLog` と新規 `userData.quizLog`（`recordQuizCompletion` が `bumpQuizLog()` で記録）から求める。達成すると `checkQuests()`（`updateUserUI()` の先頭）が自動でコインを付与し、`userData.quests` に記録するので二重付与しない。今日の3件を全達成した日は `LEAP_QUEST_ALL_DONE_V1` で1日1回だけ紙吹雪を出す。クラウド統合は `quizLog` を日付ごとの max、`quests` を期間が新しい方＋達成済みの和集合でマージ。`sw.js` の `ASSETS` に `js/quests.js` を追加、単体テスト `tests/quests.test.js`（11件）を追加。`APP_VER=leap-v75-quests` / `CACHE=leap-v98`。|
| 2026-12-03 | 📜 **古文単語の単語と例文のずれを修正**。`kobun/kobun_words_data.js` の No.51〜53・68・69・77・78・89・90・100・101・114〜123・140〜141 の23語で、`num` / `id` が元データ `古文単語データ/*.txt` の見出し番号と食い違っていた（例: No.100 が「さらなり」、No.101 が「きよらなり」と逆）。例文・解説は txt から番号順に生成した `kobun/kobun_details_data.js` 側が正しいため、単語データの番号を txt に合わせて振り直し、同じ番号どうしが対応するようにした。`kobun_details_data.js` は再生成しても差分なし。全293語について txt の見出しと `word` の一致（不一致0件）・`num`/`id` の重複なし・各語の例文の空欄語がその語の活用形になっていることを機械確認。`APP_VER=leap-v74-kobun-example-fix` / `CACHE=leap-v97`。|
| 2026-12-01 | 👑 **月間MVP・称賛（計画書 Phase 1 の R6）**。ランキングに「今週 / 今月」の期間タブを追加し（`js/weekly-ranking.js` に `monthStart` / `resolveRange` / `periodStats` / `monthlyStats` / `topEntry` を追加）、「今月」表示では1位を「👑 今月のMVP」としてパネル上部に表示する。MVPと各フレンド行に「👏 称賛」ボタンを追加し、`friend_praises`（`from_id` / `to_id` / `month` で一意、送信者と承認済みフレンドのみ書けるRLS）に1人1回/月で保存する（`praiseFriend()` / `loadPraises()`）。**SQL未適用の環境ではボタンを出さず、ランキングとMVP表示はそのまま動く**。移行SQLは `supabase/migration_friend_praises.sql`（何度実行しても安全）。テストは `tests/weekly-ranking.test.js` に月間・MVPの5グループを追加。`APP_VER=leap-v73-monthly-mvp` / `CACHE=leap-v96`。|
| 2026-12-01 | 🏆 **フレンド内の週間ランキング（計画書 Phase 1 の R1）**。フレンド画面の「🏆 順位」タブで、今週（月曜はじまり〜今日）の獲得EXP・正解数をフレンド内で並べる。DBスキーマ変更なしで、同期済み `user_progress.user_data` から集計する。純粋ロジックは `js/weekly-ranking.js`（`weekStart` / `weeklyStats` / `buildRanking` / `medal`）。日別の獲得EXPを `userData.expLog` に記録し（`grantCorrectAnswerReward()`、最大120日分）、正解数は「1問正解=10 EXP」で換算。指標は「EXP / 正解数」で切替、同値は同順位、自分は青枠＋「あなた」。未ログインは自分のみ＋ログイン導線、フレンド0人は追加導線。クラウド統合は `expLog` を日付ごとの max でマージ。テスト `tests/weekly-ranking.test.js`（7グループ）。`APP_VER=leap-v72-weekly-ranking` / `CACHE=leap-v95`。|
| 2026-12-01 | 🧠 **忘却曲線をSM-2に刷新（計画書 Phase 1 の ③）**。`js/sm2.js` を新規追加（`qualityFromAnswer` / `efAfter` / `review` / `isGraduated` / `fromStage`）。固定ステージ（1→3→7→14日）をやめ、正答までの時間（1.5秒未満=5 / 3秒未満=4 / それ以上=3、誤答=0）から EF（初期2.5・下限1.3）と次回間隔（`I1=1`・`I2=3`・`In=round(I(n-1)×EF')`）を計算する。`userData.sm2Data` に語ごとの状態を保存し、旧 `stage` だけのデータは `fromStage()` で移行。卒業条件は「次回間隔20日以上」（旧ステージ4クリアと同じ回数目安）。`js/cloud-sync.js` のクラウド統合に `LeapCloudMerge.mergeSM2` を追加し、苦手一覧に「間隔 n日」バッジを追加。テスト `tests/sm2.test.js`（9グループ）＋ `tests/cloud-merge.test.js` に3ケース追加。`APP_VER=leap-v71-sm2` / `CACHE=leap-v94`。|
| 2026-12-01 | 👥 **フレンドタブのハブ化（計画書 Phase 0 の 0）**。新画面 `screen-friends` を追加し、`screen-social` は「アカウント・同期・公開範囲」専用に縮小（設定パネルは常時表示）。ハブは自分のカード（フレーム・アバター・称号・Lv・連続学習・フレンドコード＋コピー／招待／更新）、通知バッジ（申請＋未読共有）、5タブ（👥フレンド／📨申請／📥共有／🏆順位・⚔️対戦は準備中表示）。未ログイン時はローカルプレビュー（称号・Lv・連続日数・コイン）とログイン導線を表示。`js/cloud-sync.js` に `openFriends()` / `renderFriendsHub()` / `FRIENDS_TABS` を追加、`renderSocial()` を2画面対応に、`switchSocialTab()` をフレンド用タブ（friends/requests/shares/ranking/battles）に限定。招待リンク（`?friend=`）・共有導線はフレンド画面へ直接遷移。`js/core.js` の `SCREENS` とホームのメニュータイルに「👥 フレンド」を追加。`APP_VER=leap-v70-friends-hub` / `CACHE=leap-v93`。|
| 2026-12-01 | 💫 **演出・マイクロインタラクション強化（計画書 Phase 0 の ⑧）**。`js/effects.js` を新規追加し、①**紙吹雪**（`launchConfetti()`、外部ライブラリなしの canvas 実装。全問正解・到達度テストS判定・実績解除で発火。演出OFF・タブ非表示・canvas非対応時はスキップ）、②**コンボ音程**（`comboFeedbackFrequency()`、正解音が半音ずつ上昇・12コンボで頭打ち。`playAnswerFeedback(isCorrect, combo)` にコンボ数を渡すよう変更）、③**演出 ON/OFF**（設定シートの「💫 演出アニメーション」、`LEAP_MOTION_V1`。未設定は OS の `prefers-reduced-motion` に連動し、OFF 時は `html.leap-motion-off` で CSS アニメーションも停止）を実装。`assets/css/app.css` に motion-off / reduced-motion の停止ルール、`sw.js` の `ASSETS` に `js/effects.js` を追加。単体テスト `tests/effects.test.js`（7グループ）を追加。計画書の ⑧ を実装済みに更新。旧版で削除済みのコンボ背景明滅・発光は再導入していない。`APP_VER=leap-v69-motion-fx` / `CACHE=leap-v92`。|
| 2026-12-01 | 📜 **古文単語 189〜293 追加（4章の残り100語 + 5章13語）**。`kobun/kobun_words_data.js` に ID 10189〜10293 の105語を追加（part 104=4章 No.189〜280・part 105=5章 No.281〜293）。`kobun/kobun_details_data.js` を再生成（293語・例文639件、うち例文クイズ対象607件。No.254 は原本のページ欠損で例文なし）。`js/core.js` のサブ説明文を「1〜5章293語」に更新。4章が完成し、5章も一部が COMING SOON から解放される。`APP_VER=leap-v68-kobun293` / `CACHE=leap-v91`。|
| 2026-11-30 | 🎨 **古文まとめ・付録をLEAPの参考資料タブと同じ構成に整形**。`js/ui-stats-dict.js`: `KOBUN_REFERENCE_TEXT` の生テキスト表示をやめ、`parseKobunReferenceText`（`------`/`【章見出し】`区切りで章に分割）、`kobunRefChapterHtml`（`■`＝節カード、`★`＝注釈、`【】`＝小見出し）、`kobunRefQuestionHtml`（`□N` の設問・選択肢・解答・訳を1枚のカードに集約）、`kobunRefTermHtml`（`1. [語]（読み）：訳` を見出し＋読みバッジの行に）、`kobunRefInline`（`[ ]` の赤字をピンク強調）を追加。`renderKobunReference` / `setKobunReferenceTab` で章タブ（17章）を描画。`index.html`: `kobun-reference-pre` を `kobun-reference-tabs` ＋ `kobun-reference-content` に置換。データ（`kobun/kobun_reference_data.js`）は変更なし。`APP_VER=leap-v67-kobun-reference-layout` / `CACHE=leap-v90`。|
| 2026-11-30 | 🐛 **古文辞典の「古文まとめ」ボタンで画面が真っ白になる不具合を修正**。`js/core.js` の `SCREENS` に `screen-kobun-reference` が入っておらず、`navigate()` が全画面を `hidden` にしたまま対象を表示できていなかった。`SCREENS` に追加。`index.html` の `COMMUNITY_SCREEN_LABELS` に「古文まとめ」を追加（意見箱の送信元ラベル）。`APP_VER=leap-v66-kobun-reference-fix` / `CACHE=leap-v89`。|| 2026-11-30 | 📝 **例文クイズの複数例文表示・古文まとめ画面追加**。`js/quiz-engine.js`: `getContextData` に `allExamples` を追加、`renderContextExamples` 関数を新設し複数例文を丸番号付きで描画（LEAP・古文共通）。`revealContextAnswer`/`renderQuestion` を `renderContextExamples` 利用に統一。`index.html`: `quiz-context-sentence` を `quiz-context-examples`＋`quiz-context-ja-wrap` に変更、`screen-kobun-reference` 追加、辞典の語源ボタンを `openDictReference()` に変更。`js/ui-stats-dict.js`: `openDictReference`/`openKobunReference` を追加。`js/core.js`: `applySubject` でボタンラベル切り替え。`kobun/kobun_reference_data.js` 新規追加（古文まとめ・付録テキスト）。`APP_VER=leap-v65-multi-example` / `CACHE=leap-v88`。|
| 2026-11-30 | 📜 **古文単語 151〜188 追加（3章・最重要敬語30語 + 4章一部8語）**。`kobun/kobun_words_data.js` に ID 10151〜10188 の38語を追加（part 103=3章・part 104=4章）。`kobun/kobun_details_data.js` を再生成（188語・例文448件）。`patches/build_kobun_details.js` の最大語数を動的化。`js/core.js` のサブ説明文を「1〜3章188語」に更新。3章・4章の COMING SOON が自動解除される。`ROADMAP_FEATURE_EXPANSION.md` に `FRIEND_FEATURES_PLAN.md` を統合し後者を削除。`docs/鉄則.md` を追加。`APP_VER=leap-v64-kobun188` / `CACHE=leap-v87`。|
| 2026-11-29 | 👥 **フレンド機能拡張 Phase 0（比較・平均・学習中ステータス）**。`js/cloud-sync.js` に R5（フレンド平均との比較サマリカード）、S2（学習中ステータス＝最終同期の相対表示）、A1（レーダーチャート比較）、A3（直近7日の学習カレンダー比較）を追加。フレンド一覧に「あなた vs フレンド平均」カード、フレンド詳細モーダルに比較セクション（Canvas レーダー＋7日棒グラフ）を表示。詳細ログ非公開時はロック表示。総合計画書 `FRIEND_FEATURES_PLAN.md` を追加。`APP_VER=leap-v63-friend-compare` / `CACHE=leap-v86`。|
| 2026-11-29 | 🔊 **クイズ画面に音声読み上げのON/OFFボタンを追加し、開催中の模試に「受験済み」を表示**。①`screen-quiz` の進行バー右側に `#quiz-voice-toggle` を追加（`onclick="toggleVoice()"`）。これまで設定シート専用だった音声トグルの中身を `refreshVoiceButtons()` に共通化し、設定シートの `#voice-toggle-icon` / `#voice-toggle-label` とクイズのボタンを同じ `userData.voiceEnabled` で同時に更新、`aria-pressed` と title も追随。②模試のバッジ判定を `mockExamBadge` に集約し、受験済み判定 `mockHasTaken`（`mockLocalResult` または `LEAP_MOCK_HISTORY_V1` に記録あり）を追加。開催中でも受験済みの回は「受験済み」と表示するようにした（`mockRenderExamList` / `mockRenderStatus`）。`APP_VER=leap-v62-quiz-voice` / `CACHE=leap-v85`。|
| 2026-11-29 | ✨ **タップ後に残る光りを解消し、ダークモードのお知らせと模試の終了表示を調整**。①タップした要素の hover 色がタッチ端末で残る問題に対して、Tailwind の `future.hoverOnlyWhenSupported` を有効化（`hover:` を `@media (hover: hover) and (pointer: fine)` に限定）、自前 CSS の `:hover`（`.menu-tile` / `.reader-target` / ダーク時の `hover:bg-*`）も同じメディア条件に移動し、`-webkit-tap-highlight-color: transparent` を追加。②`#home-announcements` のダーク配色（暗い面＋琥珀色の文字、`text-amber-700/70` などスラッシュ付きクラスの視認性）を修正し、ホームの各お知らせ行から「模試へ」ボタンを外した（一覧モーダルの導線は維持。`hover:bg-amber-100/60` はダーク上書きが常時当たっていたため `hover:bg-amber-100` に変更）。③連続正解の背景明滅・発光（`feverPulse5` / `feverPulse10` / `feverTextGlow*` と `.fever-*-active`）を削除し、コンボバッジのポップとトーストのみ残した。④模試の終了バッジを「終了済み」、結果が端末にある回は「受験済み」と表示（`mockRenderExamList` / `mockRenderStatus` / カウントダウン）。`APP_VER=leap-v61-ui-polish` / `CACHE=leap-v84`。|
| 2026-11-29 | 🧩 **全問出題でクイズを開始できない不具合を修正**（`js/quiz-engine.js` `pickDistractorWords`）。原因は「出題セット内の正解はダミーに使わない」`blocked` が、出題数「全問」＝セットがプール全体のときにプールの全語義を塞ぎ、ダミー候補が0件→ `options.length < 4` で全問除外されていたこと（現在UI・クラシックUIの共通経路。例文・リスニング・スペルも同じ生成を通る）。4択に足りないときは `blocked` を外してプール→ `ALL_WORDS` の順に補充する最終パスを追加（同一語・同一語義は除外、ID 空間はまたがない）。回帰テスト `tests/distractor-options.test.js`（6ケース）を追加。`APP_VER=leap-v60-distractor-fallback` / `CACHE=leap-v83`。|
| 2026-11-29 | 📜 **開発の鉄則を `docs/鉄則.md` に明文化**。「ファイルを編集したら必ず更新情報（`SERVICE.md` §16／利用者向けは `updates_data.js`）に追記する」を筆頭に、数値・保存キーの本文反映、`APP_VER` と `CACHE` の同時更新、`sw.js` の `ASSETS` 追加、`<head>` インライン3ブロックの外部化禁止、`patches/` 再実行禁止、`LEAP_` 接頭辞、秘密情報・`noindex`、検証手順、完了チェックを一覧化。`AGENTS.md` と `SERVICE.md` 冒頭の更新ルールから参照。コード変更なし（`APP_VER=leap-v59-classic-ui-shared` / `CACHE=leap-v82` 据え置き）。|
| 2026-11-29 | ♻️ **クラシックUIを共有エンジンへ接続**。出題セット生成（`buildQuizQuestions` / `buildQuizQuestion` / `pickDistractorWords(..., pool)`）、正解報酬（`correctAnswerCoinBonus` / `grantCorrectAnswerReward`）、誤答記録（`recordWrongAnswer`）、完走記録（`recordQuizCompletion`）、学習カレンダー（`bumpDailyLog`）を `js/quiz-engine.js` の共通関数に切り出し、現在UIとクラシックUIの両方が同じ実装を使うようにした（`classic-mode.js` は描画専念）。旧称号マスタは `js/core.js` の `CLASSIC_TITLES` / `CLASSIC_DEFAULT_TITLE_ID` に移し、HTML と cloud-sync の二重定義（「単語ビギナー」リテラル）を削除。Part名・説明は `LEAP_PARTS` を参照。`APP_VER=leap-v59-classic-ui-shared` / `CACHE=leap-v82`。|
| 2026-11-29 | 🕰️ **クラシックUI（初期版）を追加**（`js/classic-mode.js` ＋ `screen-classic-*` 5画面）。設定・その他の「表示モード」で現在UIと切替（`LEAP_UI_MODE_V1`）。単語は現在の `LEAP_WORDS_DATA`（Part 1〜5・全2300語、カスタム範囲可）を使い、コイン・EXP・レベル・`wordStats`・`weakWords`（`source: "classic"`）・`dailyLog`・`scoreHistory`・`totalQuizzes`・`maxComboEver`・実績は現在のUIと完全共有。旧ショップの称号8種だけは `userData.classic = { highScore, ownedTitles, equippedTitle }` として前称号／後称号とは分離し、クラウド統合でも和集合・最大値でマージ。旧版（`LEAP_QUIZ_USER_DATA`）の称号・ハイスコアは初回に引き継ぐ。`APP_VER=leap-v58-classic-ui` / `CACHE=leap-v81`。|
| 2026-11-29 | 🛒 **ショップのタブ帯を仕上げ**。横スクロール化しただけでは端で文字が切れて「壊れて見える」ため、①細いスクロールバーを常時表示（`.shop-tabs-scroll`）、②スクロールできる側にだけ端のフェード（`#shop-tabs-fade-left` / `#shop-tabs-fade-right`、`updateShopTabScrollHints()`）、③選択タブの中央寄せを `scrollIntoView` からタブ帯限定の `centerShopTab()` に変更（ページ全体が横スクロールしない）、④ショップ表示時に `initShopTabs()` でタブ位置とフェードを初期化、を追加。`APP_VER=leap-v57-shop-tab-scroll-hint` / `CACHE=leap-v80`。|
| 2026-11-29 | 🛒 **カスタムショップのタブをスクロール式に刷新**。タブ数増加（前称号/後称号/フレーム/絵柄/アイテム/実績）に伴い、狭い画面で各ボタンの文字やバッジが圧縮されて被る問題を解消。`flex-1` の強制均等幅を廃止し、水平スクロールコンテナ（`-webkit-overflow-scrolling: touch`、`no-scrollbar`）に変更。十分なパディング（`px-3 py-2 text-xs`）と角丸バッジを確保し、タブ選択時に `scrollIntoView` でアクティブなタブが中央へスムーズにスクロールするように改善。`APP_VER=leap-v56-shop-tab-scroll` / `CACHE=leap-v79`。|
| 2026-11-29 | ⚡ **音声読み上げ速度調整・間違い直し連続復習ループ・ストリークフリーズ（身代わり保護）を追加**。①**読み上げ速度調整**（`LEAP_TTS_SPEED_V1`、`0.8x` / `1.0x` / `1.2x` / `1.5x`）：設定シートに選択ピルを追加し、リスニング出題画面（`quiz-listening-box`）にも現在の速度バッジを配置してタップで即時トグル・再再生可能にした。`speakEnglish` の `utter.rate` に適用。②**間違い直し連続復習ループ**（`quiz-engine.js`）：結果画面の「🔥 間違えた単語だけ復習」をループ化（`isMistakeReviewLoop`）。まだ誤答があれば「🔥 残り n 問 をさらに復習（あと少し！）」で即座に再挑戦でき、全問正解で「🎉 間違い直し完全制覇！」の専用祝福カードとトーストを表示。③**ストリーク・フリーズ（身代わり保護）**（`userData.streakFreezeCount`）：体調不良等で1日学習が空いた際、フリーズを1個自動消費して連続日数を維持・保護（+1継続）。ショップ（`screen-shop`）に「❄️ アイテム」タブを新設し 500 Coin で購入可能（最大2個所持）。ホーム画面のストリーク表示に所持バッジ（`❄️×N`）を追加。④単体テスト `tests/streak-freeze.test.js`（7件）を追加。`APP_VER=leap-v55-ux-polish` / `CACHE=leap-v78`。|
| 2026-11-28 | 🔔 **ホーム画面に通知許可案内バナーを追加**（`#home-notification-banner`、`js/notification.js`）。通知がOFF（未許可または無効化）の場合にホーム画面へ案内カードを表示し、「🔔 通知をONにする」をタップするとワンタップでブラウザ通知権限のリクエストとリマインダー有効化が行えるように改善。通知が有効化されるとバナーは自動で非表示となる。単体テスト `tests/notification.test.js`（7件）に状態判定のテストを追加。`APP_VER=leap-v54-home-notif-prompt` / `CACHE=leap-v77`。|
| 2026-11-28 | 🔔 **学習リマインダー通知**（ブラウザ経由の Web Notification API / Service Worker `showNotification`）を追加（`js/notification.js`）。①設定モーダル（`#settings-modal`）に「🔔 学習リマインダー通知」を追加し、専用設定モーダル（`#notification-modal`）で通知権限の許可リクエスト、毎日の通知時刻（`<input type="time">`、初期値 `20:00`）、忘却曲線の復習対象通知・連続記録（ストリーク維持）通知の ON/OFF、即時テスト通知を操作可能にした。②アプリ起動中およびバックグラウンド時に定期チェックを行い、設定時刻に未学習かつ同日未通知（`LEAP_NOTIF_LAST_DATE`）であれば通知を発行。③Service Worker（`sw.js`）に `notificationclick` を追加し、通知タップ時にアプリへフォーカスまたは起動。④単体テスト `tests/notification.test.js`（6件）を追加。`APP_VER=leap-v53-notification-reminder` / `CACHE=leap-v76`。|
| 2026-11-28 | 📖 単語辞典の**本誌ビューを見開きレイアウトに刷新**（`js/dict-book.js` 再設計）。LEAP本誌の見開きを忠実に再現：見開き1組＝左4語/右4語、1語＝本誌1エントリを3カラム（左＝淡い青のパネルに番号・見出し語・IPA・品詞、中＝品詞の赤い小枠＋語義①〜（赤）・▸付きメモ、右＝①②の例文と訳、`【…】` を赤太字）で表示。赤いリボンのセクション見出し・右ページの running head（`Active Vocabulary（基幹語）`）・外側下のノンブル・右端の Part 縦タブを追加。前後の見開きへ「ページをめくる」（ボタン／スワイプ／←→キー、`flip-next`/`flip-prev`）。768px未満は縦積み、ダークモードでも紙面は明るいまま。古文単語は対象外。`APP_VER=leap-v52-dict-book-spread` / `CACHE=leap-v75`。|
| 2026-11-28 | 📖 単語辞典に**本誌ビュー**を追加（`js/dict-book.js`）。LEAP本誌の見開き風に、左ページへ見出し語・発音記号・語義・頻出/派生メモ、右ページへ例文と訳を表示し、前後の単語へ「ページをめくる」ように移動できる（ボタン／スワイプ／←→キー、`flip-next`/`flip-prev` の CSS アニメーション）。辞典ヘッダーの「📖 本誌」と単語詳細の「📖 本誌ビュー」から開く。768px未満は縦積み、ダークモードでも紙面は明るいまま。`APP_VER=leap-v50-dict-book` / `CACHE=leap-v73`。|
| 2026-11-28 | 🎯 志望校ロードマップの設定を作り直し。①**志望校選択**: datalist をやめ、入力に合わせて絞り込むタップ選択リスト（最大40件・難易度ラベル付き）に変更。一覧に無い場合はそのまま入力で自由登録。②**試験日**: 学年（高1/高2/高3/既卒）と入試区分（私大一般 2/1・国公立2次 2/25）を選ぶと一般的な試験日を自動設定（`LeapRoadmapPlan.defaultExamDate`）。日付は個別に上書きでき、`grade` / `examType` も `userData.roadmap` に保存。③**逆算プラン**: 差し引く対象を「学習済み」から**マスター済み**（3回以上正解かつ正答率90%以上＝`getWordStatus`）に変更し、1日の新規語数・Part期限・進捗バー・ホームカードの表示もマスター基準に統一。④単体テストに試験日算出のケースを追加（`tests/roadmap.test.js` 11件）。`APP_VER=leap-v49-roadmap-ux` / `CACHE=leap-v72`。|
| 2026-11-28 | 📐 ホームの準メニューを3列のコンパクトタイルに集約。前回追加したショップ・実績を含む6項目（到達度テスト・全国模試・学習記録・語源ラッシュ・ショップ・実績）を `grid-cols-3` の低いタイル（アイコン＋ラベル＋9pxの補足）に変更し、2列カード3段→3列2段にしてホームの縦の長さを削減した（補足の文言は維持しつつ、320px 幅で溢れる文言は短縮）。見出しも実態に合わせて「もっと学ぶ」→「メニュー」に変更。タイルの見た目は `assets/css/app.css` の `.menu-tile`（`--icon` / `--label` / `--sub` / `--shop` / `--row`、ダークモード対応）に集約し、HTML 側はクラス 1 つで書けるようにした。`APP_VER=leap-v48-home-compact` / `CACHE=leap-v71`。|
| 2026-11-28 | 🏠 準メニュー（ショップ等）を上層に移動。①「📚 ほかのメニュー」の折りたたみを廃止し、`#home-more-menu` として常時表示に変更。到達度テスト・全国一斉模試・学習記録・語源ラッシュに加えて、**ショップ**と**実績**を2列カードで追加した。②ヘッダーのコイン表示をボタン化（`#header-coins-btn`）し、タップで `screen-shop` を開けるようにした（PC幅では「ショップ」ラベル付き）。③設定シート内のショップ導線は残す。`APP_VER=leap-v47-home-menu` / `CACHE=leap-v69`。|
| 2026-11-28 | 📣 アップデート情報の閲覧と、管理者向けの未対応意見通知を追加。①`updates_data.js`（`LEAP_UPDATES`）に**利用者向け**の更新履歴を持たせ、ホーム下部・設定から開ける `updates-modal` で表示（タグ・version・日付・箇条書き。先頭に「最新」）。未読は `LEAP_UPDATES_SEEN_V1` と比較して NEW バッジを出す。②ホームに `#home-admin-feedback` を追加し、ログイン中の管理者に限り `feedback` の未対応（`new`/`reading`）件数を表示。`feedback` の SELECT は `is_admin()` の RLS しか通らないため、**非管理者は 0 件で非表示**（専用RPC・スキーマ変更なし）。ログイン/同期時とホーム表示時に更新し、「開く」で `admin.html#feedback` の意見箱タブを直接開く（`applyHashTab`）。`APP_VER=leap-v46-updates-admin-notice` / `CACHE=leap-v68`。|
| 2026-11-28 | 🔤 忘却曲線クイズで発音記号が出ない問題を修正。①原因は復習プールが `weakWords` の保存レコード（`id/word/meaning` のみ）で、`detail.ipa` を持たないまま出題していたこと。`startWeakWordsQuiz` で出題時に `ALL_WORDS` の単語オブジェクトへ置き換えるようにした（発音記号・品詞・例文も通常クイズと同じになる）。②`wordIpa(w)` を追加し、`detail.ipa` → `w.ipa` → `LEAP_WORD_DETAILS[id].ipa` の順にフォールバック（詳細未展開の単語でも表示）。`applyWordIpa` もこれを使う。③苦手単語一覧（モーダル）と結果画面の誤答一覧にも発音記号を表示。`APP_VER=leap-v45-weak-ipa` / `CACHE=leap-v67`。|
| 2026-11-28 | 🏫 模試の採点を難易度ベースに作り直し、志望校ロードマップとログイン導線を追加。①**難易度タグ**: `difficulty_data.js` に Part ごとの困難度（Part 1–5 を個別に設定）を持たせ、単語は Part から難易度を引く（`LEAP_DIFFICULTY.words` で語ごとの上書き可）。②**偏差値**: 素点＋理論平均のブレンドをやめ、4択の当て推量 c=0.25 を考慮した **3PL + EAP**（`js/mock-score.js`、事前分布 N(0,1)・θ を0.1刻み）で能力推定し `50+10θ`。Part 1 だけ全問正解しても 75 に張り付かず（30問全正解 → 62.8、目安 51–74）、発展語を取ると上がる。受験者0人でも算出できるので母数不足でも偏差値が出る。③**判定**: 事後 SD の90%区間を出し、**下限**で tier 別 A〜D を判定（`LeapMockScore.judgeTier`）。N<5 でもモデル推定があれば暫定扱いにしない。④**DB**: `mock_exams.question_levels` と `mock_ability_deviation()` を追加し、RPC の偏差値を差し替え（未設定回は従来式へフォールバック）。`supabase/migration_mock_difficulty.sql` を同梱。⑤**ロードマップ**: 志望校＋試験日から1日の語数と Part ごとの期限を逆算（`js/roadmap.js` / `LeapRoadmapPlan`）。ホーム常設カード＋`screen-roadmap` を追加し、今日の目標リングをノルマに連動。⑥**ログイン導線**: ホームのプレイヤーカード・設定の先頭・初回ガイド3・模試の成績表／案内にログインボタンを追加。⑦「いつでも実力診断模試」を Part 均等の30問にし、偏差値・志望校判定の目安を端末内で表示。⑧単体テスト `tests/mock-score.test.js`（12件）・`tests/roadmap.test.js`（10件）を追加。`APP_VER=leap-v44-mock-difficulty-roadmap` / `CACHE=leap-v66`。|
| 2026-11-28 | ☁️ 忘却曲線（苦手単語）のクラウド同期を修正。①統合ルールが `nextReview` の**早い方**を採用していたため、スマホで復習を進めても PC 側の古いデータとのマージで期日が巻き戻り、「本日復習」が消えなかった。**`lastReviewed` が新しい方を正**とするルールに変更（同日なら stage → nextReview の遅い方、`count` は多い方）。②ステージ4クリアで苦手から削除すると他端末の古いデータから復活していたため、`graduatedWords`（克服日の記録）を追加。③`cloudPush()` が書き込み前にクラウドの更新を確認し、**他端末が新しければ先に取り込んで統合**するようにした（古いローカルで上書きしない）。マージ規則は `js/cloud-merge.js` に切り出し、`tests/cloud-merge.test.js`（10ケース）を追加。`APP_VER=leap-v43-cloud-weak-merge` / `CACHE=leap-v65`。|
| 2026-11-28 | ⏯ 「つづきから」の保存の取り扱いを修正。①以前は**新しいクイズを開始した瞬間に保存を削除**しており、別の範囲を試しただけで前回の続きが黙って消えていた。これをやめ、**上書きは2問目以降に進んだときだけ**（`LeapQuizResume.canOverwrite`）にした。②完走／中断時も**そのクイズの保存だけ**を消すようにし（`clearResumeStateIfCurrent` / `matchesQuiz`）、1問だけの別クイズをやっても別の「つづき」が消えないようにした。③保存形式・検証を `js/quiz-resume.js` に切り出し、**依存なしで回せる単体テスト `tests/resume.test.js`（10ケース）**を追加。`APP_VER=leap-v42-resume-guard` / `CACHE=leap-v64`。|
| 2026-11-28 | 🎧 発音記号（IPA）の抜き取り校閲。①元テキスト `604_702.txt` は 615=obey / 616=resist なのに `words.json` と `words_data.js` が逆順だったため、resist の下に **obey の発音記号 `[oubéi]`** が表示されていた。番号を書籍どおり 615=obey（`[oubéi]`）/ 616=resist（`[rizíst]`）に修正（`words_data.js` / `LEAP単語データ/words.json`、`examples_data.js` の詳細は変更なしで整合）。②例文データに混入していた数学記号 **`∫`（積分記号）を `ʃ` に**（31箇所）、ギリシャ文字の混入 3 件（`conservation` / `veterinarian` / `scenario` の `έ`・`ὰ`）を修正。長音記号のゆれ（半角 `:`）を本来の **`ː`** に統一（111箇所。元テキストは 118 箇所）。③全 2,300 語の発音記号を綴り・辞書発音（CMUdict）と機械照合し、子音骨格の食い違い・重複・欠損が上記以外に無いことを確認。`APP_VER=leap-v41-ipa-proofread` / `CACHE=leap-v63`。|
| 2026-11-28 | 🧩 小粒な改善をまとめて導入。①スペル・リスニングに出題語の**文字数ヒント**（`quiz-spelling-length` / `quiz-listening-length`）。②**中断したクイズの再開**（`LEAP_QUIZ_RESUME_V1`、ホームのつづきからバナー、`resumeQuiz` / `discardResumeQuiz`）。③ホームに**今日の目標リング**（20問／日、`dailyLog` 連動、達成トースト）。④正誤の**効果音・バイブ**（`LEAP_FEEDBACK_V1`、設定でON/OFF）。⑤結果画面に**「🔥 間違えた単語だけ復習」**ボタン（`reviewResultMistakes`、誤答が無いときは非表示）。⑥**PWA更新バナー**（勝手にリロードせず「更新する」で再読み込み）。⑦ホームに**前回の到達度テストカード**（判定・正答率・もう一度）。⑧辞典に**頭文字ジャンプ**（A–Z／あ〜わ）。⑨`examples_data.js`（2MB超）を **defer 読み込み**にして初回描画をブロックしないようにし、参照側は `builtinExamples()` / `LEAP_EXAMPLES_READY` で追従。`APP_VER=leap-v40-polish-batch` / `CACHE=leap-v62`。|
| 2026-11-28 | 🔤 スペル入力のテンポ改善。出題時に `#quiz-spelling-input` を自動フォーカスし、毎問の「入力欄タップ」を省くようにした（スペルボックスの余白タップでもフォーカス）。入力欄に `lang="en"` / `autocapitalize="off"` / `enterkeyhint="go"` を付け、スマホではキーボードを英字（ABC）に切り替える旨を明記。※当初はアプリ内 QWERTY キーボードも実装したが、端末標準キーボードの方が扱いやすいため同日に廃止（`quiz-spelling-pad` / `LEAP_SPELLING_KB_V1` は現存しない）。`APP_VER=leap-v39-spelling-autofocus` / `CACHE=leap-v61`。|
| 2026-11-28 | 🏆 実績を 93 → **115** に増強し、進捗が見えるようにした。①到達度テスト・語源ラッシュ／神経衰弱・累計解答数・1日の解答数・Part 4/5 制覇・古文150語踏破などを追加（カテゴリ `exam` / `game` を新設）。②数値系の実績に `progress` / `ACHIEVEMENT_PROGRESS` を追加し、未達成の行に進捗バーと「n / m」を表示。モーダル上部に「🎯 あと少しで解除」（達成率上位3件）を追加。③初見向け UI 改善として、ホームの副次メニュー（テスト・模試・記録・語源・辞典・ご意見・設定）を「📚 ほかのメニュー」の折りたたみに移動し、ヘッダー「?」／設定／初回ガイドから開ける**使い方ガイド（`guide-modal`）**を追加。④範囲選択画面の先頭に「迷ったらそのままスタートでOK」の案内を追加。`APP_VER=leap-v38-achievements-guide` / `CACHE=leap-v60`。|
| 2026-11-27 | 📜 古文単語に例文・解説データを投入。Drive の「古文単語データ」9ファイルを `古文単語データ/` に追加し、`patches/build_kobun_details.js` で `kobun/kobun_details_data.js`（`KOBUN_WORD_DETAILS`、150語・例文354件）を生成。①辞典の詳細シートに古文情報（見出し漢字・活用/品詞・重要度）・コアイメージ・解説/入試/関連・例文（原文＋訳＋出典＋補足、`【…】` ハイライト、読み上げ）を表示。②古文の「📜 古語当て」を、実際の古典例文の空所補充クイズ「📝 例文」に置き換え（訳は出題時、原文の該当語と出典は解答後に表示。例文の無い語のみ語義→古語にフォールバック）。③古文の品詞をデータから付与し、4択のダミーを同品詞優先に。`APP_VER=leap-v37-kobun-examples` / `CACHE=leap-v59`。|
| 2026-11-27 | 📜 古文単語の学習ツールを拡充。①出題範囲に5章分の枠を作り、未収録の3〜5章（最重要敬語・入試重要語・入試攻略語）を「🔒 COMING SOON／今後追加予定」として表示（`KOBUN_PARTS` に `numStart`/`numEnd` 付きで5章定義、範囲は「単語番号」表記、章パネルに330語構想の注記）。②古文版の文脈テスト「📜 古語当て」を追加（`context` スタイルを古文では現代語訳→古語の4択として使用。出題文・マスクトの文言を古文向けに切替、ダミーは同じ意味を除外）。③辞典の古文向け表示を強化（一覧と詳細に読み・収録章・単語番号、詳細は古文情報カード＋「例文・出典は準備中」表示、例文・出典は今後追加予定）。`APP_VER=leap-v36-kobun-tools` / `CACHE=leap-v58`。|
| 2026-11-27 | 📱 スマホの最上部ヘッダーでコイン・実績・ダークモード切替が右にはみ出して見切れる問題を修正。ヘッダーを `flex-wrap` + 余白／ボタン内側のパディング縮小に変更し、狭い画面では称号チップ（`#header-title`）を `hidden sm:block` で省略。320〜390px で横スクロールなしに収まることを確認。`APP_VER=leap-v33-mobile-header` / `CACHE=leap-v54`。|
| 2026-11-27 | 📱 スマホ表示の不具合修正: 画面上部の「戻る」「中断」ボタンに `shrink-0 whitespace-nowrap` を付与し、「模試管理」リンクも折り返さないようにした。狭い画面でヘッダーの右側に押しつぶされて「戻る」が縦2文字（縦書き風）になる問題を解消。🛒 ショップの所持数バッジ（前称号／後称号／フレーム／アバター）を `renderShop()` の冒頭で全て更新するようにし、タブをタップするまで「1/◯◯」の古い分子が残る不具合を修正。あわせて HTML 初期値の分母を実際の点数（86／84／27／15）に修正。`APP_VER=leap-v32-mobile-shop-fix` / `CACHE=leap-v53`。|
| 2026-11-26 | 🏫 Phase 3（模試の振り返り）⑧: ホームに **次回模試バナー** を追加（`#home-mock-banner` / `mockRenderHomeBanner`）。開催中は「受験受付中・終了まで」、開催前は「次回の模試・開始まで」を表示し、タップで模試画面へ遷移する。候補は取得済みスケジュール→起動時の公開 RPC（`mockRefreshHomeBanner`）→リマインド設定の順で探し、60秒ごとに残り時間を更新する（練習模試は対象外）。`APP_VER=leap-v31-mock-home` / `CACHE=leap-v52`。|
| 2026-11-26 | 🎯 Phase 3（模試の振り返り）⑦: 志望校判定に **合格圏ギャップ** を追加。各志望校カードで tier 別の A 基準偏差値と現在の偏差値の差を「合格圏（A）まで あと偏差値 X」と表示する（`mockJudgeGap`、到達済みは「到達しています」）。`APP_VER=leap-v30-mock-gap` / `CACHE=leap-v51`。|
| 2026-11-26 | 📈 Phase 3（模試の振り返り）⑥: 模試の **成績履歴と推移** を追加。提出・端末保存のたびに `LEAP_MOCK_HISTORY_V1` へ `{ examId, title, subject, date, score, total, accuracy, deviation, elapsed_sec, is_late, offline }` を記録し（`mockRecordHistory`、同じ模試は最新1件・最大20件）、成績表に直近8件の正答率バー・自己ベスト・直近6件の一覧を表示する（`mockRenderHistoryCard`）。既存の成績表を開いたときは履歴が無ければ遡って記録する（`mockBackfillHistory`）。`APP_VER=leap-v29-mock-history` / `CACHE=leap-v50`。|
| 2026-11-26 | 🔁 Phase 3（模試の振り返り）⑤: 模試の **誤答復習を永続化**。再読み込み後やクラウドから復元した成績でも、保存済み `answers` から誤答単語を引き直して「🔥 間違いを復習」が動くようにした（`mockSavedMistakes` / `mockMistakePool`、結果カード画像の要復習一覧も同じ復元を使う）。あわせて「🧠 間違えた単語を苦手に登録」（`registerMockMistakesToWeak`）を追加し、模試の誤答を `weakWords` へ一括登録（`source="mock"`・翌日復習、既存はミス回数を加算）。`APP_VER=leap-v28-mock-review` / `CACHE=leap-v49`。|
| 2026-11-26 | 🏷 Phase 2（模試の振り返り）④: 苦手単語 `weakWords` に **`source` タグ**（`quiz` / `mock` / `exam` / `review` / `daily`）を追加。`registerWrongAnswer` が直近の誤答元を記録し、苦手単語データ帳に「クイズ」「模試」「到達度テスト」「苦手復習」「デイリー」のバッジを表示する（`weakSourceLabel`）。既存データは読み込み時に `quiz` で補完。クラウド同期のマージはミス回数が多い方の `source` を採用する。`APP_VER=leap-v27-weak-source` / `CACHE=leap-v48`。|
| 2026-11-26 | ⏱ Phase 2（模試の振り返り）③: 模試に **時間配分ログ** を追加。`renderQuestion` で問題表示時刻を `quizState.questionShownAt` に記録し、`handleAnswer` で解答までの秒数を `quizState.answerTimes[index]` に保存、提出時に `answers[i].sec` として送る（`mock_exam_results.answers` は jsonb のためスキーマ変更不要）。成績表に解答合計・1問平均・最速/最遅・序盤/中盤/終盤の正答率・時間がかかった問題 TOP3 を表示（`mockBuildTimeAnalysis` / `mockRenderTimeCard`）。`sec` を持たない旧記録ではカードを出さない。`APP_VER=leap-v26-mock-timing` / `CACHE=leap-v47`。|
| 2026-11-26 | ⏰ Phase 2（模試の振り返り）②: 模試の **リマインド** と **振り返りメモ** を追加。開催回ごとに「⏰ リマインド設定／解除」を切り替え（`toggleMockReminder`、`LEAP_MOCK_REMINDERS_V1`）、開始24時間前〜終了までの間は起動時に1日1回トーストで知らせる（`mockCheckReminders`／同日重複防止は `LEAP_MOCK_REMINDER_SEEN_V1`、終了1日後は自動削除）。成績表の下に500字までの振り返りメモ欄（`saveMockNote` / `deleteMockNote`、`LEAP_MOCK_NOTES_V1`、更新日時表示）を追加。`APP_VER=leap-v25-mock-reminder` / `CACHE=leap-v46`。|
| 2026-11-26 | 🔍 Phase 2（模試の振り返り）①: 模試の成績表に **弱点分析レポート** を追加。`mock_exam_results.answers`（`[{ id, correct }]`）を単語データへ引き直して Part（古文は章）別の正答率バー、最も弱い分野のコメント、間違えた単語の一覧（最大12件・語義つき）を表示する（`mockBuildWeaknessAnalysis` / `mockRenderWeaknessCard`）。全国集計・端末内採点のどちらでも動作。`APP_VER=leap-v24-mock-analysis` / `CACHE=leap-v45`。|
| 2026-11-26 | 🧩 Phase 1 完了（ファイル分割）: 実績（約 500 行）・単語辞典／単語詳細／参考資料（約 750 行）・ショップ（約 280 行）の 3 ブロックを `js/ui-stats-dict.js` へ無改変で分離し、`sw.js` の `ASSETS` に追加。`index.html` は 10,859 行（Phase 1 開始時）→ 4,664 行、JS は `js/` の 5 ファイル（`core.js` / `mock-exam.js` / `cloud-sync.js` / `quiz-engine.js` / `ui-stats-dict.js`）に分かれた。読み込み順のスモークテスト（Node + DOM スタブ）とトップレベル宣言の重複なしを機械チェック済み。`APP_VER=leap-v23-split-ui` / `CACHE=leap-v44`。|
| 2026-11-26 | 🧩 Phase 1 続き: `index.html` のインライン JS から出題エンジンのブロック（`// 範囲選択 ＆ 出題数` 〜 `startDailyChallenge` 末尾、2,423 行）を `js/quiz-engine.js` へ無改変で分離し、`sw.js` の `ASSETS` に追加。範囲・Part 選択、クイズ本体（`startQuizWithPool` / `renderQuestion` / `handleAnswer` / `finishQuiz`）、到達度テストとタイマー、忘却曲線・学習状況フィルター・品詞推定・例文データ・ダミー選択肢、デイリーチャレンジを含む。`index.html` は 8,614 → 6,190 行。`APP_VER=leap-v22-split-quiz` / `CACHE=leap-v43`。|
| 2026-11-26 | 🧩 Phase 1 続き: `index.html` のインライン JS から Supabase のブロック（`const SUPABASE_CONFIG` 〜 `initCloud`、1,232 行）を `js/cloud-sync.js` へ無改変で分離し、`sw.js` の `ASSETS` に追加。あわせて 2 か所に重複していた `escapeHtml` を `js/core.js` に集約（文字列は `js/core.js` の 1 定義のみ）。`index.html` は 9,707 → 8,614 行。トップレベル宣言の重複なしを機械チェック済み。`APP_VER=leap-v21-split-cloud` / `CACHE=leap-v42`。|
| 2026-11-26 | 🧩 Phase 1（保守性・診断）: `index.html` のインライン JS から全国一斉模試のブロック（旧 L4,348〜5,493、約 1,150 行）を `js/mock-exam.js` へ無改変で分離し、`sw.js` の `ASSETS` に追加。トップレベル宣言の重複なしを機械チェック済み。設定シートの「データ」欄に **進捗の JSON 書き出し／復元**（`exportUserDataJSON` / `importUserDataJSON`、`LEAP_` キーのみ・トークン除外・確認ダイアログ付き）と **🔧 詳細・診断情報**（`renderSystemDiagnostics`＝アプリ版 / localStorage 使用量 / クラウド状態 / 収録語数 / Part 別語数 / SW キャッシュ名）を追加。`APP_VER=leap-v20-split-mock` / `CACHE=leap-v41`。|
| 2026-11-26 | 🏫 全国一斉模試を**ログインなしで受験できる**ように変更。開催スケジュールは新規の公開 RPC `get_mock_exam_schedule()`（未ログイン可・`question_ids` は受験時間内のみ返す）で取得し、未適用ならログイン時のみ `mock_exams` を直接 SELECT するフォールバックを用意。未ログインでも志望校エントリー（端末下書き）・受験・採点・間違い復習ができ、結果は `LEAP_MOCK_LOCAL_RESULTS_V1` に保存して「端末内の採点結果」カード（得点・正答率・所要時間）を表示。ログイン後に「☁️ 全国集計に提出する」（`resubmitLocalMockResult`）から `mock_exam_results` へ提出できる。Supabase 未設定／通信不可／公開中の回がないときは、端末内の単語から作る「オフライン練習模試」（30問・20分・何度でも受験可）を一覧先頭に表示。共有リンク `?mock=` もログインを待たずに開く。新規 `supabase/migration_mock_public.sql`（`schema.sql` にも同 RPC を追記）。`APP_VER=leap-v19-mock-open` / `CACHE=leap-v40`。|
| 2026-11-24 | 🐞 管理ダッシュボードの「👤 管理者」タブが押せない不具合を修正。`sw.js` が `admin.html` だけを Network-Only にし、`js/admin.js` は Cache-First で配信していたため、新しい HTML（4タブ）と古い JS（3タブ分のリスナーしかない）が組み合わさり、追加したタブにクリックリスナーが無かった。`sw.js` の Network-First 対象に `js/admin.js` を追加し、`admin.html` の読み込みを `js/admin.js?v=leap-v18-admin-tab-fix` に変更。`APP_VER=leap-v18-admin-tab-fix` / `CACHE=leap-v39`。|
| 2026-11-24 | 👤 管理者権限の運用を UID ベースに変更し、LINE ログインユーザーにも付与できるようにした。新規 `supabase/admin_roles.sql`（`admin_list_members` / `admin_grant` / `admin_revoke` / `admin_claim_first`）と、`admin.html` の「👤 管理者」タブ（UID・メール・表示名で検索、付与・解除、UID コピー、UID 直接入力）を追加。`admin.html` は LINE ログインにも対応し、権限が無い場合もサインアウトせず「最初の管理者として登録」できるようにした。管理画面の認証保存キーを `leap-admin-auth-v1` に分離し、公開サイトと管理画面で別アカウントを同時にログイン可能にした。🎨 ホームを再構成（主導線を上部へ、学習ツールを2列・ツールを3列に集約、新規ユーザー向け3ステップの「はじめてガイド」と「10問でためす」）。お知らせに「模試」を含む場合の模試ページ直リンク、模試の共有リンク `?mock=<examId>` と共有ボタンを追加。ダークモードの半透明面・淡い枠線・濃色チップ文字のコントラストを補修。`APP_VER=leap-v17-admin-ui` / `CACHE=leap-v38`。|
| 2026-11-23 | 🐞 管理ダッシュボード（`admin.html`）の「📮 意見箱」タブが空になる不具合を修正。`js/admin.js` 側にだけ存在した描画先（`#panel-feedback` / `#fb-list` / `#fb-count` / `#fb-category` / `#fb-status` / `#fb-q` / `#fb-refresh`）の HTML が `admin.html` に無く、タブを切り替えても何も表示されなかった。他タブと同じカード構成で、種別・状態・キーワードの絞り込み、件数表示、更新ボタン、一覧カードを追加。`admin.html` は Service Worker の `ASSETS` 対象外なので `APP_VER` / `CACHE` は据え置き。 |
| 2026-11-23 | 🏫 全国一斉模試の志望校マスタを拡充し、選択 UI に絞り込みを追加。`mock_schools_data.js` に京都工芸繊維大学（工芸科学部5課程）をはじめ、京都教育・大阪教育・奈良教育・滋賀県立・兵庫県立・神戸市外国語・千葉・横浜国立・金沢・熊本・大阪工業・関西医科・大阪医科薬科・武庫川女子・神戸学院・立命館アジア太平洋・芝浦工業の大学×文理グループと学部を追加。エントリー画面に大学名/学部名の検索、カテゴリ・難易度（tier）の絞り込み、該当件数表示、条件クリアを追加（`mockSchoolFilter` / `renderMockSchoolSelectors`）。成績表の全大学×文理群の目安一覧はカテゴリ見出し付きに変更。`APP_VER=leap-v16-mock-schools` / `CACHE=leap-v37`。 |
| 2026-11-23 | お知らせ投稿時の `null value in column "publish_start" violates not-null constraint` エラーを修正。旧サービスと共用している `announcements` テーブルの旧列（`publish_start`, `publish_end`, `content`）に対応した互換ペイロードと自動フォールバックを `js/admin.js` に実装。`supabase/schema.sql` および `supabase/migration_community.sql` に旧テーブル存在時の NOT NULL 制約緩和 DDL を追加。`APP_VER=leap-v15-announcement-fix` / `CACHE=leap-v36`。 |
| 2026-11-23 | 🏫 LEAP 管理ダッシュボード（`admin.html`）に「模試管理」タブを追加。新規模試の作成（タイトル・科目・出題範囲プリセット・単語自動抽出・開催期間・制限時間設定）、模試一覧、過去の模試結果集約（エントリー数・受験者数・平均点/正答率・最高点/最低点・平均所要時間）、受験者一覧テーブル（得点・正答率・所要時間・提出日時・遅延判定）の閲覧・編集・削除を実装。`supabase/schema.sql` および `supabase/migration_community.sql` に管理者の `mock_exams` (ALL)、`mock_exam_results` (SELECT)、`mock_exam_entries` (SELECT) RLS ポリシーを追加。公開側（`screen-mock-exam` および設定シート）に管理ダッシュボードへの導線を追加。`APP_VER=leap-v14-mock-dashboard` / `CACHE=leap-v35`。 |
| 2026-11-23 | 旧サービスと共用している `announcements` テーブルの混在対策。旧サービスは `content` 列を使い `body` が空のため、公開側（`loadCommunityAnnouncements`）と管理画面（`loadAnnouncements`）の取得を `body is not null` で絞り込み、旧サービスのお知らせが LEAP に表示されないようにした。`APP_VER=leap-v13-community` / `CACHE=leap-v34`。 |
| 2026-11-23 | 📮 意見箱・📢 お知らせ・管理ダッシュボード（Phase 1）を追加。ホームに公開期間内のお知らせ（最大2件・NEW バッジ・一覧モーダル）と意見箱（種別／本文2,000字／★1〜5／連絡先／自動添付、匿名可、下書き保存、未設定時は文面コピー）を実装。新規 `admin.html` ＋ `js/admin.js`（Supabase Auth ＋ `admin_users` 許可リスト、お知らせ CRUD、意見の状態・管理メモ、noindex・SW 対象外）。新規 `supabase_config.js` に設定を集約（`index.html` と `admin.html` で共有）。`supabase/schema.sql` に `admin_users` / `announcements` / `feedback`（RLS）と `is_admin()`、匿名投稿用 RPC `submit_feedback()`（本文長・種別・評価の検証、ハニーポット、5件/時・10件/時のレート制限）を追加。模試の成績表に感想導線を追加。`APP_VER=leap-v12-community` / `CACHE=leap-v33`。既存プロジェクト向けに Phase 1 追加分だけの `supabase/migration_community.sql` を分離（全体再適用によるデッドロック回避）。同SQLは古い定義の `announcements` / `feedback` が残っていても不足列を `add column if not exists` で補修してから索引を作る。 |
| 2026-11-23 | 🏫 全国一斉模試（全国模試モード）を追加: `screen-mock-exam`（開催スケジュール／開始前カウントダウン／第1〜第5志望のエントリー／制限時間つき受験／成績表）。新規 `mock_schools_data.js`（大学×文理の `MOCK_UNIV_GROUPS` と学部 `MOCK_FACULTIES`、関西＋有名国公立＋早慶MARCH）。`supabase/schema.sql` に `mock_exams` / `mock_exam_entries` / `mock_exam_results`（RLS・unique 制約）と集計 RPC `get_mock_exam_report` を追加。少人数向けにトリム平均・理論平均（`expected_rates`）・SD クリップを組み合わせたハイブリッド偏差値、N<5 の暫定表示、同tier／同category へのフォールバック付き志望校判定を実装。クイズ基盤は `exam` モードを開催回の `duration_sec` に対応させ、終了時刻超過は `is_late`。`APP_VER=leap-v11-mock-exam` / `CACHE=leap-v32`。 |
| 2026-11-23 | 到達度テストの結果を画像・共有・挑戦状に反映（共有カードは `EXAM RESULT`／判定表示、共有URLに `ex`/`ep`、フレンド共有に `exam: {grade, partId}`、受信側は同じ範囲の到達度テストに挑戦）。📊 学習記録画面（`screen-stats`）を追加: 直近12週の日別ヒートマップ（`userData.dailyLog`）、連続学習・累計解答・マスター/苦手語数、Part別マスター率。🔤 スペル入力モード（`LEAP_QUIZ_STYLE_V1=spelling`）を追加し、採点は `handleAnswer` に委譲。`APP_VER=leap-v10-stats-spell` / `CACHE=leap-v31`。 |
| 2026-11-23 | 🎓 到達度テストを追加: `screen-exam`（範囲＝全範囲またはPart単体、50問・25分・S〜D判定、最高判定と直近5件の履歴表示）。クイズ基盤にゲームモード `exam` を追加し、25分の全体カウントダウン・専用結果バナー（判定・範囲・前回比）・`userData.examHistory`（最大20件、クラウド統合対応）を実装。`APP_VER=leap-v9-exam` / `CACHE=leap-v30`。 |
| 2026-11-23 | 出題スタイルに「🎧 リスニング4択」を追加（`LEAP_QUIZ_STYLE_V1` = `listening`）。見出し語を隠して音声だけで出題し、解答後に単語・IPAを開示。音声は読み上げ設定に関係なく出題時に再生し、🔊で再再生できる。古文ゾーンでは通常4択に固定。`APP_VER=leap-v8-listening` / `CACHE=leap-v29`。 |
| 2026-11-22 | 結果カードのスクショを刷新: 画面外の専用カード `#result-share-card`（常時ダーク・440px）を新設し、文字の重なりを解消（正答率ヒーロー、正解数/正答率/最大コンボ、コイン/連続学習、要復習リスト最大6件、範囲・日付）。結果画面の間違い一覧も折り返し対応。例文・文脈テストでも学習状況を共通記録し、出題設定の学習状況チップに該当語数と例文モードの絞り込み結果を表示。クイズの「タップして次へ」を解答直後に即表示（誤タップガードを 350ms → 120ms）。ファイル分割 Stage 2 として `js/core.js`（称号・アイテム・ゾーン・画面遷移・確認ダイアログ）を分離。`APP_VER=leap-v7-split2` / `CACHE=leap-v28`（`assets/css/app.css` と `js/core.js` を ASSETS に追加）。 |
| 2026-11-22 | `index.html` のインライン CSS（旧 L59–296・236 行）を `assets/css/app.css` へ分離（ファイル分割 第 1 段階）。CSS の内容は元と同一。`sw.js` の `ASSETS` に追加し `CACHE=leap-v27`、`APP_VER=leap-v6-split1` へ更新。§0・§2・§13 を追随。Stage 2 以降の分割手順と確認項目を `docs/ファイル分割計画.md` に文書化。 |
| 2026-11-21 | ホーム画面の副次的ボタンを「⚙️ 設定・その他」シートに集約（実績・ショップ・アカウント／同期・自分の詳細・音声ON/OFF・追加JSON読込）。音声トグル時にラベルを即時更新。 |
| 2026-11-21 | iPadOS で読み上げが無音になる問題を調査・修正: ユーザー操作内での `speak()` 同期実行、空文字発話によるアンロックの再試行（`pointerdown`/`touchstart`/`touchend`/`click`/`keydown`）、アンロック発話のキャンセル回避、`voice` 未設定時のフォールバックを追加。iPad のソフトミュート／iOS 26 の既知不具合も SERVICE.md に明記。 |
| 2026-11-21 | 結果共有をサービス内で完結するように変更（フレンド選択シート→「📥 共有」タブ・未読バッジ・同じ範囲で挑戦、`userData.sharedResults` を使用し DB 変更なし）。「📊 自分の詳細」でフレンド詳細と同じ画面を自分でも確認可能に。`APP_VER=leap-v5-cloud5` / `CACHE=leap-v26`。 |
| 2026-11-21 | 音声読み上げの修正: 初回タップでの音声アンロック、声の読み込み待ち・Safari の `cancel()` 直後対策・一時エラー再試行を追加し、🔊 ボタンは設定 OFF でも再生するようにした。結果画面に「フレンドに共有」を追加（OS 共有シート＋ログイン中はクラウド即同期、非対応端末はコピー）。`APP_VER=leap-v5-cloud4` / `CACHE=leap-v25`。 |
| 2026-11-21 | クラウド同期の不具合修正: 同期済み判定を文字列比較から時刻比較（`sameCloudInstant`、2秒許容）に変更し、再読込ごとに競合ダイアログが出る問題を解消。プロフィール保存を upsert 化、初期化失敗時に再試行可能に、OAuth リダイレクト後も招待コードを復元。`APP_VER=leap-v5-cloud3` / `CACHE=leap-v24`。 |
| 2026-11-21 | LINE ログインを追加（Supabase の Custom OAuth Provider `custom:line`）。ログインボタンをプロバイダ別スタイルに対応させ、OAuth 失敗時のエラー表示を追加。`docs/SUPABASE_SETUP.md` に Google / LINE / RLS / トラブルシューティングを含む詳細手順を新規作成。`APP_VER=leap-v4-cloud2` / `CACHE=leap-v22`。 |
| 2026-11-21 | Supabase（Auth / Postgres / RLS）を任意バックエンドとして導入。Google ログイン、localStorage 併用のクラウド同期（初回競合の3択解決・統合マージ・自動同期）、相互フレンド（フレンドコード・申請/承認・詳細ステータス・公開範囲設定）を追加。`supabase/schema.sql` 追加、`screen-social` とフレンド詳細シート追加、SW は Supabase を Network-Only に。`APP_VER=leap-v4-cloud1` / `CACHE=leap-v21`。 |
| 2026-11-21 | `SERVICE.md`（このファイル）を新規作成。サービス全体の仕様・データ・保存形式・運用手順を文書化。`AGENTS.md` に更新ルールを追加。 |
| 2026-11-21 | LEAP 単語詳細を 1579〜2300 に追加（Part 5 を開放、例文は 1579〜2000）。 |
| 2026-11-20 | 古文辞典で単語番号検索・ID 範囲フィルタに対応。 |
| 2026-11-18 | 自動次送りの誤爆修正（イベント伝播停止＋クールダウン）。クイズ復習フロー・ショップタブ・接辞問題 UI を改善。 |
| 2026-11-17 | ホームからレベル別リーダーの入口を非表示化。接辞データ追加。 |
| 2026-11-15 | ハイスコア表示を進捗統計に置換し報酬を拡張。忘却曲線復習を通常4択に固定。通常/例文モードの解答フィードバックを統一。 |
| 2026-11-14 | 例文の和訳ハイライトを全 807 語で調整。703〜807 の詳細追加、Part 5 をクイズ化。例文音声・和訳ハイライト位置修正。単語詳細・辞典ページ・例文クイズ追加。 |
| 2026-11-13 | 辞典フィルタを sticky＋折りたたみに。例文モード中のカスタム範囲をロック。例文穴埋めモード・賢いダミー選択肢・時間制限モード追加。 |
| 2026-11-12 | Part 4（1401〜2000）投入。`alert` をサイト内ダイアログへ移行。ショップ購入・クイズ中断の確認ダイアログ。ブラウザ戻るで画面遷移。 |
| 2026-11-11 | Part 3 投入。古文 2 章追加、ゾーン別の読み上げ・辞典 Part・苦手リスト。複数選択フィルタ・ゾーン対応リンク・実績追加。古文ゾーン実装。古文 5 章構成の文書化、古文データ枠の足場作成。PWA インストールバナー。学習状況フィルタ。ダークモードのコントラスト改善。 |
| 2026-11-09 | `wordStats` 記録・忘却曲線復習・ショップ価格ソート・共有ボタン修正・Part 完了率 UI。 |
| 2026-11-08 | Service Worker を Network-First 化し自動キャッシュ破棄を追加。ホームに実績ボタン（39 実績）。実績を 39 種に拡張しカテゴリタブ追加。 |
| 2026-11-07 | 初版（4択クイズ・コイン・称号・ショップ・共有など） |
