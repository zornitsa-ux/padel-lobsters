// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fireEvent, render, screen, waitFor, within, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { mockSupabase } from '../../test/mockSupabase'

// The avatar upload used to be a direct supabase.storage call inside Settings.
// It now goes through the players slice (useAvatarUpload), so these tests pin
// the contract: stable per-player filename, cache-busted URL, and a failed
// upload that still saves the rest of the profile.
const { uploadMock, updatePlayerMock, processAvatarMock } = vi.hoisted(() => ({
  uploadMock: vi.fn(),
  updatePlayerMock: vi.fn(),
  processAvatarMock: vi.fn(),
}))

const myPlayer = {
  id: 'p1',
  name: 'Ada Lovelace',
  playtomicLevel: 3.5,
  avatarUrl: 'https://cdn.test/old.webp',
  tagline: '',
  taglineLabel: '',
  country: '',
  gender: '',
  preferredPosition: '',
  isLeftHanded: false,
  email: '',
  phone: '',
  birthday: '',
  status: 'active',
  playtomicUsername: '',
}

vi.mock('../players/usePlayers', () => ({
  useMyProfile: () => ({ data: myPlayer, hasPii: true }),
  usePlayerActions: () => ({ updatePlayer: updatePlayerMock }),
  useAvatarUpload: () => ({ mutateAsync: uploadMock }),
}))
vi.mock('../../lib/toastBus', () => ({ useToast: () => ({ showToast: vi.fn() }) }))
vi.mock('../../context/useApp', () => ({
  useApp: () => ({
    session: { user: { id: 'p1', app_metadata: { role: 'player' } } },
    role: 'player',
    logout: vi.fn(),
    requestMyEmailChange: vi.fn(),
  }),
}))
// These two own their own query slices and are irrelevant to the upload path.
vi.mock('./AccountStatsSection', () => ({ default: () => null }))
vi.mock('./AccountOrdersSection', () => ({ default: () => null }))
vi.mock('./FeedbackLink', () => ({ FeedbackLink: () => null }))
vi.mock('../../lib/processAvatar', () => ({ processAvatar: processAvatarMock }))
vi.mock('../../supabase', () => mockSupabase())

import Settings from './Settings'

const processed = new Blob(['x'], { type: 'image/webp' })

const renderSettings = () =>
  render(
    <MemoryRouter>
      <Settings />
    </MemoryRouter>,
  )

// Opens the profile form and attaches a photo to the (hidden) file input.
const pickAvatar = () => {
  fireEvent.click(
    within(screen.getByRole('region', { name: 'My Lobster Profile' })).getByRole('button', {
      name: 'Edit profile',
    }),
  )
  const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement
  fireEvent.change(fileInput, {
    target: { files: [new File(['raw'], 'me.png', { type: 'image/png' })] },
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  // Keeps the 30-day Playtomic prompt closed, so its modal doesn't hide the page.
  localStorage.setItem('lobster_playtomic_check_p1', String(Date.now()))
  processAvatarMock.mockResolvedValue(processed)
  uploadMock.mockResolvedValue('https://cdn.test/player-p1.webp')
  updatePlayerMock.mockResolvedValue({ ok: true })
  vi.spyOn(window, 'alert').mockImplementation(() => {})
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('Settings — avatar upload', () => {
  it('uploads the processed blob under a stable per-player filename', async () => {
    renderSettings()
    pickAvatar()

    fireEvent.click(screen.getByRole('button', { name: /save profile/i }))

    await waitFor(() => expect(uploadMock).toHaveBeenCalledTimes(1))
    expect(uploadMock).toHaveBeenCalledWith({ file: processed, filename: 'player-p1.webp' })
  })

  it('persists the returned URL with a cache buster', async () => {
    renderSettings()
    pickAvatar()

    fireEvent.click(screen.getByRole('button', { name: /save profile/i }))

    await waitFor(() => expect(updatePlayerMock).toHaveBeenCalledTimes(1))
    const [id, payload] = updatePlayerMock.mock.calls[0]
    expect(id).toBe('p1')
    expect(payload.avatarUrl).toMatch(/^https:\/\/cdn\.test\/player-p1\.webp\?v=\d+$/)
  })

  it('still saves the profile when the upload fails, keeping the old photo', async () => {
    uploadMock.mockRejectedValue(new Error('bucket missing'))
    renderSettings()
    pickAvatar()

    fireEvent.click(screen.getByRole('button', { name: /save profile/i }))

    await waitFor(() => expect(updatePlayerMock).toHaveBeenCalledTimes(1))
    expect(updatePlayerMock.mock.calls[0][1].avatarUrl).toBe('https://cdn.test/old.webp')
  })

  it('does not upload when no new photo was picked', async () => {
    renderSettings()
    fireEvent.click(
      within(screen.getByRole('region', { name: 'My Lobster Profile' })).getByRole('button', {
        name: 'Edit profile',
      }),
    )

    fireEvent.click(screen.getByRole('button', { name: /save profile/i }))

    await waitFor(() => expect(updatePlayerMock).toHaveBeenCalledTimes(1))
    expect(uploadMock).not.toHaveBeenCalled()
    expect(processAvatarMock).not.toHaveBeenCalled()
  })

  it('discards unsaved edits when the editor is closed', async () => {
    renderSettings()
    pickAvatar()
    fireEvent.change(screen.getByPlaceholderText('e.g. Augustin Tapia'), {
      target: { value: 'Someone Else' },
    })
    fireEvent.click(screen.getByRole('button', { name: /close/i }))

    fireEvent.click(
      within(screen.getByRole('region', { name: 'My Lobster Profile' })).getByRole('button', {
        name: 'Edit profile',
      }),
    )
    expect((screen.getByPlaceholderText('e.g. Augustin Tapia') as HTMLInputElement).value).toBe(
      'Ada Lovelace',
    )
    fireEvent.click(screen.getByRole('button', { name: /save profile/i }))

    await waitFor(() => expect(updatePlayerMock).toHaveBeenCalledTimes(1))
    expect(updatePlayerMock.mock.calls[0][1].name).toBe('Ada Lovelace')
    expect(uploadMock).not.toHaveBeenCalled()
  })
})

// #190 review: a player with a level can change it, but not remove it (D-16).
describe('Settings — own level', () => {
  const openAndSetLevel = (value: string) => {
    renderSettings()
    fireEvent.click(
      within(screen.getByRole('region', { name: 'My Lobster Profile' })).getByRole('button', {
        name: 'Edit profile',
      }),
    )
    fireEvent.change(screen.getByPlaceholderText('e.g. 3.5'), { target: { value } })
    fireEvent.click(screen.getByRole('button', { name: /save profile/i }))
  }

  it.each(['', '0'])('refuses %j for a player who has a level', async (value) => {
    openAndSetLevel(value)
    expect(await screen.findByText(/not removed/)).toBeTruthy()
    expect(updatePlayerMock).not.toHaveBeenCalled()
  })

  it('saves a level under 0.5', async () => {
    openAndSetLevel('0.3')
    await waitFor(() => expect(updatePlayerMock).toHaveBeenCalledTimes(1))
    expect(updatePlayerMock.mock.calls[0][1].playtomicLevel).toBe('0.3')
  })
})
