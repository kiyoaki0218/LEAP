-- ============================================================
-- リアルタイム対戦（B2）
-- ------------------------------------------------------------
-- 前提: supabase/schema.sql 適用済み（profiles が存在する）
-- 使い方: Supabase の SQL Editor でこのファイルを丸ごと実行する（何度でも可）
-- 仕組み:
--   - battle_rooms に10問セット・状態・両者の結果を保存する
--   - クライアントは Realtime チャンネル battle:<room_id> と
--     battle_rooms の postgres_changes で状態更新を受け取る
--   - 直接 INSERT/UPDATE/DELETE は禁止し、security definer RPC だけが変更する
--   - ルームの有効期限は1時間
-- ============================================================

create table if not exists public.battle_rooms (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.profiles(id) on delete cascade,
  guest_id uuid references public.profiles(id) on delete cascade,
  subject text not null default 'leap' check (subject in ('leap','kobun')),
  range_label text not null default '全範囲',
  question_ids int[] not null,
  status text not null default 'waiting'
    check (status in ('waiting','ready','playing','completed','cancelled','expired')),
  host_score int,
  host_elapsed int,
  host_at timestamptz,
  guest_score int,
  guest_elapsed int,
  guest_at timestamptz,
  winner_id uuid,
  started_at timestamptz,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '1 hour')
);

create index if not exists battle_rooms_host_idx on public.battle_rooms (host_id);
create index if not exists battle_rooms_guest_idx on public.battle_rooms (guest_id);

alter table public.battle_rooms enable row level security;

drop policy if exists "battle_rooms_read_participants" on public.battle_rooms;
create policy "battle_rooms_read_participants" on public.battle_rooms
  for select to authenticated
  using (auth.uid() = host_id or auth.uid() = guest_id);

grant select on public.battle_rooms to authenticated;

-- Realtime の UPDATE 配信を受けられるようにする
alter table public.battle_rooms replica identity full;
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'battle_rooms'
  ) then
    alter publication supabase_realtime add table public.battle_rooms;
  end if;
end $$;

-- ルーム作成（ホストのみ・1〜1000問）
create or replace function public.create_battle_room(
  p_subject text,
  p_range_label text,
  p_question_ids int[]
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_ids int[];
  v_row public.battle_rooms%rowtype;
begin
  if v_uid is null then
    raise exception 'not signed in';
  end if;
  select array_agg(x) into v_ids
    from unnest(coalesce(p_question_ids, array[]::int[])) as x
    where x is not null and x > 0;
  if v_ids is null or array_length(v_ids, 1) < 1 or array_length(v_ids, 1) > 1000 then
    raise exception 'invalid question_ids';
  end if;

  insert into public.battle_rooms (host_id, subject, range_label, question_ids)
  values (
    v_uid,
    case when p_subject = 'kobun' then 'kobun' else 'leap' end,
    left(coalesce(nullif(p_range_label, ''), '全範囲'), 60),
    v_ids
  )
  returning * into v_row;

  return to_jsonb(v_row);
end;
$$;

-- 招待URL/IDからルームに参加する（ゲスト1人まで・有効期限前のみ）
create or replace function public.join_battle_room(p_room_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.battle_rooms%rowtype;
begin
  if v_uid is null then
    raise exception 'not signed in';
  end if;
  select * into v_row from public.battle_rooms where id = p_room_id for update;
  if not found then
    raise exception 'room not found';
  end if;

  if v_row.host_id = v_uid then
    return to_jsonb(v_row);
  end if;
  if v_row.expires_at <= now() then
    update public.battle_rooms set status = 'expired' where id = v_row.id and status in ('waiting','ready','playing');
    raise exception 'room expired';
  end if;
  if v_row.status not in ('waiting', 'ready') then
    raise exception 'room closed';
  end if;
  if v_row.guest_id is not null and v_row.guest_id <> v_uid then
    raise exception 'room full';
  end if;

  if v_row.guest_id is null then
    update public.battle_rooms
      set guest_id = v_uid, status = 'ready'
      where id = v_row.id
      returning * into v_row;
  end if;
  return to_jsonb(v_row);
end;
$$;

-- 対戦開始（ホストのみ・ゲスト参加済みの ready のみ）
create or replace function public.start_battle_room(p_room_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.battle_rooms%rowtype;
begin
  if v_uid is null then
    raise exception 'not signed in';
  end if;
  select * into v_row from public.battle_rooms where id = p_room_id for update;
  if not found then raise exception 'room not found'; end if;
  if v_row.host_id <> v_uid then raise exception 'host only'; end if;
  if v_row.expires_at <= now() then
    update public.battle_rooms set status = 'expired' where id = v_row.id;
    raise exception 'room expired';
  end if;
  if v_row.status <> 'ready' or v_row.guest_id is null then
    raise exception 'room not ready';
  end if;

  update public.battle_rooms
    set status = 'playing', started_at = now()
    where id = v_row.id
    returning * into v_row;
  return to_jsonb(v_row);
end;
$$;

-- 自分の結果を送信する（1人1回・両者そろったら勝敗を確定）
create or replace function public.submit_battle_room_result(
  p_room_id uuid,
  p_score int,
  p_elapsed int
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.battle_rooms%rowtype;
  v_score int;
  v_elapsed int;
  v_winner uuid := null;
begin
  if v_uid is null then
    raise exception 'not signed in';
  end if;
  select * into v_row from public.battle_rooms where id = p_room_id for update;
  if not found then raise exception 'room not found'; end if;
  if v_row.host_id <> v_uid and coalesce(v_row.guest_id, '00000000-0000-0000-0000-000000000000'::uuid) <> v_uid then
    raise exception 'not participant';
  end if;
  if v_row.status <> 'playing' then
    raise exception 'room not playing';
  end if;

  v_score := greatest(0, least(coalesce(p_score, 0), 1000));
  v_elapsed := greatest(0, least(coalesce(p_elapsed, 0), 7200));

  if v_row.host_id = v_uid then
    if v_row.host_score is not null then raise exception 'already submitted'; end if;
    update public.battle_rooms
      set host_score = v_score, host_elapsed = v_elapsed, host_at = now()
      where id = v_row.id
      returning * into v_row;
  else
    if v_row.guest_score is not null then raise exception 'already submitted'; end if;
    update public.battle_rooms
      set guest_score = v_score, guest_elapsed = v_elapsed, guest_at = now()
      where id = v_row.id
      returning * into v_row;
  end if;

  if v_row.host_score is not null and v_row.guest_score is not null then
    if v_row.host_score > v_row.guest_score then
      v_winner := v_row.host_id;
    elsif v_row.guest_score > v_row.host_score then
      v_winner := v_row.guest_id;
    elsif v_row.host_elapsed < v_row.guest_elapsed then
      v_winner := v_row.host_id;
    elsif v_row.guest_elapsed < v_row.host_elapsed then
      v_winner := v_row.guest_id;
    else
      v_winner := null;
    end if;
    update public.battle_rooms
      set status = 'completed', winner_id = v_winner
      where id = v_row.id
      returning * into v_row;
  end if;

  return to_jsonb(v_row);
end;
$$;

-- ルームのキャンセル（ホストのみ・開始前のみ）
create or replace function public.cancel_battle_room(p_room_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.battle_rooms%rowtype;
begin
  if v_uid is null then raise exception 'not signed in'; end if;
  select * into v_row from public.battle_rooms where id = p_room_id for update;
  if not found then raise exception 'room not found'; end if;
  if v_row.host_id <> v_uid then raise exception 'host only'; end if;
  if v_row.status not in ('waiting', 'ready') then raise exception 'room already started'; end if;
  update public.battle_rooms set status = 'cancelled' where id = v_row.id returning * into v_row;
  return to_jsonb(v_row);
end;
$$;

-- ルームの再取得（参加者のみ）
create or replace function public.get_battle_room(p_room_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.battle_rooms%rowtype;
begin
  if v_uid is null then raise exception 'not signed in'; end if;
  select * into v_row from public.battle_rooms where id = p_room_id;
  if not found then return null; end if;
  if v_row.host_id <> v_uid and coalesce(v_row.guest_id, '00000000-0000-0000-0000-000000000000'::uuid) <> v_uid then
    raise exception 'not participant';
  end if;
  return to_jsonb(v_row);
end;
$$;

revoke all on function public.create_battle_room(text, text, int[]) from public;
revoke all on function public.join_battle_room(uuid) from public;
revoke all on function public.start_battle_room(uuid) from public;
revoke all on function public.submit_battle_room_result(uuid, int, int) from public;
revoke all on function public.cancel_battle_room(uuid) from public;
revoke all on function public.get_battle_room(uuid) from public;
grant execute on function public.create_battle_room(text, text, int[]) to authenticated;
grant execute on function public.join_battle_room(uuid) to authenticated;
grant execute on function public.start_battle_room(uuid) to authenticated;
grant execute on function public.submit_battle_room_result(uuid, int, int) to authenticated;
grant execute on function public.cancel_battle_room(uuid) to authenticated;
grant execute on function public.get_battle_room(uuid) to authenticated;
