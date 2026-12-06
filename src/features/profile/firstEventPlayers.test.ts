import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mockSupabase } from '../../test/mockSupabase'

const h = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('../../supabase', () => mockSupabase({ rpc: h.rpc }))

import { fetchFirstEventPlayers, firstEventPlayers } from './firstEventPlayers'

beforeEach(() => h.rpc.mockReset())

describe('fetchFirstEventPlayers', () => {
  it('returns the rows', async () => {
    h.rpc.mockResolvedValue({ data: [{ player_id: 'p1', tournament_id: 'e1' }], error: null })
    expect(await fetchFirstEventPlayers()).toEqual([{ player_id: 'p1', tournament_id: 'e1' }])
    expect(h.rpc).toHaveBeenCalledWith('first_event_players')
  })

  it('reads a missing function (before the release) as no first-timers', async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'not found' } })
    expect(await fetchFirstEventPlayers()).toEqual([])
  })

  it('throws any other error', async () => {
    const error = { code: '42501', message: 'denied' }
    h.rpc.mockResolvedValue({ data: null, error })
    await expect(fetchFirstEventPlayers()).rejects.toBe(error)
  })
})

describe('firstEventPlayers', () => {
  const marker = firstEventPlayers({
    rows: [
      { player_id: 'p1', tournament_id: 'e1' },
      { player_id: 'p1', tournament_id: 'e2' },
    ],
  })

  it('knows a first-timer, and the events they are new at', () => {
    expect(marker.isFirstTimer('p1')).toBe(true)
    expect(marker.isFirstTimer('p2')).toBe(false)
    expect(marker.isFirstTimer(null)).toBe(false)
    expect(marker.isNewAt({ playerId: 'p1', tournamentId: 'e2' })).toBe(true)
    expect(marker.isNewAt({ playerId: 'p1', tournamentId: 'e3' })).toBe(false)
    expect(marker.isNewAt({ playerId: 'p1', tournamentId: undefined })).toBe(false)
    expect(marker.eventIds('p1')).toEqual(['e1', 'e2'])
  })
})
