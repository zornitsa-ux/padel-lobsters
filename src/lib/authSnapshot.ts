import type { Session } from '@supabase/supabase-js'

export interface AuthSnapshot {
  signedIn: boolean
  userId: string | null
}

let current: AuthSnapshot = { signedIn: false, userId: null }

/**
 * Written by useAuth inside the auth callback itself, so a reader outside React (the analytics
 * `beforeSend`) sees a sign-in or sign-out in the same tick, before React re-renders.
 */
export function setAuthSnapshot({ session }: { session: Session | null }) {
  current = { signedIn: Boolean(session), userId: session?.user?.id ?? null }
}

export const getAuthSnapshot = (): AuthSnapshot => current
