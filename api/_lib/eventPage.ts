import { z } from 'zod'
import {
  PUBLIC_EVENT_COLUMNS,
  type PublicEvent,
} from '../../src/features/events/public/publicEventHelpers.js'
import { tournamentRowSchema } from '../../src/features/events/tournamentSchemas.js'
import { normaliseTournaments } from '../../src/lib/normalise.js'
import { MEMBER_STYLE, SERVER_CONTENT_ID, memberClassScript } from '../../src/site/headScripts.js'

// The event page served to everyone on /events/:id and /events/:id/info
// (public-site D-3): the app shell with the event drawn inside `#root`.

const FETCH_TIMEOUT_MS = 2500

export type EventLookup =
  | { status: 'found'; event: PublicEvent }
  | { status: 'missing' }
  | { status: 'failed' }

const countRowsSchema = z.array(z.object({ registered_count: z.number().nullable() }))

/** The facts and the player count a signed-out visitor may read (CONTRACTS C-2). */
export async function lookupPublicEvent({
  supabaseUrl,
  anonKey,
  id,
}: {
  supabaseUrl: string
  anonKey: string
  id: string
}): Promise<EventLookup> {
  if (!supabaseUrl || !anonKey) return { status: 'failed' }
  const read = async (query: string): Promise<unknown> => {
    const res = await fetch(`${supabaseUrl}/rest/v1/${query}&limit=1`, {
      headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` },
      // A crawler gives up after a few seconds; fall back before it does.
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    })
    if (!res.ok) throw new Error(`event read failed: ${res.status}`)
    return res.json()
  }
  try {
    const [events, counts] = await Promise.all([
      read(`tournaments?select=${PUBLIC_EVENT_COLUMNS}&id=eq.${id}`),
      read(`public_tournament_registration_counts?select=registered_count&tournament_id=eq.${id}`),
    ])
    const [event] = normaliseTournaments(z.array(tournamentRowSchema).parse(events))
    if (!event) return { status: 'missing' }
    const registeredCount = countRowsSchema.parse(counts)[0]?.registered_count ?? 0
    return { status: 'found', event: { ...event, registeredCount } }
  } catch {
    return { status: 'failed' }
  }
}

const SITE_TAGS =
  /[ \t]*(?:<title>[^<]*<\/title>|<meta\s+(?:name|property)="(?:description|og:[^"]*|twitter:[^"]*)"[^>]*>)\n?/g
const ROOT = '<div id="root"></div>'
const HEAD_END = '</head>'

/** The shell with tags added to its `<head>`. Null when the shell has no `<head>`. */
const withHead = ({ shell, tags }: { shell: string; tags: string }): string | null =>
  shell.includes(HEAD_END) ? shell.replace(HEAD_END, () => `${tags}\n${HEAD_END}`) : null

/** An unknown event: the plain app, which sends the visitor to the events list. */
export const renderMissingPage = ({ shell }: { shell: string }): string =>
  withHead({ shell, tags: '<meta name="robots" content="noindex" />' }) ?? shell

/**
 * The event's own tags in place of the site-wide ones, and its content inside
 * `#root`, hidden from members. Null when the shell isn't the one expected.
 */
export function renderEventDocument({
  shell,
  head,
  body,
}: {
  shell: string
  head: string
  body: string
}): string | null {
  if (!shell.includes(ROOT)) return null
  const tags = [
    `<script>${memberClassScript()}</script>`,
    `<style>${MEMBER_STYLE}</style>`,
    head,
  ].join('\n')
  return (
    withHead({ shell: shell.replace(SITE_TAGS, ''), tags })?.replace(
      ROOT,
      () => `<div id="root"><div id="${SERVER_CONTENT_ID}">${body}</div></div>`,
    ) ?? null
  )
}
