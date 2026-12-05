import { supabase } from '../../supabase'
import { settingsRowSchema, type Settings } from './settingsSchemas'
import type { LobsterWayCategory } from '../../data/lobsterWayContent'

function normaliseSettings(row: ReturnType<typeof settingsRowSchema.parse>): Settings {
  return {
    ...row,
    whatsappLink: row.whatsapp_link ?? '',
    feedbackLink: row.feedback_link ?? '',
    groupName: row.group_name ?? 'Padel Lobsters',
    padelTips: row.padel_tips ?? null,
    lobsterWayContent: (row.lobster_way_content as LobsterWayCategory[] | null) ?? null,
  }
}

// Signed-out visitors may read only these (anon column grant). The WhatsApp
// link comes from fetchGroupLink, on tap, so crawlers don't find it. The feedback group's
// link (UA2) is members only.
const GUEST_COLUMNS = 'id, group_name, padel_tips'
const MEMBER_COLUMNS =
  'id, whatsapp_link, feedback_link, group_name, padel_tips, lobster_way_content'

export async function fetchSettings({ signedIn }: { signedIn: boolean }): Promise<Settings | null> {
  const { data, error } = await supabase
    .from('settings')
    .select(signedIn ? MEMBER_COLUMNS : GUEST_COLUMNS)
    .eq('id', 1)
    .single()
  if (error) throw error
  if (!data) return null
  return normaliseSettings(settingsRowSchema.parse(data))
}

// Errors are NOT swallowed here — callers must handle them (and roll
// back optimistic UI if needed) so we never end up showing a save that
// didn't actually persist. The old "silent failure" behaviour was the
// root cause of the Tip of the Day "it came back" bug.
export async function saveSettings({
  whatsappLink,
  feedbackLink,
  groupName,
  padelTips,
  lobsterWayContent,
}: {
  whatsappLink?: string
  feedbackLink?: string
  groupName?: string
  padelTips?: string[] | null
  lobsterWayContent?: LobsterWayCategory[] | null
}): Promise<void> {
  // Only the columns passed are written, so saving one field can't reset another.
  const payload: Record<string, unknown> = { id: 1 }
  if (whatsappLink !== undefined) payload.whatsapp_link = whatsappLink
  if (feedbackLink !== undefined) payload.feedback_link = feedbackLink
  if (groupName !== undefined) payload.group_name = groupName
  if (padelTips !== undefined) payload.padel_tips = padelTips
  if (lobsterWayContent !== undefined) payload.lobster_way_content = lobsterWayContent
  const { error } = await supabase.from('settings').upsert(payload)
  if (error) {
    console.error('saveSettings error:', error)
    throw error
  }
}

export async function fetchGroupLink(): Promise<string | null> {
  const { data, error } = await supabase.rpc('get_group_link')
  if (error) throw error
  return data || null
}
