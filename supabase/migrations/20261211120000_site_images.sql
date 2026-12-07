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

-- One slot at a time, in one statement each, so two admins (or one admin
-- saving two slots) can't overwrite each other's entry. Security invoker:
-- settings_admin_write decides who may write. A null photo empties the slot.
-- Returns the entry it replaced, so the caller can delete its files.
create function public.set_site_photo(input_slot text, input_photo jsonb)
returns jsonb
language plpgsql
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_previous jsonb;
begin
  if input_slot !~ '^[a-z0-9-]{1,40}$' then
    raise exception 'unknown photo slot' using errcode = '22023';
  end if;
  insert into public.settings (id) values (1) on conflict (id) do nothing;
  select site_photos -> input_slot into v_previous
    from public.settings where id = 1 for update;
  update public.settings
     set site_photos = case
           when input_photo is null then site_photos - input_slot
           else site_photos || jsonb_build_object(input_slot, input_photo)
         end
   where id = 1;
  if not found then
    raise exception 'only admins change site photos' using errcode = '42501';
  end if;
  return v_previous;
end
$function$;

-- Changes the description only, on whichever photo the slot holds now.
-- False when the slot is empty.
create function public.set_site_photo_alt(input_slot text, input_alt text)
returns boolean
language plpgsql
set search_path to 'pg_catalog', 'public'
as $function$
begin
  update public.settings
     set site_photos = jsonb_set(site_photos, array[input_slot, 'alt'], to_jsonb(input_alt))
   where id = 1 and site_photos ? input_slot;
  return found;
end
$function$;

revoke all on function public.set_site_photo(text, jsonb) from public, anon, authenticated;
revoke all on function public.set_site_photo_alt(text, text) from public, anon, authenticated;
grant execute on function public.set_site_photo(text, jsonb) to authenticated;
grant execute on function public.set_site_photo_alt(text, text) to authenticated;
