-- LEAP: Web Push 購読（アプリを閉じていても届く学習リマインダー）
-- 送信はサーバー（api/push/send.js）が service_role で行う。
-- ブラウザは anon キーで自分の購読だけを登録・更新・削除する。

create table if not exists public.leap_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  reminder_time text not null default '20:00',
  timezone text not null default 'Asia/Tokyo',
  enabled boolean not null default true,
  last_sent_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists leap_push_subscriptions_enabled_idx
  on public.leap_push_subscriptions (enabled);

create index if not exists leap_push_subscriptions_user_idx
  on public.leap_push_subscriptions (user_id);

alter table public.leap_push_subscriptions enable row level security;

-- 端末（未ログインを含む）が自分の購読を登録・更新・解除できる。
-- endpoint は推測できない長い文字列のため、他人の行を狙って書き換えることは事実上できない。
-- 注意: SELECT ポリシーは意図的に作らない。そのため on_conflict の upsert は RLS エラー（42501）になる。
-- クライアントは「通常の INSERT → 既存（409）なら endpoint 指定の PATCH」で保存する。
drop policy if exists "leap_push_insert_any" on public.leap_push_subscriptions;
create policy "leap_push_insert_any"
  on public.leap_push_subscriptions for insert
  to anon, authenticated
  with check (true);

drop policy if exists "leap_push_update_any" on public.leap_push_subscriptions;
create policy "leap_push_update_any"
  on public.leap_push_subscriptions for update
  to anon, authenticated
  using (true)
  with check (true);

drop policy if exists "leap_push_delete_any" on public.leap_push_subscriptions;
create policy "leap_push_delete_any"
  on public.leap_push_subscriptions for delete
  to anon, authenticated
  using (true);

grant select, insert, update, delete on public.leap_push_subscriptions to anon, authenticated;

-- service_role は RLS をバイパスするため、cron からの一括送信が可能。
