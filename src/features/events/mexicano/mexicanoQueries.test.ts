import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mockSupabase } from '../../../test/mockSupabase'

const { mockRpc } = vi.hoisted(() => ({ mockRpc: vi.fn() }))
vi.mock('../../../supabase', () => mockSupabase({ rpc: mockRpc }))

import { SAVE_ROUND_MESSAGES, saveMexicanoRound } from './mexicanoQueries'
import type { MexicanoDraw } from './drawRound'

const draw: MexicanoDraw = {
  round: 1,
  seed: 3,
  inPlayerIds: ['a', 'b', 'c', 'd'],
  sitters: [],
  courts: [{ court: '1', team1: ['a', 'd'], team2: ['b', 'c'] }],
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('saveMexicanoRound', () => {
  it('sends the draw to admin_save_mexicano_round', async () => {
    mockRpc.mockResolvedValue({ data: [{ status: 'saved', round: 1 }], error: null })
    await saveMexicanoRound({ tournamentId: 't1', draw })
    expect(mockRpc).toHaveBeenCalledWith('admin_save_mexicano_round', {
      input_tournament_id: 't1',
      input_draw: draw,
    })
  })

  it.each(['wrong_round', 'round_unscored', 'invalid_draw', 'not_locked'] as const)(
    'throws the message for %s',
    async (status) => {
      mockRpc.mockResolvedValue({ data: [{ status, round: null }], error: null })
      await expect(saveMexicanoRound({ tournamentId: 't1', draw })).rejects.toMatchObject({
        status,
        message: SAVE_ROUND_MESSAGES[status],
      })
    },
  )

  it('reads a commit-time player_twice_in_round as that refusal', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: 'player_twice_in_round' } })
    await expect(saveMexicanoRound({ tournamentId: 't1', draw })).rejects.toMatchObject({
      status: 'player_twice_in_round',
    })
  })

  it('falls back to the generic message', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: 'network' } })
    await expect(saveMexicanoRound({ tournamentId: 't1', draw })).rejects.toMatchObject({
      status: 'error',
    })
  })
})
