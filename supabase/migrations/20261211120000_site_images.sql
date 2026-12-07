-- ============================================================================
-- Site photos (growth G10a) and the shared `site-images` bucket
-- (docs/public-site CONTRACTS C-6). The blog (BL1) reuses the bucket as is.
--
-- Public bucket: anyone reads a file by its URL through the CDN, which needs
-- no policy. Admins upload and delete. Storage writes with RETURNING and
-- deletes only rows the caller can select, so admins get a SELECT policy too
-- (see 20261124170000). No UPDATE policy: every upload has a new name.
--
-- The bucket itself refuses anything but WebP and anything over 2 MB.
-- ============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('site-images', 'site-images', true, 2097152, array['image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "Admin read site image" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'site-images'
    and (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );

create policy "Admin upload site image" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'site-images'
    and (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );

create policy "Admin delete site image" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'site-images'
    and (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );

-- One entry per slot: { "<slot>": { small, large, alt, width, height } }, where
-- small and large are paths in the bucket. Admins write it through
-- settings_admin_write. The public site reads it signed out, so anon gets the
-- column (allowlist: supabase/tests/anon_read_lockdown.sql).
alter table public.settings
  add column if not exists site_photos jsonb not null default '{}'::jsonb
  constraint settings_site_photos_is_object check (jsonb_typeof(site_photos) = 'object');

grant select (site_photos) on public.settings to anon;
