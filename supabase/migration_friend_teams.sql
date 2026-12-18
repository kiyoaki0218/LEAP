-- ============================================================
-- チーム対抗戦（B8: 3人1組の合計スコアで競う）
-- Supabase SQL Editor に貼り付けて実行する（何度実行しても安全）
-- 2026-12-18 追加
--   - friend_teams / friend_team_members の2テーブル
--   - 1人は1チームまで、1チームは最大3人
--   - スコアは各メンバーの profiles.quick_stats.weekExp（今週のEXP）の合計
--   - 直接の INSERT/UPDATE/DELETE は禁止し、security definer RPC だけが変更する
--   - 取得は get_team_leaderboard() がチーム一覧（最大 p_limit 件）を返す
-- ============================================================

create table if not exists public.friend_teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 24),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  invite_code text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.friend_team_members (
  team_id uuid not null references public.friend_teams(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (team_id, user_id),
  unique (user_id)
);

create index if not exists friend_teams_owner_idx on public.friend_teams (owner_id);
create index if not exists friend_team_members_team_idx on public.friend_team_members (team_id);

alter table public.friend_teams enable row level security;
alter table public.friend_team_members enable row level security;
-- RLS ポリシーは作らない（直接アクセス不可。取得・操作は下の RPC のみ）

-- チーム作成（作成者が1人目として自動参加）
create or replace function public.create_friend_team(p_name text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_name text;
  v_code text;
  v_row public.friend_teams%rowtype;
begin
  if v_uid is null then
    raise exception 'not signed in';
  end if;
  v_name := left(regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g'), 24);
  if v_name = '' then
    raise exception 'team name required';
  end if;
  if exists (select 1 from public.friend_team_members where user_id = v_uid) then
    raise exception 'already in team';
  end if;

  loop
    v_code := upper(substr(md5(random()::text || clock_timestamp()::text || v_uid::text), 1, 6));
    exit when not exists (select 1 from public.friend_teams where invite_code = v_code);
  end loop;

  insert into public.friend_teams (name, owner_id, invite_code)
  values (v_name, v_uid, v_code)
  returning * into v_row;

  insert into public.friend_team_members (team_id, user_id)
  values (v_row.id, v_uid);

  return jsonb_build_object(
    'id', v_row.id,
    'name', v_row.name,
    'owner_id', v_row.owner_id,
    'invite_code', v_row.invite_code,
    'created_at', v_row.created_at
  );
end;
$$;

-- 招待コードでチームに参加（3人まで・1人1チーム）
create or replace function public.join_friend_team(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_code text;
  v_team public.friend_teams%rowtype;
  v_count int;
  v_existing uuid;
begin
  if v_uid is null then
    raise exception 'not signed in';
  end if;
  v_code := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  if v_code = '' then
    raise exception 'invite code required';
  end if;
  select * into v_team from public.friend_teams where invite_code = v_code for update;
  if not found then
    raise exception 'team not found';
  end if;

  select team_id into v_existing from public.friend_team_members where user_id = v_uid;
  if v_existing is not null then
    if v_existing = v_team.id then
      return jsonb_build_object('id', v_team.id, 'name', v_team.name, 'invite_code', v_team.invite_code, 'owner_id', v_team.owner_id);
    end if;
    raise exception 'already in team';
  end if;

  select count(*) into v_count from public.friend_team_members where team_id = v_team.id;
  if v_count >= 3 then
    raise exception 'team full';
  end if;

  insert into public.friend_team_members (team_id, user_id)
  values (v_team.id, v_uid);

  return jsonb_build_object('id', v_team.id, 'name', v_team.name, 'invite_code', v_team.invite_code, 'owner_id', v_team.owner_id);
end;
$$;

-- チームから抜ける（オーナーが抜けるとチームは解散）
create or replace function public.leave_friend_team()
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_team_id uuid;
  v_owner uuid;
begin
  if v_uid is null then
    return false;
  end if;
  select team_id into v_team_id from public.friend_team_members where user_id = v_uid;
  if v_team_id is null then
    return false;
  end if;
  select owner_id into v_owner from public.friend_teams where id = v_team_id for update;
  if v_owner = v_uid then
    delete from public.friend_teams where id = v_team_id;
  else
    delete from public.friend_team_members where team_id = v_team_id and user_id = v_uid;
  end if;
  return true;
end;
$$;

-- チーム一覧＋週間スコア順位（メンバーの今週EXP合計）
create or replace function public.get_team_leaderboard(p_limit int default 50)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_limit int;
  v_result jsonb;
begin
  if v_uid is null then
    raise exception 'not signed in';
  end if;
  v_limit := greatest(1, least(coalesce(p_limit, 50), 100));

  with team_rows as (
    select
      t.id, t.name, t.invite_code, t.owner_id, t.created_at,
      coalesce(mem.members, '[]'::jsonb) as members,
      coalesce(mem.member_count, 0) as member_count,
      coalesce(mem.member_count, 0) >= 3 as is_full,
      (t.owner_id = v_uid or exists (
        select 1 from public.friend_team_members me
        where me.team_id = t.id and me.user_id = v_uid
      )) as is_my_team
    from public.friend_teams t
    left join lateral (
      select
        count(*)::int as member_count,
        jsonb_agg(
          jsonb_build_object(
            'user_id', m.user_id,
            'display_name', coalesce(nullif(btrim(p.display_name), ''), nullif(btrim(coalesce(p.prefix, '') || coalesce(p.suffix, '')), ''), '学習者'),
            'prefix', coalesce(p.prefix, ''),
            'suffix', coalesce(p.suffix, ''),
            'week_exp', coalesce((p.quick_stats->>'weekExp')::int, 0),
            'week_correct', coalesce((p.quick_stats->>'weekCorrect')::int, 0),
            'joined_at', m.joined_at
          ) order by m.joined_at asc
        ) as members
      from public.friend_team_members m
      left join public.profiles p on p.id = m.user_id
      where m.team_id = t.id
    ) mem on true
  ), scored as (
    select
      tr.*,
      coalesce((
        select sum(coalesce((x->>'week_exp')::int, 0))
        from jsonb_array_elements(tr.members) x
      ), 0) as total_week_exp,
      coalesce((
        select sum(coalesce((x->>'week_correct')::int, 0))
        from jsonb_array_elements(tr.members) x
      ), 0) as total_week_correct
    from team_rows tr
  ), ranked as (
    select
      s.*,
      dense_rank() over (
        order by s.total_week_exp desc, s.total_week_correct desc, s.member_count desc, s.name asc
      ) as rank
    from scored s
  )
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', r.id,
      'name', r.name,
      'invite_code', r.invite_code,
      'owner_id', r.owner_id,
      'created_at', r.created_at,
      'members', r.members,
      'member_count', r.member_count,
      'total_week_exp', r.total_week_exp,
      'total_week_correct', r.total_week_correct,
      'rank', r.rank,
      'is_my_team', r.is_my_team
    ) order by r.rank asc, r.name asc
  ), '[]'::jsonb)
  into v_result
  from ranked r
  where r.rank <= v_limit;

  return v_result;
end;
$$;

grant execute on function public.create_friend_team(text) to authenticated;
grant execute on function public.join_friend_team(text) to authenticated;
grant execute on function public.leave_friend_team() to authenticated;
grant execute on function public.get_team_leaderboard(int) to authenticated;
