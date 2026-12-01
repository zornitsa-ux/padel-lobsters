import { describe, expect, it, vi, beforeEach } from 'vitest'
import { mockSupabase } from '../../test/mockSupabase'

const { mockDeleteEq, mockInsert } = vi.hoisted(() => ({
  mockDeleteEq: vi.fn(),
  mockInsert: vi.fn(),
}))

vi.mock('../../supabase', () =>
  mockSupabase({
    from: vi.fn(() => ({
      delete: () => ({ eq: mockDeleteEq }),
      insert: mockInsert,
    })),
  }),
)

import { saveMatches, type GeneratedMatch } from './matchQueries'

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
  mockDeleteEq.mockResolvedValue({ error: null })
  mockInsert.mockResolvedValue({ error: null })
})

describe('saveMatches', () => {
  it('replaces the schedule', async () => {
    await saveMatches('t1', [round])
    expect(mockDeleteEq).toHaveBeenCalledWith('tournament_id', 't1')
    expect(mockInsert).toHaveBeenCalledTimes(1)
  })

  // Before the lock the database refuses the save (EV-D12): say so, rather
  // than look saved.
  it('throws when the database refuses the insert', async () => {
    mockInsert.mockResolvedValue({ error: { message: 'not_locked' } })
    await expect(saveMatches('t1', [round])).rejects.toMatchObject({
      message: 'not_locked',
    })
  })

  it('throws, and inserts nothing, when the delete is refused', async () => {
    mockDeleteEq.mockResolvedValue({ error: { message: 'not_locked' } })
    await expect(saveMatches('t1', [round])).rejects.toMatchObject({
      message: 'not_locked',
    })
    expect(mockInsert).not.toHaveBeenCalled()
  })
})
