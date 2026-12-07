const FETCH_TIMEOUT_MS = 2500

/**
 * Rows from the public API with the public key, as a signed-out visitor reads
 * them (CONTRACTS C-2). Throws on a failed or slow read.
 */
export async function readPublicRows({
  supabaseUrl,
  anonKey,
  query,
}: {
  supabaseUrl: string
  anonKey: string
  /** Table and query string, e.g. `tournaments?select=id&limit=1`. */
  query: string
}): Promise<unknown> {
  if (!supabaseUrl || !anonKey) throw new Error('public read: no Supabase settings')
  const res = await fetch(`${supabaseUrl}/rest/v1/${query}`, {
    headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` },
    // A crawler gives up after a few seconds; fall back before it does.
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  })
  if (!res.ok) throw new Error(`public read failed: ${res.status}`)
  return res.json()
}
