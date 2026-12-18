-- ============================================================
-- 非同期1対1対戦（B1） friend_battles
-- Supabase SQL Editor に貼り付けて実行する（何度実行しても安全）
-- 2026-12-18 追加:
--   ・クライアントからの直接 UPDATE は禁止
--   ・挑戦・結果送信・承諾・断りは security definer 関数で行う
--   ・結果は自分の1回分だけ記録でき、両者の結果がそろったら勝利判定する
-- ============================================================
create table if not exists public.friend_battles (
  id uuid primary key default gen_random_uuid(),
  challenger_id uuid not null references public.profiles(id) on delete cascade,
  opponent_id uuid not null references public.profiles(id) on delete cascade,
  subject text not null default 'leap' check (subject in ('leap','kobun')),
  range_label text,
  question_ids int[] not null,
  status text not null default 'pending'
    check (status in ('pending','accepted','completed','expired','declined')),
  challenger_score int,
  challenger_elapsed int,
  challenger_at timestamptz,
  opponent_score int,
  opponent_elapsed int,
  opponent_at timestamptz,
  winner_id uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days')
);

-- 既存テーブル向け: 対戦報酬の受取済みフラグ（挑戦者・相手で別々に1回だけ）
alter table public.friend_battles add column if not exists rewarded_challenger boolean not null default false;
alter table public.friend_battles add column if not exists rewarded_opponent boolean not null default false;

create index if not exists friend_battles_challenger_idx on public.friend_battles (challenger_id);
create index if not exists friend_battles_opponent_idx on public.friend_battles (opponent_id);

alter table public.friend_battles enable row level security;

drop policy if exists "friend_battles_select_participants" on public.friend_battles;
create policy "friend_battles_select_participants" on public.friend_battles
  for select using (auth.uid() = challenger_id or auth.uid() = opponent_id);

-- INSERT: 挑戦者本人のみ。初期状態・結果未入力・10問セット・相手が自分以外であること
drop policy if exists "friend_battles_insert_challenger" on public.friend_battles;
create policy "friend_battles_insert_challenger" on public.friend_battles
  for insert with check (
    auth.uid() = challenger_id
    and challenger_id <> opponent_id
    and status = 'pending'
    and challenger_score is null
    and challenger_elapsed is null
    and opponent_score is null
    and opponent_elapsed is null
    and winner_id is null
    and array_length(question_ids, 1) >= 1
    and array_length(question_ids, 1) <= 1000
  );

-- UPDATE ポリシーは作らない（以前の版で作ったものも削除）。
drop policy if exists "friend_battles_update_participants" on public.friend_battles;

-- 対戦の承諾（相手が「挑戦する」を押したとき）
create or replace function public.accept_friend_battle(p_battle_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  b public.friend_battles%rowtype;
  uid uuid := auth.uid();
begin
  if uid is null then return null; end if;
  select * into b from public.friend_battles where id = p_battle_id for update;
  if not found then return null; end if;
  if uid <> b.challenger_id and uid <> b.opponent_id then return null; end if;
  if b.status = 'pending' and uid = b.opponent_id then
    if b.expires_at is not null and b.expires_at <= now() then
      update public.friend_battles set status = 'expired' where id = b.id returning * into b;
    else
      update public.friend_battles set status = 'accepted' where id = b.id returning * into b;
    end if;
  end if;
  return to_jsonb(b);
end;
$$;

-- 対戦を断る（相手のみ・まだ自分の結果を出していない pending のとき）
create or replace function public.decline_friend_battle(p_battle_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  b public.friend_battles%rowtype;
  uid uuid := auth.uid();
begin
  if uid is null then return null; end if;
  select * into b from public.friend_battles where id = p_battle_id for update;
  if not found then return null; end if;
  if uid <> b.opponent_id then return null; end if;
  if b.status <> 'pending' or b.opponent_score is not null then return to_jsonb(b); end if;
  update public.friend_battles set status = 'declined' where id = b.id returning * into b;
  return to_jsonb(b);
end;
$$;

-- 自分の結果を1回だけ記録する。両者の結果がそろったら勝敗（正解数→同点は時間）を確定する
create or replace function public.submit_friend_battle_result(p_battle_id uuid, p_score int, p_elapsed int)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  b public.friend_battles%rowtype;
  uid uuid := auth.uid();
  v_score int;
  v_elapsed int;
  v_winner uuid := null;
begin
  if uid is null then return null; end if;
  select * into b from public.friend_battles where id = p_battle_id for update;
  if not found then return null; end if;
  if uid <> b.challenger_id and uid <> b.opponent_id then return null; end if;
  if b.status in ('completed','declined','expired') then return to_jsonb(b); end if;
  if b.expires_at is not null and b.expires_at <= now() then
    update public.friend_battles set status = 'expired' where id = b.id returning * into b;
    return to_jsonb(b);
  end if;

  v_score := greatest(0, least(coalesce(p_score, 0), 1000));
  v_elapsed := greatest(0, least(coalesce(p_elapsed, 0), 7200));

  if uid = b.challenger_id then
    if b.challenger_score is not null then return to_jsonb(b); end if;
    update public.friend_battles
      set challenger_score = v_score,
          challenger_elapsed = v_elapsed,
          challenger_at = now(),
          status = case when status = 'pending' then 'accepted' else status end
      where id = b.id returning * into b;
  else
    if b.opponent_score is not null then return to_jsonb(b); end if;
    update public.friend_battles
      set opponent_score = v_score,
          opponent_elapsed = v_elapsed,
          opponent_at = now(),
          status = 'accepted'
      where id = b.id returning * into b;
  end if;

  if b.challenger_score is not null and b.opponent_score is not null then
    if b.challenger_score > b.opponent_score
      or (b.challenger_score = b.opponent_score and coalesce(b.challenger_elapsed, 0) < coalesce(b.opponent_elapsed, 0)) then
      v_winner := b.challenger_id;
    elsif b.opponent_score > b.challenger_score
      or (b.opponent_score = b.challenger_score and coalesce(b.opponent_elapsed, 0) < coalesce(b.challenger_elapsed, 0)) then
      v_winner := b.opponent_id;
    else
      v_winner := null;
    end if;
    update public.friend_battles
      set status = 'completed', winner_id = v_winner
      where id = b.id returning * into b;
  end if;
  return to_jsonb(b);
end;
$$;

-- 対戦報酬の受け取り（勝敗確定後に1人1回だけ）。
-- 勝利: 100 Coin + 50 EXP / 引き分け: 50 Coin + 25 EXP / 敗北: 0。
-- status が completed で両者のスコアがそろっていなければ false。行ロックで同時受取も防ぐ。
create or replace function public.claim_friend_battle_reward(p_battle_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  b public.friend_battles%rowtype;
  uid uuid := auth.uid();
  v_coins int := 0;
  v_exp int := 0;
begin
  if uid is null then
    return jsonb_build_object('claimed', false, 'coins', 0, 'exp', 0);
  end if;
  select * into b from public.friend_battles where id = p_battle_id for update;
  if not found then
    return jsonb_build_object('claimed', false, 'coins', 0, 'exp', 0);
  end if;
  if uid <> b.challenger_id and uid <> b.opponent_id then
    return jsonb_build_object('claimed', false, 'coins', 0, 'exp', 0);
  end if;
  if b.status <> 'completed' or b.challenger_score is null or b.opponent_score is null then
    return jsonb_build_object('claimed', false, 'coins', 0, 'exp', 0);
  end if;

  if b.winner_id is null then
    v_coins := 50;
    v_exp := 25;
  elsif b.winner_id = uid then
    v_coins := 100;
    v_exp := 50;
  else
    return jsonb_build_object('claimed', false, 'coins', 0, 'exp', 0);
  end if;

  if uid = b.challenger_id then
    if b.rewarded_challenger then
      return jsonb_build_object('claimed', false, 'coins', 0, 'exp', 0);
    end if;
    update public.friend_battles set rewarded_challenger = true where id = b.id;
  else
    if b.rewarded_opponent then
      return jsonb_build_object('claimed', false, 'coins', 0, 'exp', 0);
    end if;
    update public.friend_battles set rewarded_opponent = true where id = b.id;
  end if;
  return jsonb_build_object('claimed', true, 'coins', v_coins, 'exp', v_exp);
end;
$$;

revoke all on function public.accept_friend_battle(uuid) from public;
revoke all on function public.decline_friend_battle(uuid) from public;
revoke all on function public.submit_friend_battle_result(uuid, int, int) from public;
revoke all on function public.claim_friend_battle_reward(uuid) from public;
grant execute on function public.accept_friend_battle(uuid) to authenticated;
grant execute on function public.decline_friend_battle(uuid) to authenticated;
grant execute on function public.submit_friend_battle_result(uuid, int, int) to authenticated;
grant execute on function public.claim_friend_battle_reward(uuid) to authenticated;
