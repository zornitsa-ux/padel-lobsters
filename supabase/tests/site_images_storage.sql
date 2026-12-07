-- ============================================================================
-- The `site-images` bucket (20261211120000, growth G10a, public-site C-6).
-- Public bucket, WebP only, at most 2 MB. Admins upload, see and delete;
-- members and signed-out visitors write nothing. Guests read the photo slots
-- from settings.
--
-- Invented players only. One transaction, rolled back.
--
--   cat supabase/tests/_helpers.sql supabase/tests/site_images_storage.sql | docker exec -i \
--     supabase_db_padel-lobsters psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q
-- ============================================================================

begin;

-- What the Storage API sets before its own deletes.
set local storage.allow_delete_query = 'true';

select pg_temp.check(
  (select public and file_size_limit = 2097152 and allowed_mime_types = array['image/webp']
     from storage.buckets where id = 'site-images'),
  'the bucket is public, WebP only, at most 2 MB');

create temp table ids(key text primary key, id uuid);
grant select on ids to authenticated;
insert into ids values
  ('admin', pg_temp.player('Sia Admin', 'admin')),
  ('member', pg_temp.player('Mo Member'));

create temp view site_names with (security_invoker = true) as
  select name from storage.objects where bucket_id = 'site-images';
grant select on site_names to authenticated, anon;

-- ── Admin: upload with RETURNING, as Storage does, for both path shapes ────

select pg_temp.act((select id from ids where key = 'admin'), true);
set local role authenticated;
with up as (
  insert into storage.objects (bucket_id, name) values
    ('site-images', 'site/group/11111111-1111-4111-8111-111111111111-800.webp'),
    ('site-images', 'site/group/11111111-1111-4111-8111-111111111111-1600.webp'),
    ('site-images', 'posts/7/22222222-2222-4222-8222-222222222222.webp')
  returning name)
select pg_temp.check((select count(*) = 3 from up), 'an admin uploads site and post images');
select pg_temp.check((select count(*) = 3 from site_names), 'an admin sees the files');
reset role;

-- ── Member: no upload, no listing, no delete ───────────────────────────────

do $$
begin
  perform pg_temp.act((select id from ids where key = 'member'));
  set local role authenticated;
  insert into storage.objects (bucket_id, name) values ('site-images', 'site/group/member.webp');
  raise exception 'FAIL: a member uploaded a site image';
exception when insufficient_privilege then
  raise notice 'ok: a member can''t upload a site image';
end $$;

select pg_temp.act((select id from ids where key = 'member'));
set local role authenticated;
select pg_temp.check((select count(*) = 0 from site_names), 'a member can''t list the files');
with gone as (
  delete from storage.objects where bucket_id = 'site-images' returning name)
select pg_temp.check((select count(*) = 0 from gone), 'a member can''t delete a site image');
reset role;

-- ── Signed out: no upload, no listing ──────────────────────────────────────

do $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  set local role anon;
  insert into storage.objects (bucket_id, name) values ('site-images', 'site/group/anon.webp');
  raise exception 'FAIL: a signed-out visitor uploaded a site image';
exception when insufficient_privilege then
  raise notice 'ok: a signed-out visitor can''t upload a site image';
end $$;

select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select pg_temp.check((select count(*) = 0 from site_names),
  'a signed-out visitor can''t list the files');
reset role;

-- ── Admin: delete ──────────────────────────────────────────────────────────

select pg_temp.act((select id from ids where key = 'admin'), true);
set local role authenticated;
with gone as (
  delete from storage.objects where bucket_id = 'site-images' and name like 'site/group/%'
  returning name)
select pg_temp.check((select count(*) = 2 from gone), 'an admin deletes a slot''s files');
reset role;

-- ── Settings: admins write the slots, guests read them, members don't write ─

insert into public.settings (id) values (1) on conflict (id) do nothing;

select pg_temp.act((select id from ids where key = 'admin'), true);
set local role authenticated;
update public.settings
   set site_photos = '{"group": {"small": "site/group/a-800.webp", "large": "site/group/a-1600.webp",
                                  "alt": "Players on court", "width": 1600, "height": 1067}}'
 where id = 1;
reset role;

select pg_temp.act((select id from ids where key = 'member'));
set local role authenticated;
with changed as (
  update public.settings set site_photos = '{}' where id = 1 returning id)
select pg_temp.check((select count(*) = 0 from changed), 'a member can''t change the photo slots');
reset role;

select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select pg_temp.check(
  (select site_photos -> 'group' ->> 'alt' = 'Players on court' from public.settings where id = 1),
  'a signed-out visitor reads the photo slots');
reset role;

do $$
begin
  update public.settings set site_photos = '[]' where id = 1;
  raise exception 'FAIL: site_photos took a non-object';
exception when check_violation then
  raise notice 'ok: site_photos must be an object';
end $$;

rollback;
