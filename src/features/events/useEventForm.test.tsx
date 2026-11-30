// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { NormalisedTournament } from '../../lib/normalise'

const m = vi.hoisted(() => ({ update: vi.fn(), add: vi.fn() }))

vi.mock('./useTournaments', () => ({
  useUpdateTournament: () => ({ mutateAsync: m.update }),
  useAddTournament: () => ({ mutateAsync: m.add }),
}))
vi.mock('./useRegistrations', () => ({
  useRegistrations: () => ({ data: [], isPending: false }),
}))

import { useEventForm } from './useEventForm'

const kotc = {
  id: 't1',
  name: 'King Sunday',
  format: 'king_of_court',
  entryMode: 'team',
  maxPlayers: 20,
  totalPrice: 200,
  courts: [{ name: 'A', booked: false }],
} as unknown as NormalisedTournament

const editAsAmericano = () => {
  const hook = renderHook(() => useEventForm())
  act(() => hook.result.current.openEdit(kotc))
  act(() =>
    hook.result.current.modalProps.setForm((f) => ({
      ...f,
      format: 'lobster_matching',
      entryMode: 'individual',
    })),
  )
  return hook
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('useEventForm', () => {
  it('starts a new event with an empty description', () => {
    const { result } = renderHook(() => useEventForm())
    act(() => result.current.openNew())
    expect(result.current.modalProps.form.notes).toBe('')
  })

  it('holds a created event for the share prompt until dismissed', async () => {
    const upcoming = { ...kotc, status: 'upcoming', date: '2099-06-01' }
    m.add.mockResolvedValue(upcoming)
    const { result } = renderHook(() => useEventForm())
    act(() => result.current.openNew())

    await act(async () => {
      await result.current.save()
    })

    expect(result.current.created).toBe(upcoming)
    expect(result.current.modalProps.open).toBe(false)
    act(() => result.current.dismissCreated())
    expect(result.current.created).toBeNull()
  })

  it('offers no share prompt for a back-dated event', async () => {
    m.add.mockResolvedValue({ ...kotc, status: 'upcoming', date: '2020-06-01' })
    const { result } = renderHook(() => useEventForm())
    act(() => result.current.openNew())

    await act(async () => {
      await result.current.save()
    })

    expect(result.current.created).toBeNull()
  })

  it('offers no share prompt after an edit', async () => {
    m.update.mockResolvedValue(undefined)
    const { result } = renderHook(() => useEventForm())
    act(() => result.current.openEdit(kotc))

    await act(async () => {
      await result.current.save()
    })

    expect(result.current.created).toBeNull()
  })

  it('creates a signup-only event as a solo event', async () => {
    m.add.mockResolvedValue({ id: 'new' })
    const { result } = renderHook(() => useEventForm())
    act(() => result.current.openNew())
    act(() =>
      result.current.modalProps.setForm((f) => ({
        ...f,
        name: 'Friday session',
        date: '2099-11-15',
        format: 'signup_only',
        entryMode: 'individual',
      })),
    )

    await act(async () => {
      await result.current.save()
    })

    expect(m.add).toHaveBeenCalledWith(
      expect.objectContaining({ format: 'signup_only', entryMode: 'individual' }),
    )
  })

  it('edits a signup-only event and keeps its format', async () => {
    m.update.mockResolvedValue(undefined)
    const { result } = renderHook(() => useEventForm())
    act(() =>
      result.current.openEdit({
        ...kotc,
        format: 'signup_only',
        entryMode: 'individual',
      } as NormalisedTournament),
    )
    expect(result.current.modalProps.form.format).toBe('signup_only')

    await act(async () => {
      await result.current.save()
    })

    expect(m.update).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 't1',
        data: expect.objectContaining({ format: 'signup_only', entryMode: 'individual' }),
      }),
    )
  })

  it('saves an edit and closes', async () => {
    m.update.mockResolvedValue(undefined)
    const { result } = renderHook(() => useEventForm())
    act(() => result.current.openEdit(kotc))

    let outcome
    await act(async () => {
      outcome = await result.current.save()
    })

    expect(outcome).toBe('saved')
    expect(m.update).toHaveBeenCalledWith(expect.objectContaining({ id: 't1' }))
    expect(result.current.modalProps.open).toBe(false)
  })

  it('puts the saved format back and locks the picker when the server refuses it', async () => {
    m.update.mockRejectedValue({ message: 'entry_mode_locked' })
    const { result } = editAsAmericano()

    let outcome
    await act(async () => {
      outcome = await result.current.save()
    })

    expect(outcome).toBe('format_reverted')
    expect(result.current.modalProps.form.format).toBe('king_of_court')
    expect(result.current.modalProps.formatLocked).toBe(true)
    expect(result.current.modalProps.open).toBe(true)
  })

  it('throws any other failure for the caller to show', async () => {
    m.update.mockRejectedValue(new Error('boom'))
    const { result } = editAsAmericano()

    await act(async () => {
      await expect(result.current.save()).rejects.toThrow('boom')
    })
  })
})
