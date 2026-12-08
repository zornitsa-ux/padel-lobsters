-- ============================================================================
-- Blog posts (20261212120000, public-site BL1, CONTRACTS C-4 and C-5).
-- Every result the admin functions return, every move between draft and
-- published, and that a draft or an unpublished post is never readable by a
-- member or a signed-out visitor: not from the table, the view or a function.
--
-- Invented players only. One transaction, rolled back.
--
--   cat supabase/tests/_helpers.sql supabase/tests/posts.sql | docker exec -i \
--     supabase_db_padel-lobsters psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q
-- ============================================================================

begin;

-- The checks count posts, so start from none (a local stack may hold real ones).
delete from public.posts;

-- ── Shape and privileges ───────────────────────────────────────────────────

select pg_temp.check(
  (select relrowsecurity from pg_class where oid = 'public.posts'::regclass)
  and not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'posts'),
  'posts has row level security on and no policy');

select pg_temp.check(
  not exists (
    select 1
      from (values ('anon'), ('authenticated')) r(role)
      cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE')) p(priv)
     where has_table_privilege(r.role, 'public.posts', p.priv)
        or has_any_column_privilege(r.role, 'public.posts', 'SELECT, INSERT, UPDATE')),
  'browser roles hold nothing on the posts table');

select pg_temp.check(
  (select array_agg(attname::text order by attnum)
     from pg_attribute
    where attrelid = 'public.public_posts'::regclass and attnum > 0 and not attisdropped)
  = array['slug', 'title', 'description', 'body', 'cover_path', 'cover_alt',
          'published_at', 'updated_at'],
  'public_posts has the contract''s columns and no other');

select pg_temp.check(
  not exists (
    select 1
      from (values ('anon'), ('authenticated')) r(role)
      cross join (values ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE')) p(priv)
     where has_table_privilege(r.role, 'public.public_posts', p.priv)),
  'nobody writes through public_posts');

create temp table post_functions (signature text);
insert into post_functions values
  ('public.admin_list_posts()'),
  ('public.admin_get_post(uuid)'),
  ('public.admin_save_post(uuid, timestamptz, text, text, text, text, text, text)'),
  ('public.admin_publish_post(uuid, timestamptz)'),
  ('public.admin_unpublish_post(uuid, timestamptz)'),
  ('public.admin_delete_post(uuid)');

select pg_temp.check(
  (select bool_and(has_function_privilege('authenticated', signature, 'EXECUTE')
                   and not has_function_privilege('anon', signature, 'EXECUTE')
                   and not has_function_privilege('public', signature, 'EXECUTE'))
     from post_functions),
  'signed-in callers can call the post functions, signed-out visitors can''t');

-- ── Admins: every result and every move ────────────────────────────────────

create temp table ids (key text primary key, id uuid);
insert into ids values
  ('admin', pg_temp.player('Bo Admin', 'admin')),
  ('other', pg_temp.player('Ola Admin', 'admin')),
  ('member', pg_temp.player('Mo Member'));

create function pg_temp.status(input_result jsonb) returns text
language sql as $$ select input_result ->> 'status' $$;

create function pg_temp.version(input_result jsonb) returns timestamptz
language sql as $$ select (input_result ->> 'updated_at')::timestamptz $$;

-- The post, or null when there is none. Volatile, so it sees a write made
-- earlier in the same statement.
create function pg_temp.get(input_id uuid) returns public.posts
language sql as $$ select p from public.admin_get_post(input_id) p $$;

create function pg_temp.live_slugs() returns text[]
language sql as $$ select coalesce(array_agg(slug order by slug), '{}') from public.public_posts $$;

do $$
declare
  v_admin uuid := (select id from ids where key = 'admin');
  v_other uuid := (select id from ids where key = 'other');
  v_post uuid;
  v_empty uuid;
  v_second uuid;
  v_version timestamptz;
  v_first_version timestamptz;
  v_published_at timestamptz;
  v_cover text;
  v_result jsonb;
  v_row public.posts;
begin
  perform pg_temp.act(v_admin, true);

  -- Drafts: empty ones, and more than one without a slug.
  v_result := public.admin_save_post(null, null, '', '', '', '', null, null);
  perform pg_temp.check(pg_temp.status(v_result) = 'saved', 'an empty draft is saved');
  v_empty := (v_result ->> 'id')::uuid;
  v_result := public.admin_save_post(null, null, null, null, null, null, null, null);
  perform pg_temp.check(pg_temp.status(v_result) = 'saved', 'a second draft without a slug is saved');
  v_second := (v_result ->> 'id')::uuid;

  v_result := public.admin_save_post(input_title => E'  First post \n', input_slug => E'\tfirst-post\n',
                                     input_description => E' About it\u00a0\n', input_body => 'Hello **world**');
  v_post := (v_result ->> 'id')::uuid;
  v_version := pg_temp.version(v_result);
  v_first_version := v_version;
  v_row := pg_temp.get(v_post);
  perform pg_temp.check(
    v_row.status = 'draft' and v_row.published_at is null and v_row.title = 'First post'
    and v_row.slug = 'first-post' and v_row.description = 'About it'
    and v_row.created_by = v_admin and v_row.updated_by = v_admin and v_row.updated_at = v_version,
    'a new post is a draft by its author, trimmed of spaces and newlines, at the returned version');
  perform pg_temp.check((select count(*) = 1 from public.admin_get_post(v_post))
                        and (select count(*) = 0 from public.admin_get_post(gen_random_uuid())),
    'an admin gets one row for a post and none for a missing one');
  perform pg_temp.check(pg_temp.live_slugs() = '{}', 'drafts are not public');
  perform pg_temp.check(
    (select count(*) = 3 and bool_and(status = 'draft') from public.admin_list_posts()),
    'an admin lists every draft');
  perform pg_temp.check((pg_temp.get(gen_random_uuid())).id is null,
    'a post that doesn''t exist reads as nothing');

  -- stale, not_found
  perform pg_temp.check(
    pg_temp.status(public.admin_save_post(v_post, v_version - interval '1 second',
      'Old', 'first-post', 'About it', 'x', null, null)) = 'stale'
    and pg_temp.status(public.admin_save_post(v_post, null,
      'Old', 'first-post', 'About it', 'x', null, null)) = 'stale',
    'a save from an older version, or from none, is stale');
  perform pg_temp.check(
    pg_temp.status(public.admin_publish_post(v_post, v_version - interval '1 second')) = 'stale'
    and pg_temp.status(public.admin_unpublish_post(v_post, v_version - interval '1 second')) = 'stale',
    'publishing or unpublishing from an older version is stale');
  perform pg_temp.check(
    pg_temp.status(public.admin_save_post(gen_random_uuid(), now(), 'T', 't', 'd', 'b', null, null)) = 'not_found'
    and pg_temp.status(public.admin_publish_post(gen_random_uuid(), now())) = 'not_found'
    and pg_temp.status(public.admin_unpublish_post(gen_random_uuid(), now())) = 'not_found'
    and pg_temp.status(public.admin_delete_post(gen_random_uuid())) = 'not_found',
    'a post that doesn''t exist is not_found on every write');

  -- invalid: each limit
  v_cover := 'posts/' || v_post || '/' || gen_random_uuid() || '.webp';
  perform pg_temp.check(
    (select bool_and(pg_temp.status(r) = 'invalid') from (values
      (public.admin_save_post(v_post, v_version, repeat('t', 121), 'first-post', 'd', 'b', null, null)),
      (public.admin_save_post(v_post, v_version, 'T', 'First-Post', 'd', 'b', null, null)),
      (public.admin_save_post(v_post, v_version, 'T', 'first--post', 'd', 'b', null, null)),
      (public.admin_save_post(v_post, v_version, 'T', '-first', 'd', 'b', null, null)),
      (public.admin_save_post(v_post, v_version, 'T', 'first post', 'd', 'b', null, null)),
      (public.admin_save_post(v_post, v_version, 'T', repeat('s', 81), 'd', 'b', null, null)),
      (public.admin_save_post(v_post, v_version, 'T', 'first-post', repeat('d', 201), 'b', null, null)),
      (public.admin_save_post(v_post, v_version, 'T', 'first-post', 'd', repeat('b', 100001), null, null)),
      (public.admin_save_post(v_post, v_version, 'T', 'first-post', 'd', 'b', v_cover, repeat('a', 201))),
      (public.admin_save_post(v_post, v_version, 'T', 'first-post', 'd', 'b',
        'https://example.test/a.webp', 'Alt')),
      (public.admin_save_post(v_post, v_version, 'T', 'first-post', 'd', 'b',
        'site/group/' || gen_random_uuid() || '.webp', 'Alt')),
      (public.admin_save_post(v_post, v_version, 'T', 'first-post', 'd', 'b',
        'posts/' || v_empty || '/' || gen_random_uuid() || '.webp', 'Alt')),
      (public.admin_save_post(null, null, 'T', 'with-cover', 'd', 'b', v_cover, 'Alt'))
    ) t(r)),
    'a broken limit, slug or cover path is invalid');
  perform pg_temp.check((pg_temp.get(v_post)).updated_at = v_version,
    'a refused save leaves the version alone');
  perform pg_temp.check(
    pg_temp.status(public.admin_save_post(v_post, v_version, repeat('t', 120), repeat('s', 80),
      repeat('d', 200), repeat('b', 100000), v_cover, repeat('a', 200))) = 'saved',
    'text at each limit is saved');
  v_version := (pg_temp.get(v_post)).updated_at;
  perform pg_temp.check(v_version > v_first_version, 'a save moves the version on');

  -- slug_taken
  perform pg_temp.check(
    pg_temp.status(public.admin_save_post(null, null, 'Copy', repeat('s', 80), '', '', null, null)) = 'slug_taken'
    and pg_temp.status(public.admin_save_post(v_empty, (pg_temp.get(v_empty)).updated_at,
      'Copy', repeat('s', 80), '', '', null, null)) = 'slug_taken',
    'a slug another post has is slug_taken, on create and on save');

  -- A draft's slug is free to change.
  v_result := public.admin_save_post(v_post, v_version, 'First post', 'first-post', 'About it',
                                     'Hello', v_cover, null);
  perform pg_temp.check(pg_temp.status(v_result) = 'saved', 'a draft keeps a cover without a description');
  v_version := pg_temp.version(v_result);

  -- incomplete: each missing part
  perform pg_temp.check(
    pg_temp.status(public.admin_publish_post(v_post, v_version)) = 'incomplete',
    'a cover without a description can''t be published');
  perform pg_temp.check(
    pg_temp.status(public.admin_publish_post(v_empty, (pg_temp.get(v_empty)).updated_at)) = 'incomplete',
    'an empty draft can''t be published');
  perform pg_temp.check(
    (select bool_and(pg_temp.status(public.admin_publish_post(v_second, pg_temp.version(r))) = 'incomplete')
       from (values
         (public.admin_save_post(v_second, (pg_temp.get(v_second)).updated_at,
            ' ', 'second', 'd', 'b', null, null))) t(r)),
    'a post without a title can''t be published');
  perform pg_temp.check(
    pg_temp.status(public.admin_publish_post(v_second, pg_temp.version(
      public.admin_save_post(v_second, (pg_temp.get(v_second)).updated_at,
        'T', '', 'd', 'b', null, null)))) = 'incomplete',
    'a post without a slug can''t be published');
  perform pg_temp.check(
    pg_temp.status(public.admin_publish_post(v_second, pg_temp.version(
      public.admin_save_post(v_second, (pg_temp.get(v_second)).updated_at,
        'T', 'second', '', 'b', null, null)))) = 'incomplete',
    'a post without a description can''t be published');
  perform pg_temp.check(
    pg_temp.status(public.admin_publish_post(v_second, pg_temp.version(
      public.admin_save_post(v_second, (pg_temp.get(v_second)).updated_at,
        'T', 'second', 'd', E' \n ', null, null)))) = 'incomplete',
    'a post without a body can''t be published');
  perform pg_temp.check(
    (pg_temp.get(v_second)).status = 'draft' and (pg_temp.get(v_second)).published_at is null
    and pg_temp.live_slugs() = '{}',
    'a refused publish leaves a draft');

  -- published
  v_result := public.admin_save_post(v_post, v_version, 'First post', 'first-post', 'About it',
                                     'Hello', v_cover, 'Players on court');
  v_version := pg_temp.version(v_result);
  v_result := public.admin_publish_post(v_post, v_version);
  perform pg_temp.check(
    pg_temp.status(v_result) = 'published' and pg_temp.version(v_result) > v_version,
    'a complete draft is published, at a new version');
  v_version := pg_temp.version(v_result);
  v_row := pg_temp.get(v_post);
  v_published_at := v_row.published_at;
  perform pg_temp.check(v_row.status = 'published' and v_published_at is not null,
    'publishing sets published_at');
  perform pg_temp.check(pg_temp.live_slugs() = array['first-post'], 'only the published post is public');
  v_result := public.admin_publish_post(v_post, v_version);
  perform pg_temp.check(
    pg_temp.status(v_result) = 'published' and pg_temp.version(v_result) = v_version,
    'publishing a live post changes nothing');

  -- Editing a live post (D-11), by another admin.
  perform pg_temp.act(v_other, true);
  v_result := public.admin_save_post(v_post, v_version, 'First post, edited', 'first-post',
                                     'About it', 'Hello again', v_cover, 'Players on court');
  perform pg_temp.check(pg_temp.status(v_result) = 'saved', 'another admin edits a live post');
  perform pg_temp.check(
    (select title = 'First post, edited' and body = 'Hello again' and updated_at = pg_temp.version(v_result)
       from public.public_posts where slug = 'first-post'),
    'a save changes the live post');
  perform pg_temp.check((pg_temp.get(v_post)).updated_by = v_other
                        and (pg_temp.get(v_post)).created_by = v_admin,
    'the post records who saved it last');
  perform pg_temp.act(v_admin, true);
  perform pg_temp.check(
    pg_temp.status(public.admin_save_post(v_post, v_version, 'Mine', 'first-post', 'About it',
      'Overwrite', v_cover, 'Players on court')) = 'stale',
    'a save over another admin''s newer save is stale');
  v_version := pg_temp.version(v_result);

  perform pg_temp.check(
    pg_temp.status(public.admin_save_post(v_post, v_version, 'First post', 'renamed', 'About it',
      'Hello', v_cover, 'Players on court')) = 'slug_locked'
    and pg_temp.status(public.admin_save_post(v_post, v_version, 'First post', '', 'About it',
      'Hello', v_cover, 'Players on court')) = 'slug_locked',
    'a published post''s slug can''t change or be cleared');
  perform pg_temp.check(
    (select bool_and(pg_temp.status(r) = 'incomplete') from (values
      (public.admin_save_post(v_post, v_version, '', 'first-post', 'About it', 'Hello', v_cover, 'Alt')),
      (public.admin_save_post(v_post, v_version, 'T', 'first-post', '', 'Hello', v_cover, 'Alt')),
      (public.admin_save_post(v_post, v_version, 'T', 'first-post', 'About it', '', v_cover, 'Alt')),
      (public.admin_save_post(v_post, v_version, 'T', 'first-post', 'About it', 'Hello', v_cover, ' '))
    ) t(r)),
    'a save that would empty a live post is incomplete');
  perform pg_temp.check(
    pg_temp.status(public.admin_save_post(v_post, v_version, repeat('t', 121), 'first-post',
      'About it', 'Hello', v_cover, 'Alt')) = 'invalid',
    'a live post keeps the limits');
  perform pg_temp.check(
    (select title = 'First post, edited' from public.public_posts where slug = 'first-post'),
    'refused saves leave the live post as it was');

  -- Deleting a live post is refused.
  perform pg_temp.check(
    pg_temp.status(public.admin_delete_post(v_post)) = 'published'
    and pg_temp.live_slugs() = array['first-post'],
    'a live post is not deleted');

  -- unpublished, then published again
  v_result := public.admin_unpublish_post(v_post, v_version);
  perform pg_temp.check(
    pg_temp.status(v_result) = 'unpublished' and pg_temp.version(v_result) > v_version,
    'a live post is unpublished, at a new version');
  v_version := pg_temp.version(v_result);
  v_row := pg_temp.get(v_post);
  perform pg_temp.check(v_row.status = 'draft' and v_row.published_at = v_published_at,
    'an unpublished post is a draft that keeps published_at');
  perform pg_temp.check(pg_temp.live_slugs() = '{}', 'an unpublished post is not public');
  v_result := public.admin_unpublish_post(v_post, v_version);
  perform pg_temp.check(
    pg_temp.status(v_result) = 'unpublished' and pg_temp.version(v_result) = v_version,
    'unpublishing a draft changes nothing');
  perform pg_temp.check(
    pg_temp.status(public.admin_save_post(v_post, v_version, 'First post', 'renamed', 'About it',
      'Hello', v_cover, 'Alt')) = 'slug_locked',
    'the slug stays fixed after unpublishing');
  v_result := public.admin_save_post(v_post, v_version, '', 'first-post', '', '', null, null);
  perform pg_temp.check(pg_temp.status(v_result) = 'saved',
    'the editor carries the unpublish version into its next save, and a draft can be emptied');
  perform pg_temp.check(
    pg_temp.status(public.admin_publish_post(v_post, pg_temp.version(v_result))) = 'incomplete',
    'an emptied post can''t be published again');
  v_result := public.admin_save_post(v_post, pg_temp.version(v_result), 'First post', 'first-post',
                                     'About it', 'Hello', null, null);
  v_result := public.admin_publish_post(v_post, pg_temp.version(v_result));
  v_version := pg_temp.version(v_result);
  perform pg_temp.check(
    pg_temp.status(v_result) = 'published'
    and (pg_temp.get(v_post)).published_at = v_published_at
    and pg_temp.live_slugs() = array['first-post'],
    'publishing again keeps the first published_at');

  -- deleted: a draft, and an unpublished post
  perform pg_temp.check(pg_temp.status(public.admin_delete_post(v_empty)) = 'deleted',
    'a draft is deleted');
  perform pg_temp.check((pg_temp.get(v_empty)).id is null, 'a deleted draft is gone');
  v_result := public.admin_save_post(v_second, (pg_temp.get(v_second)).updated_at,
                                     'Second', 'second', 'd', 'b', null, null);
  v_result := public.admin_publish_post(v_second, pg_temp.version(v_result));
  perform pg_temp.check(pg_temp.live_slugs() = array['first-post', 'second'], 'two posts are live');
  v_result := public.admin_unpublish_post(v_second, pg_temp.version(v_result));
  perform pg_temp.check(
    pg_temp.status(public.admin_delete_post(v_second)) = 'deleted'
    and pg_temp.live_slugs() = array['first-post'],
    'an unpublished post is deleted');
  perform pg_temp.check(
    pg_temp.status(public.admin_save_post(null, null, 'Second again', 'second', '', '', null, null)) = 'saved',
    'a deleted post frees its slug');

  perform set_config('test.live_post', v_post::text, true);
  perform set_config('test.live_version', v_version::text, true);
end $$;

-- ── What is left: one live post, one draft, one unpublished, one not yet due ─

select pg_temp.act((select id from ids where key = 'admin'), true);
insert into ids
  select 'unpublished', (public.admin_save_post(null, null, 'Taken down', 'taken-down',
                                                'Was live', 'Secret again', null, null) ->> 'id')::uuid;
select pg_temp.check(
  pg_temp.status(public.admin_unpublish_post(
    (select id from ids where key = 'unpublished'),
    pg_temp.version(public.admin_publish_post(
      (select id from ids where key = 'unpublished'),
      (pg_temp.get((select id from ids where key = 'unpublished'))).updated_at)))) = 'unpublished',
  'a post is published and taken down again');

-- No function sets a future date; the view still holds one back.
insert into public.posts (slug, title, description, body, status, published_at, created_by, updated_by)
  select 'not-yet', 'Not yet', 'Later', 'Soon', 'published', now() + interval '1 day', id, id
    from ids where key = 'admin';

do $$
begin
  insert into public.posts (slug, title, description, body, status, created_by, updated_by)
    select 'no-date', 'No date', 'd', 'b', 'published', id, id from ids where key = 'admin';
  raise exception 'FAIL: a published post was stored without published_at';
exception when check_violation then
  raise notice 'ok: a published post needs published_at';
end $$;

do $$
begin
  insert into public.posts (title, status, published_at, created_by, updated_by)
    select 'Half', 'published', now(), id, id from ids where key = 'admin';
  raise exception 'FAIL: an incomplete post was stored as published';
exception when check_violation then
  raise notice 'ok: the table refuses an incomplete published post';
end $$;

select pg_temp.check(
  (select count(*) = 4 from public.posts) and pg_temp.live_slugs() = array['first-post'],
  'of four posts, only the live one is in public_posts');

-- ── Member and signed-out visitor: published posts through the view only ───

create function pg_temp.refused(input_sql text) returns boolean
language plpgsql as $$
begin
  execute input_sql;
  return false;
exception when insufficient_privilege then
  return true;
end $$;

create function pg_temp.check_reader(input_who text) returns void
language plpgsql as $$
declare
  v_post text := quote_literal(current_setting('test.live_post'));
  v_version text := quote_literal(current_setting('test.live_version'));
begin
  perform pg_temp.check(
    (select array_agg(slug) = array['first-post'] and bool_and(body = 'Hello')
       from public.public_posts),
    input_who || ' reads the published post, and only that, through public_posts');
  perform pg_temp.check(
    pg_temp.refused('select 1 from public.posts')
    and pg_temp.refused('select id from public.posts where status = ''draft''')
    and pg_temp.refused('select count(*) from public.posts'),
    input_who || ' can''t read the posts table');
  perform pg_temp.check(
    pg_temp.refused('insert into public.posts (title, created_by, updated_by) select ''x'', id, id from public.players limit 1')
    and pg_temp.refused('update public.posts set status = ''published''')
    and pg_temp.refused('delete from public.posts')
    and pg_temp.refused('update public.public_posts set title = ''x''')
    and pg_temp.refused('delete from public.public_posts'),
    input_who || ' can''t write posts, by the table or the view');
  perform pg_temp.check(
    pg_temp.refused('select * from public.admin_list_posts()')
    and pg_temp.refused('select * from public.admin_get_post(' || v_post || ')')
    and pg_temp.refused('select public.admin_save_post(null, null, ''x'', ''x'', ''x'', ''x'', null, null)')
    and pg_temp.refused('select public.admin_save_post(' || v_post || ', ' || v_version
                        || ', ''x'', ''first-post'', ''x'', ''x'', null, null)')
    and pg_temp.refused('select public.admin_publish_post(' || v_post || ', ' || v_version || ')')
    and pg_temp.refused('select public.admin_unpublish_post(' || v_post || ', ' || v_version || ')')
    and pg_temp.refused('select public.admin_delete_post(' || v_post || ')'),
    input_who || ' is refused by every post function');
end $$;

select pg_temp.act((select id from ids where key = 'member'));
set local role authenticated;
select pg_temp.check_reader('a member');
reset role;

select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select pg_temp.check_reader('a signed-out visitor');
reset role;

select pg_temp.check(
  (select count(*) = 4 from public.posts)
  and (select status = 'published' and title = 'First post' from public.posts where slug = 'first-post'),
  'nothing a member or visitor tried changed a post');

rollback;
