-- UA2 (docs/usage-analytics): invite link to the WhatsApp feedback group, opened from Account.
-- Members read settings through the authenticated table grant and admins write it through
-- settings_admin_write. Anon has column grants only (anon_read_lockdown), so this column stays
-- members-only: the link is kept from crawlers like the group link.
alter table public.settings
  add column if not exists feedback_link text not null default '';
