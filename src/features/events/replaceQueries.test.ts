import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mockSupabase } from '../../test/mockSupabase'

const { mockRpc } = vi.hoisted(() => ({ mockRpc: vi.fn() }))
vi.mock('../../supabase', () => mockSupabase({ rpc: mockRpc }))

import { replacePlayer } from './replaceQueries'

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('replacePlayer (C-8)', () => {
  it('sends only the member or the guest name, and reads the row', async () => {
    mockRpc.mockResolvedValue({
      data: [{ status: 'replaced', in_player_id: 'g1', replaced_matches: 2, no_show: true }],
      error: null,
    })
    const result = await replacePlayer({ tournamentId: 't1', outPlayerId: 'p1', guestName: 'Sam' })

    expect(mockRpc).toHaveBeenCalledWith('admin_replace_player', {
      input_tournament_id: 't1',
      input_out_player_id: 'p1',
      input_guest_name: 'Sam',
    })
    expect(result).toEqual({
      status: 'replaced',
      inPlayerId: 'g1',
      replacedMatches: 2,
      noShow: true,
    })
  })

  it.each(['schedule_changed', 'player_twice_in_round'])(
    'reads the raised %s as a status',
    async (code) => {
      mockRpc.mockResolvedValue({ data: null, error: { message: code } })
      const result = await replacePlayer({
        tournamentId: 't1',
        outPlayerId: 'p1',
        inPlayerId: 'p9',
      })
      expect(result.status).toBe(code)
    },
  )

  it('reports any other error as error', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: 'boom' } })
    const result = await replacePlayer({ tournamentId: 't1', outPlayerId: 'p1', inPlayerId: 'p9' })
    expect(result.status).toBe('error')
  })
})
