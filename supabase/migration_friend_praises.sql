-- ============================================================
-- LEAP: 月間MVPの称賛（friend_praises）追加分のみの移行SQL
-- ------------------------------------------------------------
-- 既存プロジェクト向け。schema.sql 全体を再実行せず、これだけを
-- Supabase SQL Editor で実行する。何度実行しても安全。
--
-- 実行前にアプリのタブを閉じ、書き込みが止まっている状態で行う。
-- 未実行でもアプリは動く（称賛ボタンが出ないだけで、ランキングと
-- 月間MVPの表示は user_progress から計算される）。
-- ============================================================

-- ------------------------------------------------------------
-- 1. 称賛（1人が同じ相手へ同じ月に1回だけ）
-- ------------------------------------------------------------
create table if not exists public.friend_praises (
  id uuid primary key default gen_random_uuid(),
  from_id uuid not null references public.profiles (id) on delete cascade,
  to_id uuid not null references public.profiles (id) on delete cascade,
  month text not null check (month ~ '^[0-9]{4}-[0-9]{2}$'),
  created_at timestamptz not null default now(),
  constraint friend_praises_no_self check (from_id <> to_id),
  constraint friend_praises_unique unique (from_id, to_id, month)
);

create index if not exists friend_praises_to_idx
  on public.friend_praises (to_id, month);

alter table public.friend_praises enable row level security;

grant select, insert on public.friend_praises to authenticated;
-- 送った称賛の取り消し・改ざんはさせない（必要になったら専用RPCを追加する）
revoke update, delete on public.friend_praises from authenticated;
revoke all on public.friend_praises from anon;

-- 閲覧: 自分が送った称賛と、自分宛の称賛だけ
drop policy if exists friend_praises_select_party on public.friend_praises;
create policy friend_praises_select_party
  on public.friend_praises for select
  to authenticated
  using (from_id = auth.uid() or to_id = auth.uid());

-- 送信: 本人が、承認済みフレンドに対してだけ
drop policy if exists friend_praises_insert_self on public.friend_praises;
create policy friend_praises_insert_self
  on public.friend_praises for insert
  to authenticated
  with check (
    from_id = auth.uid()
    and exists (
      select 1
      from public.friendships f
      where f.status = 'accepted'
        and (
          (f.requester_id = auth.uid() and f.addressee_id = friend_praises.to_id)
          or (f.addressee_id = auth.uid() and f.requester_id = friend_praises.to_id)
        )
    )
  );

comment on table public.friend_praises is '月間MVPの称賛（送信者・宛先・月で一意）';
