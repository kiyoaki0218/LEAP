# Web Push セットアップ（アプリを閉じていても届く通知）

**セットアップはほぼ完了しています。あなたがやることは 3 つだけです。**

## 先に: VAPID 鍵とは

「通知を送るサーバー」と「通知を受け取るブラウザ」をつなぐ合鍵です。1 組（2 つ）で使います。

| 名前 | どこに置く | 見せてよいか |
|---|---|---|
| 公開鍵 (public key) | アプリの `supabase_config.js` と Vercel の `VAPID_PUBLIC_KEY` | 見せてよい |
| 秘密鍵 (private key) | Vercel の `VAPID_PRIVATE_KEY` だけ | 絶対に見せない |

ブラウザは公開鍵で「このサイトからの通知だけ受け取る」と登録します。サーバーは秘密鍵で
「本物です」と署名して送ります。**2 つは必ず同じ組**にしてください。
鍵を作り直すと、いまの登録はすべて無効になります（各自が通知を ON し直す）。

## もう終わっていること（こちらで実施済み）

- Supabase に表 `leap_push_subscriptions` を作成済み。
- VAPID 鍵を 1 組作り、LEAP の Vercel 環境変数に入れた
  （`VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT`）。
- 公開鍵を `supabase_config.js` に書いた。
- 送信関数 `api/push/send.js` と `vercel.json`、`SUPABASE_SERVICE_ROLE_KEY`、`CRON_SECRET` を入れた。
- Vercel の cron は使いません（Hobby プランは 1 日 1 回まで）。cron-job.org で 1 分ごとに呼びます。

## あなたがやること

### 1. デプロイする

`LEAP` フォルダを GitHub に push します。Vercel が自動でデプロイします。
（環境変数はデプロイ後に有効になります。関数を作った後の最初のデプロイが必要です。）

確認: ブラウザで `https://leap-jade-five.vercel.app/api/push/send` を開きます。

- `{"error":"unauthorized"}` → 関数は動いています（OK）。
- `404 NOT_FOUND` → まだデプロイされていません。

### 2. cron-job.org で 1 分ごとに呼ぶ

| 項目 | 値 |
|---|---|
| URL | `https://leap-jade-five.vercel.app/api/push/send` |
| 実行間隔 | Every 1 minute |
| リクエスト方法 | GET |
| Advanced → Headers | `Authorization` に `Bearer <CRON_SECRET の値>`（Bearer の後ろは半角スペース 1 つ） |

`CRON_SECRET` の値は Vercel の **Settings → Environment Variables → CRON_SECRET** で
「Edit」を押すと入れ直せます（今の値は画面に出ません）。

**cron-job.org の TEST RUN で応答本文を見て切り分けます。**

| 応答 | 意味 | 対処 |
|---|---|---|
| `{"checked":..,"sent":..}` | 成功 | なし |
| `{"error":"unauthorized"}` | ヘッダーの値が `CRON_SECRET` と違う | ヘッダーを直す |
| 長い英文 `Unauthorized: the endpoint requires authentication...` | Vercel の Deployment Protection | 本番ドメインを使う／保護を外す |
| `{"error":"vapid not configured"}` | 環境変数が未反映 | 再デプロイ |

### 3. アプリで通知を ON にする

設定 → 🔔 学習リマインダー通知 →「通知を許可する」→ リマインダーを ON → 時刻を設定。
「✓ アプリを閉じていても届く通知が有効です。」と出れば登録できています。
「📢 テスト通知を送信」で、サーバー経由のテストも同時に走ります。
「⚠ サーバーへの通知登録に失敗しました」と出たときは、通信環境を確認して通知を OFF → ON にし直してください（購読は INSERT、既存は PATCH で保存します）。

## 動かないとき

1. Vercel → **Logs** → `/api/push/send` を見る。
   `sent` が 1 なら送信済み。`errors[].statusCode` が `401`/`403` なら鍵の不一致。
2. Supabase の `leap_push_subscriptions` に自分の行があり、`enabled = true` か。
3. 端末の OS の通知設定で、ブラウザ（または PWA）の通知が許可されているか。
4. iPhone / iPad は、Safari の「ホーム画面に追加」から開いた PWA だけが Web Push を受け取れます（iOS 16.4 以降）。

## 仕組みと決まり

```
ブラウザ（公開鍵で購読を登録）
   │ anon キーで insert / update
   ▼
Supabase: leap_push_subscriptions
   ▲
   │ service_role キーで読む・last_sent_on を更新
cron-job.org（1分ごと）→ /api/push/send → web-push → 端末
```

- 通知時刻は端末のタイムゾーンで判定します。設定時刻から 10 分間は猶予があります。
- 同じ日は同じ端末に 1 回だけ送ります（`last_sent_on`）。
- 404 / 410 を返した購読は自動で `enabled = false` になります。
- 未ログインでも購読できます（`user_id` は空）。
