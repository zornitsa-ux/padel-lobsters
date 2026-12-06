import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

const FETCH_TIMEOUT_MS = 2500

// The built app shell (`dist/app.html`), which the event page is drawn into.
// It ships with the function (`includeFiles` in vercel.json); if it didn't, the
// deployment's own copy is fetched.
async function readAppShell({ origin }: { origin: string }): Promise<string | null> {
  try {
    return await readFile(join(process.cwd(), 'dist', 'app.html'), 'utf8')
  } catch {
    // Not bundled: fetch it below.
  }
  try {
    const res = await fetch(`${origin}/app.html`, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) })
    return res.ok ? await res.text() : null
  } catch {
    return null
  }
}

let cached: Promise<string | null> | undefined

/** Read once per instance. A failed read isn't kept, so the next request tries again. */
export function loadAppShell({ origin }: { origin: string }): Promise<string | null> {
  cached ??= readAppShell({ origin }).then((shell) => {
    if (!shell) cached = undefined
    return shell
  })
  return cached
}
