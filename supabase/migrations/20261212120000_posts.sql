-- ============================================================================
-- Blog posts (public-site BL1; docs/public-site CONTRACTS C-4 and C-5,
-- DECISIONS D-10 to D-14).
--
-- Drafts live here and nowhere public. Browser roles get no privilege on the
-- table: admins read and write through the admin_* functions, and everyone
-- else reads published posts through public_posts. Images go to the
-- `site-images` bucket under posts/<post id>/ (C-6, made by 20261211120000).
-- ============================================================================

create table public.posts (
  id uuid primary key default gen_random_uuid(),
  slug text unique,
  title text not null default '',
  description text not null default '',
  body text not null default '',
  cover_path text,
  cover_alt text,
  status text not null default 'draft',
  published_at timestamptz,
  created_by uuid not null references public.players(id),
  updated_by uuid not null references public.players(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint posts_slug_format
    check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80),
  constraint posts_title_length check (char_length(title) <= 120),
  constraint posts_description_length check (char_length(description) <= 200),
  constraint posts_body_length check (char_length(body) <= 100000),
  constraint posts_cover_path_format check (
    cover_path ~ ('^posts/' || id::text
      || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$')),
  constraint posts_cover_alt_length check (char_length(cover_alt) <= 200),
  constraint posts_status check (status in ('draft', 'published')),
  constraint posts_published_has_date check (status = 'draft' or published_at is not null),
  -- A draft can be half-written; a live post can't.
  constraint posts_published_complete check (
    status = 'draft'
    or (slug is not null
        and title ~ '\S' and description ~ '\S' and body ~ '\S'
        and (cover_path is null or coalesce(cover_alt, '') ~ '\S')))
);

alter table public.posts enable row level security;
revoke all on public.posts from anon, authenticated;

-- Runs as its owner, so it reads past the table's row level security. Only
-- these columns, and only posts that are live.
create view public.public_posts with (security_invoker = false) as
  select slug, title, description, body, cover_path, cover_alt, published_at, updated_at
    from public.posts
   where status = 'published' and published_at <= now();

revoke all on public.public_posts from anon, authenticated;
grant select on public.public_posts to anon, authenticated;

-- ── Helpers ─────────────────────────────────────────────────────────────────

create function private.require_post_admin()
returns void
language plpgsql
stable
set search_path to 'pg_catalog'
as $function$
begin
  if not private.caller_is_admin() then
    raise exception 'only admins manage posts' using errcode = '42501';
  end if;
end
$function$;

-- updated_at is the version a save starts from (D-11), so it must move on
-- every write, even two in one transaction or within the clock's resolution.
create function private.next_post_version(input_current timestamptz)
returns timestamptz
language sql
volatile
set search_path to 'pg_catalog'
as $function$
  select greatest(clock_timestamp(), input_current + interval '1 microsecond')
$function$;

-- All whitespace, not just spaces: pasted text often ends in a newline.
create function private.trim_post_text(input_text text)
returns text
language sql
immutable
set search_path to 'pg_catalog'
as $function$
  select regexp_replace(coalesce(input_text, ''), '^\s+|\s+$', '', 'g')
$function$;

revoke all on function private.require_post_admin() from public, anon, authenticated;
revoke all on function private.trim_post_text(text) from public, anon, authenticated;
revoke all on function private.next_post_version(timestamptz) from public, anon, authenticated;

-- ── Admin reads ─────────────────────────────────────────────────────────────

create function public.admin_list_posts()
returns table (id uuid, slug text, title text, status text,
               published_at timestamptz, updated_at timestamptz)
language plpgsql
stable
security definer
set search_path to 'pg_catalog', 'public'
as $function$
begin
  perform private.require_post_admin();
  return query
    select p.id, p.slug, p.title, p.status, p.published_at, p.updated_at
      from public.posts p
     order by p.updated_at desc;
end
$function$;

-- One row, or none when there is no such post.
create function public.admin_get_post(input_id uuid)
returns setof public.posts
language plpgsql
stable
security definer
set search_path to 'pg_catalog', 'public'
as $function$
begin
  perform private.require_post_admin();
  return query select p.* from public.posts p where p.id = input_id;
end
$function$;

-- ── Admin writes ────────────────────────────────────────────────────────────
-- Each returns {status: ...}. The table's constraints are the one place the
-- limits live: a broken one comes back as `invalid`, or `incomplete` when a
-- live post would lose something it needs.

-- A null id creates a draft. Text is trimmed; an empty slug, cover path or
-- cover description is stored as null. The defaults let a caller leave out
-- what is null (the generated types have no nullable arguments).
create function public.admin_save_post(
  input_id uuid default null,
  input_expected_updated_at timestamptz default null,
  input_title text default null,
  input_slug text default null,
  input_description text default null,
  input_body text default null,
  input_cover_path text default null,
  input_cover_alt text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_post public.posts;
  v_slug text := nullif(private.trim_post_text(input_slug), '');
  v_title text := private.trim_post_text(input_title);
  v_description text := private.trim_post_text(input_description);
  v_body text := coalesce(input_body, '');
  v_cover_path text := nullif(private.trim_post_text(input_cover_path), '');
  v_cover_alt text := nullif(private.trim_post_text(input_cover_alt), '');
  v_constraint text;
begin
  perform private.require_post_admin();

  if input_id is null then
    insert into public.posts (slug, title, description, body, cover_path, cover_alt,
                              created_by, updated_by)
    values (v_slug, v_title, v_description, v_body, v_cover_path, v_cover_alt,
            auth.uid(), auth.uid())
    returning * into v_post;
  else
    select * into v_post from public.posts p where p.id = input_id for update;
    if not found then
      return jsonb_build_object('status', 'not_found');
    end if;
    if v_post.updated_at is distinct from input_expected_updated_at then
      return jsonb_build_object('status', 'stale');
    end if;
    if v_post.published_at is not null and v_slug is distinct from v_post.slug then
      return jsonb_build_object('status', 'slug_locked');
    end if;
    update public.posts p
       set slug = v_slug, title = v_title, description = v_description, body = v_body,
           cover_path = v_cover_path, cover_alt = v_cover_alt,
           updated_by = auth.uid(),
           updated_at = private.next_post_version(p.updated_at)
     where p.id = input_id
    returning * into v_post;
  end if;

  return jsonb_build_object('status', 'saved', 'id', v_post.id, 'updated_at', v_post.updated_at);
exception
  when unique_violation then
    return jsonb_build_object('status', 'slug_taken');
  when check_violation then
    get stacked diagnostics v_constraint = constraint_name;
    return jsonb_build_object('status',
      case when v_constraint = 'posts_published_complete' then 'incomplete' else 'invalid' end);
end
$function$;

-- published_at is set the first time only (C-4). Publishing a live post
-- changes nothing.
create function public.admin_publish_post(input_id uuid, input_expected_updated_at timestamptz)
returns jsonb
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_post public.posts;
begin
  perform private.require_post_admin();

  select * into v_post from public.posts p where p.id = input_id for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_post.updated_at is distinct from input_expected_updated_at then
    return jsonb_build_object('status', 'stale');
  end if;
  if v_post.status <> 'published' then
    update public.posts p
       set status = 'published',
           published_at = coalesce(p.published_at, now()),
           updated_by = auth.uid(),
           updated_at = private.next_post_version(p.updated_at)
     where p.id = input_id
    returning * into v_post;
  end if;

  return jsonb_build_object('status', 'published', 'updated_at', v_post.updated_at);
exception
  when check_violation then
    return jsonb_build_object('status', 'incomplete');
end
$function$;

-- Back to a draft. published_at stays, and with it the slug lock (D-12).
create function public.admin_unpublish_post(input_id uuid, input_expected_updated_at timestamptz)
returns jsonb
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_post public.posts;
begin
  perform private.require_post_admin();

  select * into v_post from public.posts p where p.id = input_id for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_post.updated_at is distinct from input_expected_updated_at then
    return jsonb_build_object('status', 'stale');
  end if;
  if v_post.status <> 'draft' then
    update public.posts p
       set status = 'draft',
           updated_by = auth.uid(),
           updated_at = private.next_post_version(p.updated_at)
     where p.id = input_id
    returning * into v_post;
  end if;

  return jsonb_build_object('status', 'unpublished', 'updated_at', v_post.updated_at);
end
$function$;

-- Drafts only: a live post is refused with `published` and has to be
-- unpublished first. Its images stay in storage.
create function public.admin_delete_post(input_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_post public.posts;
begin
  perform private.require_post_admin();

  select * into v_post from public.posts p where p.id = input_id for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_post.status = 'published' then
    return jsonb_build_object('status', 'published');
  end if;
  delete from public.posts p where p.id = input_id;
  return jsonb_build_object('status', 'deleted');
end
$function$;

revoke all on function public.admin_list_posts() from public, anon, authenticated;
revoke all on function public.admin_get_post(uuid) from public, anon, authenticated;
revoke all on function public.admin_save_post(uuid, timestamptz, text, text, text, text, text, text)
  from public, anon, authenticated;
revoke all on function public.admin_publish_post(uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.admin_unpublish_post(uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.admin_delete_post(uuid) from public, anon, authenticated;

grant execute on function public.admin_list_posts() to authenticated;
grant execute on function public.admin_get_post(uuid) to authenticated;
grant execute on function public.admin_save_post(uuid, timestamptz, text, text, text, text, text, text)
  to authenticated;
grant execute on function public.admin_publish_post(uuid, timestamptz) to authenticated;
grant execute on function public.admin_unpublish_post(uuid, timestamptz) to authenticated;
grant execute on function public.admin_delete_post(uuid) to authenticated;
