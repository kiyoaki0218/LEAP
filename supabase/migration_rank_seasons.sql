-- ============================================================
-- シーズン制・階級（R4）
-- ------------------------------------------------------------
-- 前提: supabase/schema.sql 適用済み（profiles が存在する）
-- 使い方: Supabase の SQL Editor でこのファイルを丸ごと実行する（何度でも可）
-- シーズンは暦の四半期（1〜3月 / 4〜6月 / 7〜9月 / 10〜12月、日本時間）。
-- 階級は週間EXPの上位%で決定:
--   マスター 上位1% / プラチナ 上位5% / ゴールド 上位15%
--   シルバー 上位35% / ブロンズ それ以下
-- シーズン終了時の最終シーズンEXP上位（ゴールド以上）に限定称号を付与:
--   マスター pre_season_master / プラチナ pre_season_platinum / ゴールド pre_season_gold
-- 付与判定は profiles.quick_stats の seasonKey/seasonExp（現在）と
-- prevSeasonKey/prevSeasonExp（直前シーズン）だけを読む。生データは返さない。
-- ============================================================

create table if not exists public.rank_seasons (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  season_key text,
  start_at timestamptz not null,
  end_at timestamptz not null,
  created_at timestamptz not null default now()
);

alter table public.rank_seasons add column if not exists season_key text;
create unique index if not exists rank_seasons_season_key_key on public.rank_seasons (season_key);

create table if not exists public.rank_season_awards (
  season_id uuid not null references public.rank_seasons(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  tier text not null check (tier in ('master','platinum','gold')),
  prefix_id text not null,
  claimed_at timestamptz not null default now(),
  primary key (season_id, user_id)
);

alter table public.rank_seasons enable row level security;
alter table public.rank_season_awards enable row level security;

drop policy if exists "rank_seasons_read" on public.rank_seasons;
create policy "rank_seasons_read" on public.rank_seasons
  for select to authenticated using (true);

drop policy if exists "rank_season_awards_read_own" on public.rank_season_awards;
create policy "rank_season_awards_read_own" on public.rank_season_awards
  for select to authenticated using (auth.uid() = user_id);

grant select on public.rank_seasons to authenticated;
grant select on public.rank_season_awards to authenticated;

-- 2025 Q1 〜 2027 Q4 のシーズンを用意する（日本時間の四半期境界）
insert into public.rank_seasons (name, season_key, start_at, end_at) values
  ('2025 Q1', '2025-Q1', '2025-01-01 00:00:00+09', '2025-04-01 00:00:00+09'),
  ('2025 Q2', '2025-Q2', '2025-04-01 00:00:00+09', '2025-07-01 00:00:00+09'),
  ('2025 Q3', '2025-Q3', '2025-07-01 00:00:00+09', '2025-10-01 00:00:00+09'),
  ('2025 Q4', '2025-Q4', '2025-10-01 00:00:00+09', '2026-01-01 00:00:00+09'),
  ('2026 Q1', '2026-Q1', '2026-01-01 00:00:00+09', '2026-04-01 00:00:00+09'),
  ('2026 Q2', '2026-Q2', '2026-04-01 00:00:00+09', '2026-07-01 00:00:00+09'),
  ('2026 Q3', '2026-Q3', '2026-07-01 00:00:00+09', '2026-10-01 00:00:00+09'),
  ('2026 Q4', '2026-Q4', '2026-10-01 00:00:00+09', '2027-01-01 00:00:00+09'),
  ('2027 Q1', '2027-Q1', '2027-01-01 00:00:00+09', '2027-04-01 00:00:00+09'),
  ('2027 Q2', '2027-Q2', '2027-04-01 00:00:00+09', '2027-07-01 00:00:00+09'),
  ('2027 Q3', '2027-Q3', '2027-07-01 00:00:00+09', '2027-10-01 00:00:00+09'),
  ('2027 Q4', '2027-Q4', '2027-10-01 00:00:00+09', '2028-01-01 00:00:00+09')
on conflict (season_key) do update
  set name = excluded.name, start_at = excluded.start_at, end_at = excluded.end_at;

create or replace function public.rank_tier_for(p_rank int, p_participants int)
returns text
language sql
immutable
as $$
  select case
    when p_rank is null or p_rank < 1 or coalesce(p_participants, 0) < 1 then 'bronze'
    when p_rank <= greatest(1, ceil(p_participants * 0.01)) then 'master'
    when p_rank <= greatest(1, ceil(p_participants * 0.05)) then 'platinum'
    when p_rank <= greatest(1, ceil(p_participants * 0.15)) then 'gold'
    when p_rank <= greatest(1, ceil(p_participants * 0.35)) then 'silver'
    else 'bronze'
  end;
$$;

create or replace function public.rank_award_prefix(p_tier text)
returns text
language sql
immutable
as $$
  select case p_tier
    when 'master' then 'pre_season_master'
    when 'platinum' then 'pre_season_platinum'
    when 'gold' then 'pre_season_gold'
    else ''
  end;
$$;

-- 現在のシーズン状況（自分の階級・週間順位・シーズン順位）と、
-- 直前シーズンの称号受け取り状況を返す
create or replace function public.get_rank_season_status()
returns jsonb
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  v_uid uuid := auth.uid();
  v_now timestamptz := now();
  v_cur public.rank_seasons%rowtype;
  v_prev public.rank_seasons%rowtype;
  v_has_prev boolean := false;
  v_my_week numeric := 0;
  v_week_n int := 0;
  v_week_rank int := null;
  v_tier text := 'bronze';
  v_my_season numeric := 0;
  v_season_n int := 0;
  v_season_rank int := null;
  v_prev_exp numeric := 0;
  v_prev_n int := 0;
  v_prev_rank int := null;
  v_prev_tier text := 'bronze';
  v_prefix text := '';
  v_claimed boolean := false;
begin
  if v_uid is null then
    return jsonb_build_object('ready', true, 'signed_in', false);
  end if;

  select * into v_cur from public.rank_seasons
    where start_at <= v_now and end_at > v_now
    order by start_at desc limit 1;
  if not found then
    return jsonb_build_object('ready', false, 'reason', 'no_season');
  end if;

  select greatest(0, coalesce((quick_stats ->> 'weekExp')::numeric, 0))
    into v_my_week from public.profiles where id = v_uid;
  v_my_week := coalesce(v_my_week, 0);

  select
    count(*) filter (where coalesce((quick_stats ->> 'weekExp')::numeric, 0) > 0),
    count(*) filter (where coalesce((quick_stats ->> 'weekExp')::numeric, 0) > v_my_week) + 1
    into v_week_n, v_week_rank from public.profiles;
  if v_my_week <= 0 then v_week_rank := null; end if;
  v_tier := public.rank_tier_for(v_week_rank, v_week_n);

  select greatest(0, coalesce((quick_stats ->> 'seasonExp')::numeric, 0))
    into v_my_season from public.profiles
    where id = v_uid and (quick_stats ->> 'seasonKey') = v_cur.season_key;
  v_my_season := coalesce(v_my_season, 0);

  select
    count(*) filter (where (quick_stats ->> 'seasonKey') = v_cur.season_key
                       and coalesce((quick_stats ->> 'seasonExp')::numeric, 0) > 0),
    count(*) filter (where (quick_stats ->> 'seasonKey') = v_cur.season_key
                       and coalesce((quick_stats ->> 'seasonExp')::numeric, 0) > v_my_season) + 1
    into v_season_n, v_season_rank from public.profiles;
  if v_my_season <= 0 then v_season_rank := null; end if;

  select * into v_prev from public.rank_seasons
    where end_at <= v_now order by end_at desc limit 1;
  v_has_prev := found;
  if v_has_prev then
    select greatest(0, coalesce((quick_stats ->> 'prevSeasonExp')::numeric, 0))
      into v_prev_exp from public.profiles
      where id = v_uid and (quick_stats ->> 'prevSeasonKey') = v_prev.season_key;
    v_prev_exp := coalesce(v_prev_exp, 0);

    select
      count(*) filter (where (quick_stats ->> 'prevSeasonKey') = v_prev.season_key
                         and coalesce((quick_stats ->> 'prevSeasonExp')::numeric, 0) > 0),
      count(*) filter (where (quick_stats ->> 'prevSeasonKey') = v_prev.season_key
                         and coalesce((quick_stats ->> 'prevSeasonExp')::numeric, 0) > v_prev_exp) + 1
      into v_prev_n, v_prev_rank from public.profiles;
    if v_prev_exp <= 0 then v_prev_rank := null; end if;
    v_prev_tier := public.rank_tier_for(v_prev_rank, v_prev_n);
    v_prefix := public.rank_award_prefix(v_prev_tier);
    select exists(
      select 1 from public.rank_season_awards
      where season_id = v_prev.id and user_id = v_uid
    ) into v_claimed;
  end if;

  return jsonb_build_object(
    'ready', true,
    'signed_in', true,
    'current', jsonb_build_object(
      'id', v_cur.id,
      'name', v_cur.name,
      'season_key', v_cur.season_key,
      'start_at', v_cur.start_at,
      'end_at', v_cur.end_at,
      'tier', v_tier,
      'weekly_exp', v_my_week,
      'weekly_rank', v_week_rank,
      'weekly_participants', v_week_n,
      'percentile', case when v_week_rank is null or v_week_n < 1 then null
                         else round((v_week_rank::numeric / v_week_n) * 100, 1) end,
      'season_exp', v_my_season,
      'season_rank', v_season_rank,
      'season_participants', v_season_n
    ),
    'ended', case when not v_has_prev then null else jsonb_build_object(
      'id', v_prev.id,
      'name', v_prev.name,
      'season_key', v_prev.season_key,
      'end_at', v_prev.end_at,
      'tier', v_prev_tier,
      'season_exp', v_prev_exp,
      'season_rank', v_prev_rank,
      'season_participants', v_prev_n,
      'prefix_id', v_prefix,
      'eligible', v_prefix <> '',
      'claimed', v_claimed
    ) end
  );
end;
$$;

-- 直前シーズンの限定称号を受け取る（条件を満たす人だけ・1シーズン1回）
create or replace function public.claim_rank_season_award()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_now timestamptz := now();
  v_prev public.rank_seasons%rowtype;
  v_my_exp numeric := 0;
  v_n int := 0;
  v_rank int := null;
  v_tier text := 'bronze';
  v_prefix text := '';
  v_existing public.rank_season_awards%rowtype;
begin
  if v_uid is null then
    return jsonb_build_object('awarded', false, 'reason', 'not_signed_in');
  end if;

  select * into v_prev from public.rank_seasons
    where end_at <= v_now order by end_at desc limit 1;
  if not found then
    return jsonb_build_object('awarded', false, 'reason', 'no_season');
  end if;

  select * into v_existing from public.rank_season_awards
    where season_id = v_prev.id and user_id = v_uid;
  if found then
    return jsonb_build_object('awarded', true, 'already', true,
      'prefix_id', v_existing.prefix_id, 'tier', v_existing.tier, 'season', v_prev.name);
  end if;

  select greatest(0, coalesce((quick_stats ->> 'prevSeasonExp')::numeric, 0))
    into v_my_exp from public.profiles
    where id = v_uid and (quick_stats ->> 'prevSeasonKey') = v_prev.season_key;
  v_my_exp := coalesce(v_my_exp, 0);

  select
    count(*) filter (where (quick_stats ->> 'prevSeasonKey') = v_prev.season_key
                       and coalesce((quick_stats ->> 'prevSeasonExp')::numeric, 0) > 0),
    count(*) filter (where (quick_stats ->> 'prevSeasonKey') = v_prev.season_key
                       and coalesce((quick_stats ->> 'prevSeasonExp')::numeric, 0) > v_my_exp) + 1
    into v_n, v_rank from public.profiles;
  if v_my_exp <= 0 then v_rank := null; end if;
  v_tier := public.rank_tier_for(v_rank, v_n);
  v_prefix := public.rank_award_prefix(v_tier);

  if v_prefix = '' then
    return jsonb_build_object('awarded', false, 'reason', 'not_eligible');
  end if;

  insert into public.rank_season_awards (season_id, user_id, tier, prefix_id)
  values (v_prev.id, v_uid, v_tier, v_prefix)
  on conflict (season_id, user_id) do nothing;

  return jsonb_build_object('awarded', true, 'already', false,
    'prefix_id', v_prefix, 'tier', v_tier, 'season', v_prev.name);
end;
$$;

revoke all on function public.rank_tier_for(int, int) from public;
revoke all on function public.rank_award_prefix(text) from public;
revoke all on function public.get_rank_season_status() from public;
revoke all on function public.claim_rank_season_award() from public;
grant execute on function public.get_rank_season_status() to authenticated;
grant execute on function public.claim_rank_season_award() to authenticated;
