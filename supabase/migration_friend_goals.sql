-- ============================================================
-- 共同目標（S3: 相互目標・共同クエスト） friend_goals
-- Supabase SQL Editor に貼り付けて実行する（何度実行しても安全）
-- 2026-12-18 更新: 達成コインの二重付与を防ぐため、
--   ・クライアントからの直接 UPDATE を禁止（RLS に UPDATE ポリシーを作らない）
--   ・進捗加算と達成判定は advance_friend_goal() だけで行う
--   ・コイン付与は claim_friend_goal_reward() が1人1回だけ許可する
-- ============================================================
create table if not exists public.friend_goals (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.profiles(id) on delete cascade,
  partner_id uuid not null references public.profiles(id) on delete cascade,
  target_type text not null check (target_type in ('questions','correct','streak')),
  target_value int not null check (target_value > 0),
  progress_creator int not null default 0,
  progress_partner int not null default 0,
  status text not null default 'active'
    check (status in ('active','completed','expired','cancelled')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days')
);

-- 既存テーブル向け: 達成報酬の付与済みフラグ（作成者・相手で別々に1回だけ）
alter table public.friend_goals add column if not exists rewarded_creator boolean not null default false;
alter table public.friend_goals add column if not exists rewarded_partner boolean not null default false;

create index if not exists friend_goals_creator_idx on public.friend_goals (creator_id);
create index if not exists friend_goals_partner_idx on public.friend_goals (partner_id);

alter table public.friend_goals enable row level security;

-- SELECT: 当事者（作成者・相手）のみ
drop policy if exists "friend_goals_select_participants" on public.friend_goals;
create policy "friend_goals_select_participants" on public.friend_goals
  for select using (auth.uid() = creator_id or auth.uid() = partner_id);

-- INSERT: 作成者本人のみ。初期進捗0・active 以外は作れない
drop policy if exists "friend_goals_insert_creator" on public.friend_goals;
create policy "friend_goals_insert_creator" on public.friend_goals
  for insert with check (
    auth.uid() = creator_id
    and progress_creator = 0
    and progress_partner = 0
    and status = 'active'
    and rewarded_creator = false
    and rewarded_partner = false
  );

-- UPDATE ポリシーは作らない（以前の版で作ったものも削除）。
-- 進捗・状態は下の security definer 関数だけが変更できる。
drop policy if exists "friend_goals_update_participants" on public.friend_goals;

-- 進捗を自分の列に加算し、実データの合計が目標に届いたときだけ completed にする
create or replace function public.advance_friend_goal(p_goal_id uuid, p_amount int)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  g public.friend_goals%rowtype;
  uid uuid := auth.uid();
  v_amount int;
  v_total int;
  v_new int;
begin
  if uid is null then
    return null;
  end if;
  select * into g from public.friend_goals where id = p_goal_id for update;
  if not found then
    return null;
  end if;
  if uid <> g.creator_id and uid <> g.partner_id then
    return null;
  end if;
  if g.status <> 'active' then
    return to_jsonb(g);
  end if;
  if g.expires_at is not null and g.expires_at <= now() then
    update public.friend_goals set status = 'expired' where id = g.id returning * into g;
    return to_jsonb(g);
  end if;
  v_amount := greatest(0, least(coalesce(p_amount, 0), 100));
  if v_amount = 0 then
    return to_jsonb(g);
  end if;

  if g.target_type = 'streak' then
    if uid = g.creator_id then
      v_new := greatest(g.progress_creator, least(v_amount, g.target_value));
      update public.friend_goals set progress_creator = v_new where id = g.id returning * into g;
    else
      v_new := greatest(g.progress_partner, least(v_amount, g.target_value));
      update public.friend_goals set progress_partner = v_new where id = g.id returning * into g;
    end if;
  else
    if uid = g.creator_id then
      v_new := least(g.progress_creator + v_amount, g.target_value);
      update public.friend_goals set progress_creator = v_new where id = g.id returning * into g;
    else
      v_new := least(g.progress_partner + v_amount, g.target_value);
      update public.friend_goals set progress_partner = v_new where id = g.id returning * into g;
    end if;
  end if;

  if g.target_type = 'streak' then
    v_total := greatest(g.progress_creator, g.progress_partner);
  else
    v_total := g.progress_creator + g.progress_partner;
  end if;
  if v_total >= g.target_value and g.status = 'active' then
    update public.friend_goals set status = 'completed' where id = g.id returning * into g;
  end if;
  return to_jsonb(g);
end;
$$;

-- 達成コインの受け取り。実データの進捗が目標に届いているときだけ、
-- 本人（作成者 or 相手）に1回だけ true を返す。同時アクセスは行ロックで直列化する。
create or replace function public.claim_friend_goal_reward(p_goal_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  g public.friend_goals%rowtype;
  uid uuid := auth.uid();
  v_total int;
begin
  if uid is null then
    return false;
  end if;
  select * into g from public.friend_goals where id = p_goal_id for update;
  if not found then
    return false;
  end if;
  if uid <> g.creator_id and uid <> g.partner_id then
    return false;
  end if;
  if g.status = 'cancelled' or g.status = 'expired' then
    return false;
  end if;
  -- status が completed でも、実データの進捗が目標未満なら付与しない（偽装対策）
  if g.target_type = 'streak' then
    v_total := greatest(g.progress_creator, g.progress_partner);
  else
    v_total := g.progress_creator + g.progress_partner;
  end if;
  if v_total < g.target_value then
    return false;
  end if;

  if uid = g.creator_id then
    if g.rewarded_creator then
      return false;
    end if;
    update public.friend_goals
      set rewarded_creator = true, status = 'completed'
      where id = g.id;
    return true;
  else
    if g.rewarded_partner then
      return false;
    end if;
    update public.friend_goals
      set rewarded_partner = true, status = 'completed'
      where id = g.id;
    return true;
  end if;
end;
$$;

-- 作成者だけが進行中の目標をやめられる
create or replace function public.cancel_friend_goal(p_goal_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  g public.friend_goals%rowtype;
  uid uuid := auth.uid();
begin
  if uid is null then
    return false;
  end if;
  select * into g from public.friend_goals where id = p_goal_id for update;
  if not found then
    return false;
  end if;
  if uid <> g.creator_id then
    return false;
  end if;
  if g.status <> 'active' then
    return false;
  end if;
  update public.friend_goals set status = 'cancelled' where id = g.id;
  return true;
end;
$$;

revoke all on function public.advance_friend_goal(uuid, int) from public;
revoke all on function public.claim_friend_goal_reward(uuid) from public;
revoke all on function public.cancel_friend_goal(uuid) from public;
grant execute on function public.advance_friend_goal(uuid, int) to authenticated;
grant execute on function public.claim_friend_goal_reward(uuid) to authenticated;
grant execute on function public.cancel_friend_goal(uuid) to authenticated;
