import { afterEach, describe, expect, it } from 'vitest'
import type { Session } from '@supabase/supabase-js'
import { setAuthSnapshot } from '../../lib/authSnapshot'
import { beforeSend } from './pageView'

const origin = 'https://padelobsters.nl'
const me = '0b0c4a1e-1111-4222-8333-944455556666'
const session = { user: { id: me } } as Session
const send = (path: string) => beforeSend({ type: 'pageview', url: origin + path })?.url ?? null

afterEach(() => setAuthSnapshot({ session: null }))

describe('beforeSend', () => {
  it('sorts the view sent in the same tick as the sign-in as a member view', () => {
    setAuthSnapshot({ session })
    expect(send('/events/42/info')).toBe(`${origin}/m/events/:id/info`)
    expect(send(`/community/${me}`)).toBe(`${origin}/m/community/me`)
  })

  it('sorts the view after signing out as a funnel view again', () => {
    setAuthSnapshot({ session })
    setAuthSnapshot({ session: null })
    expect(send('/events/42/info')).toBe(`${origin}/events/42/info`)
    expect(send('/community')).toBeNull()
  })
})
