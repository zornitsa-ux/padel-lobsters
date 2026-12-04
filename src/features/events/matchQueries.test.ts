import { describe, expect, it, vi, beforeEach } from 'vitest'
import { mockSupabase } from '../../test/mockSupabase'

const { mockRpc } = vi.hoisted(() => ({ mockRpc: vi.fn() }))

vi.mock('../../supabase', () => mockSupabase({ rpc: mockRpc }))

import { SAVE_SCHEDULE_MESSAGES, saveMatches, type GeneratedMatch } from './matchQueries'

const round: GeneratedMatch[] = [
  {
    round: 1,
    court: '1',
    team1Ids: ['a', 'b'],
    team2Ids: ['c', 'd'],
    team1Level: 5,
    team2Level: 5,
    score1: null,
    score2: null,
    completed: false,
  },
]

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  mockRpc.mockResolvedValue({ data: [{ status: 'saved', saved: 1 }], error: null })
})

describe('saveMatches', () => {
  // One request, so the delete and the insert commit together (#242).
  it('replaces the schedule in one call', async () => {
    await saveMatches('t1', [round])
    expect(mockRpc).toHaveBeenCalledTimes(1)
    expect(mockRpc).toHaveBeenCalledWith('admin_save_schedule', {
      input_tournament_id: 't1',
      input_matches: [
        {
          round: 1,
          court: '1',
          team1_ids: ['a', 'b'],
          team2_ids: ['c', 'd'],
          team1_level: 5,
          team2_level: 5,
          score1: null,
          score2: null,
          completed: false,
        },
      ],
    })
  })

  it.each(['not_locked', 'player_twice_in_round', 'drawn_each_round'] as const)(
    'throws the message for %s',
    async (status) => {
      mockRpc.mockResolvedValue({ data: [{ status, saved: 0 }], error: null })
      await expect(saveMatches('t1', [round])).rejects.toMatchObject({
        status,
        message: SAVE_SCHEDULE_MESSAGES[status],
      })
    },
  )

  it('throws the generic message when the call fails or the status is unknown', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: 'boom' } })
    await expect(saveMatches('t1', [round])).rejects.toMatchObject({ status: 'error' })
    mockRpc.mockResolvedValue({ data: [{ status: 'surprise' }], error: null })
    await expect(saveMatches('t1', [round])).rejects.toMatchObject({ status: 'error' })
  })
})
