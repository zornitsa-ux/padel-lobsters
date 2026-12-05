// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act } from '@testing-library/react'
import { renderHookWithClient, makeTestQueryClient } from '../../test/renderWithClient'
import { matchKeys } from '../events/matchKeys'
import { playerKeys } from '../players/playerKeys'
import { matchmakingKeys } from './matchmakingKeys'

vi.mock('./generateSchedule.service', () => ({
  commitSchedule: vi.fn(),
  RunNotRecordedError: class RunNotRecordedError extends Error {},
}))
vi.mock('../events/tournamentChannel', () => ({ broadcastSchedule: vi.fn() }))
vi.mock('./applyTournamentRatings.service', () => ({
  applyTournamentRatings: vi.fn(),
  reviewRatingEvent: vi.fn(),
  fetchRatingReviewQueue: vi.fn(),
}))

import { commitSchedule, RunNotRecordedError } from './generateSchedule.service'
import { broadcastSchedule } from '../events/tournamentChannel'
import {
  applyTournamentRatings,
  reviewRatingEvent,
  fetchRatingReviewQueue,
} from './applyTournamentRatings.service'
import {
  useApplyTournamentRatings,
  useCommitSchedule,
  useRatingReviewQueue,
  useReviewRatingEvent,
} from './useMatchmaking'

const asMock = (fn: unknown) => fn as ReturnType<typeof vi.fn>

beforeEach(() => {
  vi.clearAllMocks()
  asMock(commitSchedule).mockResolvedValue({ runId: 'r1' })
  asMock(applyTournamentRatings).mockResolvedValue(3)
  asMock(reviewRatingEvent).mockResolvedValue({})
  asMock(fetchRatingReviewQueue).mockResolvedValue([])
})

describe('useCommitSchedule', () => {
  it('invalidates the tournament matches + schedule-run history on success', async () => {
    const client = makeTestQueryClient()
    vi.spyOn(client, 'invalidateQueries')
    const { result } = renderHookWithClient(() => useCommitSchedule(), client)

    await act(async () => {
      await result.current.mutateAsync({ run: { tournamentId: 't1' } as never })
    })

    expect(client.invalidateQueries).toHaveBeenCalledWith({ queryKey: matchKeys.list('t1') })
    expect(client.invalidateQueries).toHaveBeenCalledWith({
      queryKey: matchmakingKeys.scheduleRuns('t1'),
    })
  })

  it('broadcasts the new schedule to peers on success', async () => {
    const { result } = renderHookWithClient(() => useCommitSchedule())

    await act(async () => {
      await result.current.mutateAsync({ run: { tournamentId: 't1' } as never })
    })

    expect(broadcastSchedule).toHaveBeenCalledOnce()
    expect(broadcastSchedule).toHaveBeenCalledWith({ tournamentId: 't1' })
  })

  it('does not broadcast when the save fails', async () => {
    asMock(commitSchedule).mockRejectedValueOnce(new Error('not_locked'))
    const client = makeTestQueryClient()
    vi.spyOn(client, 'invalidateQueries')
    const { result } = renderHookWithClient(() => useCommitSchedule(), client)

    await act(async () => {
      await expect(
        result.current.mutateAsync({ run: { tournamentId: 't1' } as never }),
      ).rejects.toThrow('not_locked')
    })

    expect(broadcastSchedule).not.toHaveBeenCalled()
    expect(client.invalidateQueries).toHaveBeenCalledWith({ queryKey: matchKeys.list('t1') })
  })

  it('still refreshes and broadcasts when the matches saved but the run record failed', async () => {
    asMock(commitSchedule).mockRejectedValueOnce(new RunNotRecordedError({ cause: null }))
    const client = makeTestQueryClient()
    vi.spyOn(client, 'invalidateQueries')
    const { result } = renderHookWithClient(() => useCommitSchedule(), client)

    await act(async () => {
      await expect(
        result.current.mutateAsync({ run: { tournamentId: 't1' } as never }),
      ).rejects.toBeInstanceOf(RunNotRecordedError)
    })

    expect(broadcastSchedule).toHaveBeenCalledWith({ tournamentId: 't1' })
    expect(client.invalidateQueries).toHaveBeenCalledWith({ queryKey: matchKeys.list('t1') })
    expect(client.invalidateQueries).toHaveBeenCalledWith({
      queryKey: matchmakingKeys.scheduleRuns('t1'),
    })
  })
})

describe('useApplyTournamentRatings', () => {
  it('invalidates the review queue and players on success', async () => {
    const client = makeTestQueryClient()
    vi.spyOn(client, 'invalidateQueries')
    const { result } = renderHookWithClient(() => useApplyTournamentRatings(), client)

    await act(async () => {
      await result.current.mutateAsync({ tournament_id: 't1', updates: [] })
    })

    expect(client.invalidateQueries).toHaveBeenCalledWith({
      queryKey: matchmakingKeys.reviewQueue(),
    })
    expect(client.invalidateQueries).toHaveBeenCalledWith({ queryKey: playerKeys.all() })
  })
})

describe('useReviewRatingEvent', () => {
  it('invalidates the review queue and players on success', async () => {
    const client = makeTestQueryClient()
    vi.spyOn(client, 'invalidateQueries')
    const { result } = renderHookWithClient(() => useReviewRatingEvent(), client)

    await act(async () => {
      await result.current.mutateAsync({ eventId: 'e1', action: 'discard' })
    })

    expect(client.invalidateQueries).toHaveBeenCalledWith({
      queryKey: matchmakingKeys.reviewQueue(),
    })
    expect(client.invalidateQueries).toHaveBeenCalledWith({ queryKey: playerKeys.all() })
  })
})

describe('useRatingReviewQueue', () => {
  it('reads through fetchRatingReviewQueue under the review-queue key', async () => {
    const { result } = renderHookWithClient(() => useRatingReviewQueue())
    await act(async () => {
      await Promise.resolve()
    })
    expect(fetchRatingReviewQueue).toHaveBeenCalled()
    await vi.waitFor(() => expect(result.current.isSuccess).toBe(true))
  })
})
