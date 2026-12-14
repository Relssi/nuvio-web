-- =====================================================================
-- Stage 5: what each profile watched, where it stopped, and "Minha lista",
-- the same on every device (B103).
-- Run 01 first. Safe to run more than once. Supabase > SQL Editor.
--
-- One row per thing per profile. "stamp" is when it happened (ms), so an
-- old device cannot overwrite newer progress.
-- =====================================================================

create table if not exists public.nuvio_sync_items (
  user_id uuid not null references auth.users (id) on delete cascade,
  profile_id integer not null,
  kind text not null,
  item_key text not null,
  data jsonb not null,
  stamp bigint not null default 0,
  primary key (user_id, profile_id, kind, item_key)
);
-- No policies on purpose: only the functions below reach the table.
alter table public.nuvio_sync_items enable row level security;
revoke all on table public.nuvio_sync_items from public, anon, authenticated;

-- Shared by the push functions. Not callable from the app.
create or replace function public.nuvio_sync_put(
  p_profile_id integer,
  p_kind text,
  p_rows jsonb,
  p_key_fields text[],
  p_stamp_field text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  owner uuid := public.get_sync_owner();
begin
  if owner is null then
    raise exception 'not signed in';
  end if;
  insert into public.nuvio_sync_items as t (user_id, profile_id, kind, item_key, data, stamp)
  select owner, p_profile_id, p_kind, src.item_key, src.data, src.stamp
  from (
    select distinct on (k.item_key) k.item_key, k.data, k.stamp
    from (
      select
        (
          select string_agg(coalesce(e.value ->> f.name, ''), ':' order by f.position)
          from unnest(p_key_fields) with ordinality as f(name, position)
        ) as item_key,
        e.value as data,
        coalesce((e.value ->> p_stamp_field)::numeric::bigint, 0) as stamp
      from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) as e(value)
    ) as k
    order by k.item_key, k.stamp desc
  ) as src
  on conflict (user_id, profile_id, kind, item_key)
  do update set data = excluded.data, stamp = excluded.stamp
  where excluded.stamp >= t.stamp;
end;
$$;
revoke all on function public.nuvio_sync_put(integer, text, jsonb, text[], text)
  from public, anon, authenticated;

create or replace function public.nuvio_sync_list(
  p_profile_id integer,
  p_kind text,
  p_limit integer default null,
  p_offset integer default 0
)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(page.data order by page.stamp desc, page.item_key), '[]'::jsonb)
  from (
    select s.data, s.stamp, s.item_key
    from public.nuvio_sync_items s
    where s.user_id = public.get_sync_owner()
      and s.profile_id = p_profile_id
      and s.kind = p_kind
    order by s.stamp desc, s.item_key
    limit p_limit offset greatest(coalesce(p_offset, 0), 0)
  ) as page;
$$;
revoke all on function public.nuvio_sync_list(integer, text, integer, integer)
  from public, anon, authenticated;

-- Where each film or episode stopped ----------------------------------

create or replace function public.sync_push_watch_progress(
  p_profile_id integer,
  p_entries jsonb,
  p_origin_client_id text default null
)
returns void
language sql
security definer
set search_path = public
as $$
  select public.nuvio_sync_put(p_profile_id, 'progress', p_entries, array['progress_key'], 'last_watched');
$$;

create or replace function public.sync_pull_watch_progress(p_profile_id integer)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select public.nuvio_sync_list(p_profile_id, 'progress');
$$;

create or replace function public.sync_delete_watch_progress(
  p_profile_id integer,
  p_keys text[],
  p_origin_client_id text default null
)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.nuvio_sync_items
  where user_id = public.get_sync_owner()
    and profile_id = p_profile_id
    and kind = 'progress'
    and item_key = any (p_keys);
$$;

-- Watched marks -------------------------------------------------------

create or replace function public.sync_push_watched_items(p_profile_id integer, p_items jsonb)
returns void
language sql
security definer
set search_path = public
as $$
  select public.nuvio_sync_put(p_profile_id, 'watched', p_items, array['content_id', 'season', 'episode'], 'watched_at');
$$;

create or replace function public.sync_pull_watched_items(
  p_profile_id integer,
  p_page integer default 1,
  p_page_size integer default 900
)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select public.nuvio_sync_list(
    p_profile_id, 'watched', p_page_size, (greatest(p_page, 1) - 1) * p_page_size
  );
$$;

create or replace function public.sync_delete_watched_items(p_profile_id integer, p_keys jsonb)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.nuvio_sync_items s
  using jsonb_array_elements(coalesce(p_keys, '[]'::jsonb)) as e(value)
  where s.user_id = public.get_sync_owner()
    and s.profile_id = p_profile_id
    and s.kind = 'watched'
    and s.item_key = concat(
      e.value ->> 'content_id', ':', e.value ->> 'season', ':', e.value ->> 'episode'
    );
$$;

-- "Minha lista": the app always sends the whole list ------------------

create or replace function public.sync_push_library(p_profile_id integer, p_items jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.nuvio_sync_items
  where user_id = public.get_sync_owner()
    and profile_id = p_profile_id
    and kind = 'library';
  perform public.nuvio_sync_put(p_profile_id, 'library', p_items, array['content_id', 'content_type'], 'added_at');
end;
$$;

create or replace function public.sync_pull_library(
  p_profile_id integer,
  p_limit integer default 500,
  p_offset integer default 0
)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select public.nuvio_sync_list(p_profile_id, 'library', p_limit, p_offset);
$$;

-- Only signed-in people -----------------------------------------------

revoke all on function public.sync_push_watch_progress(integer, jsonb, text) from public, anon;
revoke all on function public.sync_pull_watch_progress(integer) from public, anon;
revoke all on function public.sync_delete_watch_progress(integer, text[], text) from public, anon;
revoke all on function public.sync_push_watched_items(integer, jsonb) from public, anon;
revoke all on function public.sync_pull_watched_items(integer, integer, integer) from public, anon;
revoke all on function public.sync_delete_watched_items(integer, jsonb) from public, anon;
revoke all on function public.sync_push_library(integer, jsonb) from public, anon;
revoke all on function public.sync_pull_library(integer, integer, integer) from public, anon;

grant execute on function public.sync_push_watch_progress(integer, jsonb, text) to authenticated;
grant execute on function public.sync_pull_watch_progress(integer) to authenticated;
grant execute on function public.sync_delete_watch_progress(integer, text[], text) to authenticated;
grant execute on function public.sync_push_watched_items(integer, jsonb) to authenticated;
grant execute on function public.sync_pull_watched_items(integer, integer, integer) to authenticated;
grant execute on function public.sync_delete_watched_items(integer, jsonb) to authenticated;
grant execute on function public.sync_push_library(integer, jsonb) to authenticated;
grant execute on function public.sync_pull_library(integer, integer, integer) to authenticated;

-- The app's API reads the new functions right away.
notify pgrst, 'reload schema';
