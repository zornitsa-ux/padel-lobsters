// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const mockReplace = vi.fn()
const mockConfirm = vi.fn()
const mockToast = vi.fn()

vi.mock('../useReplacePlayer', () => ({ useReplacePlayer: () => mockReplace }))
vi.mock('../../../lib/confirmOnBehalf', () => ({ useConfirmOnBehalf: () => mockConfirm }))
vi.mock('../../../lib/toastBus', () => ({ useToast: () => ({ showToast: mockToast }) }))
vi.mock('../../levelling/useAdminLevelCheck', () => import('../../../test/adminLevelMock'))
vi.mock('./useSaveLevels', () => import('../../../test/adminLevelMock'))

const ReplacePanel = (await import('./ReplacePanel')).default

const out = { id: 'p1', name: 'Ada Out', playtomicLevel: 3 }
const member = { id: 'p9', name: 'Mia Member', playtomicLevel: 3 }

const renderPanel = () => {
  const onClose = vi.fn()
  render(
    <ReplacePanel
      tournamentId="t1"
      eventName="Friday Padel"
      outPlayer={out as never}
      candidates={[member] as never}
      displayName={(p) => p.name ?? ''}
      onClose={onClose}
    />,
  )
  return { onClose }
}

beforeEach(() => {
  vi.clearAllMocks()
  mockConfirm.mockResolvedValue(true)
  mockReplace.mockResolvedValue({
    status: 'replaced',
    inPlayerId: 'g1',
    replacedMatches: 3,
    noShow: true,
  })
})
afterEach(cleanup)

describe('ReplacePanel (EV14)', () => {
  it('names both players before replacing with a guest, and tidies the name', async () => {
    const { onClose } = renderPanel()
    fireEvent.click(screen.getByRole('button', { name: /add a guest instead/i }))
    fireEvent.change(screen.getByLabelText(/guest's first name/i), {
      target: { value: '  Sam   J ' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Replace' }))

    await waitFor(() => expect(mockReplace).toHaveBeenCalled())
    expect(mockConfirm).toHaveBeenCalledWith(
      expect.objectContaining({
        lines: ['Out: Ada Out', 'In: Sam J (guest)', 'Event: Friday Padel'],
        confirmLabel: 'Replace',
      }),
    )
    expect(mockReplace).toHaveBeenCalledWith({
      tournamentId: 't1',
      outPlayerId: 'p1',
      guestName: 'Sam J',
    })
    expect(mockToast).toHaveBeenCalledWith({
      variant: 'success',
      message: "Sam J takes Ada Out's place in 3 matches. Ada Out is marked as a no-show.",
    })
    expect(onClose).toHaveBeenCalled()
  })

  it('replaces with a picked member', async () => {
    renderPanel()
    fireEvent.click(screen.getByText('Mia Member'))
    fireEvent.click(screen.getByRole('button', { name: 'Replace' }))

    await waitFor(() =>
      expect(mockReplace).toHaveBeenCalledWith({
        tournamentId: 't1',
        outPlayerId: 'p1',
        inPlayerId: 'p9',
      }),
    )
  })

  it('does nothing when the admin backs out', async () => {
    mockConfirm.mockResolvedValue(false)
    renderPanel()
    fireEvent.click(screen.getByText('Mia Member'))
    fireEvent.click(screen.getByRole('button', { name: 'Replace' }))

    await waitFor(() => expect(mockConfirm).toHaveBeenCalled())
    expect(mockReplace).not.toHaveBeenCalled()
  })

  it('says why a replace was refused, and stays open', async () => {
    mockReplace.mockResolvedValue({
      status: 'already_in_round',
      inPlayerId: null,
      replacedMatches: 0,
      noShow: false,
    })
    const { onClose } = renderPanel()
    fireEvent.click(screen.getByText('Mia Member'))
    fireEvent.click(screen.getByRole('button', { name: 'Replace' }))

    expect(
      await screen.findByText('That member already plays in one of those rounds.'),
    ).toBeTruthy()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('says so when the replace fails outright', async () => {
    mockReplace.mockRejectedValue(new Error('network'))
    renderPanel()
    fireEvent.click(screen.getByText('Mia Member'))
    fireEvent.click(screen.getByRole('button', { name: 'Replace' }))

    expect(await screen.findByText('Could not replace the player. Please try again.')).toBeTruthy()
  })
})
