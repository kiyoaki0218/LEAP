-- ============================================================
-- 全国ランキング（R2 全ユーザーランキング / R3 学科・Part別ランキング）
-- ------------------------------------------------------------
-- 前提: supabase/schema.sql 適用済み（profiles / user_progress が存在する）
-- 使い方: Supabase の SQL Editor でこのファイルを丸ごと実行する（何度でも可）
-- 注意: この関数を更新したら必ず本番DBへ再実行する。古い版のままだと
--       p_metric='correct' が ELSE に落ちて累計EXPが「正解数」として返る。
--
-- 仕組み:
--   クライアント（js/cloud-sync.js）が同期時に profiles.quick_stats へ
--     exp / weekExp / monthExp / partStats{ "leap:1": {answered, correct} }
--   を書き込む。この関数はその公開集計だけを読んで順位を返す。
--   security definer で他人の user_progress（生データ）は一切返さない。
-- ============================================================

create or replace function public.get_leaderboard(
  p_metric text default 'exp',
  p_period text default 'week',
  p_part text default null,
  p_limit int default 50
)
returns table (
  rank int,
  user_id uuid,
  display_name text,
  prefix text,
  suffix text,
  equipped_avatar text,
  equipped_frame text,
  level int,
  value numeric,
  is_me boolean
)
language sql
security definer
set search_path = public
stable
as $$
  with base as (
    select
      p.id,
      coalesce(nullif(p.display_name, ''), 'LEAPユーザー') as display_name,
      coalesce(p.prefix, '') as prefix,
      coalesce(p.suffix, '') as suffix,
      coalesce(p.equipped_avatar, '') as equipped_avatar,
      coalesce(p.equipped_frame, '') as equipped_frame,
      coalesce((p.quick_stats ->> 'level')::int, 1) as level,
      case
        when p_metric = 'part' and p_part is not null
          then coalesce((p.quick_stats -> 'partStats' -> p_part ->> 'correct')::numeric, 0)
        when p_metric = 'accuracy'
          then coalesce((p.quick_stats ->> 'accuracy')::numeric, 0)
        when p_metric = 'master'
          then coalesce((p.quick_stats ->> 'masterRate')::numeric, 0)
        when p_metric = 'correct' and p_period = 'week'
          then coalesce((p.quick_stats ->> 'weekCorrect')::numeric, 0)
        when p_metric = 'correct' and p_period = 'month'
          then coalesce((p.quick_stats ->> 'monthCorrect')::numeric, 0)
        when p_metric = 'correct'
          then coalesce((p.quick_stats ->> 'correct')::numeric, 0)
        -- p_period = 'all'（UIの「通算」）は下の ELSE に落ちて累計EXPになる
        when p_metric = 'exp' and p_period = 'week'
          then coalesce((p.quick_stats ->> 'weekExp')::numeric, 0)
        when p_metric = 'exp' and p_period = 'month'
          then coalesce((p.quick_stats ->> 'monthExp')::numeric, 0)
        else coalesce((p.quick_stats ->> 'exp')::numeric, 0)
      end as value
    from public.profiles p
  ),
  ranked as (
    select
      row_number() over (order by value desc, display_name asc, id)::int as rank,
      id, display_name, prefix, suffix, equipped_avatar, equipped_frame, level, value
    from base
    where value > 0
  )
  select
    r.rank,
    r.id as user_id,
    r.display_name,
    r.prefix,
    r.suffix,
    r.equipped_avatar,
    r.equipped_frame,
    r.level,
    r.value,
    (auth.uid() = r.id) as is_me
  from ranked r
  order by r.rank
  limit greatest(1, least(coalesce(p_limit, 50), 100));
$$;

revoke all on function public.get_leaderboard(text, text, text, int) from public;
grant execute on function public.get_leaderboard(text, text, text, int) to authenticated;

-- 確認用（SQL Editor で実行すると上位5件が見える）
-- select * from public.get_leaderboard('exp', 'week', null, 5);
-- select * from public.get_leaderboard('correct', 'week', null, 5);
-- select * from public.get_leaderboard('part', 'week', 'leap:1', 5);
