// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, useNavigate, type NavigateFunction } from 'react-router-dom'

const { mockUseApp, mockCheck, logout } = vi.hoisted(() => ({
  mockUseApp: vi.fn(),
  mockCheck: vi.fn(),
  logout: vi.fn(),
}))
vi.mock('../context/useApp', () => ({ useApp: mockUseApp }))
vi.mock('../features/auth/useSessionCheck', () => ({ useSessionCheck: mockCheck }))
vi.mock('../features/auth/SignInForm', () => ({ default: () => <p>sign-in form</p> }))

import VerificationGate from './VerificationGate'

const renderGate = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <VerificationGate>
        <p>page content</p>
      </VerificationGate>
    </MemoryRouter>,
  )

beforeEach(() => {
  vi.clearAllMocks()
  mockUseApp.mockReturnValue({ role: 'player', session: {}, sessionSettled: true, logout })
  mockCheck.mockReturnValue({ status: 'complete' })
})
afterEach(cleanup)

describe('VerificationGate — session check', () => {
  it('renders the page while the check is pending', () => {
    mockCheck.mockReturnValue({ status: 'pending' })
    renderGate('/community')

    expect(screen.getByText('page content')).toBeTruthy()
  })

  it('renders nothing for a signed-in session with no role claim while pending', () => {
    mockUseApp.mockReturnValue({ role: 'guest', session: {}, sessionSettled: true, logout })
    mockCheck.mockReturnValue({ status: 'pending' })
    const view = renderGate('/community')

    expect(view.container.innerHTML).toBe('')
  })

  it('still shows the sign-in form to a signed-out guest', () => {
    mockUseApp.mockReturnValue({ role: 'guest', session: null, sessionSettled: true, logout })
    mockCheck.mockReturnValue({ status: 'complete' })
    renderGate('/community')

    expect(screen.getByText('sign-in form')).toBeTruthy()
  })

  it('opens straight into signup for a guest following a join link', async () => {
    mockUseApp.mockReturnValue({ role: 'guest', session: null, sessionSettled: true, logout })
    renderGate('/events/evt-1/join?signup=1')

    expect(await screen.findByText(/set up your lobster profile/i)).toBeTruthy()
    expect(screen.queryByText('sign-in form')).toBeNull()
  })

  it('goes back to sign-in when the next URL has no signup param', async () => {
    mockUseApp.mockReturnValue({ role: 'guest', session: null, sessionSettled: true, logout })
    let navigate: NavigateFunction = () => undefined
    const CaptureNavigate = () => {
      navigate = useNavigate()
      return null
    }
    render(
      <MemoryRouter initialEntries={['/events/evt-1/join?signup=1']}>
        <CaptureNavigate />
        <VerificationGate>
          <p>page content</p>
        </VerificationGate>
      </MemoryRouter>,
    )
    expect(await screen.findByText(/set up your lobster profile/i)).toBeTruthy()

    act(() => navigate('/events/evt-1/join'))
    expect(await screen.findByText('sign-in form')).toBeTruthy()
  })

  it('lets a guest browse the public event pages', () => {
    mockUseApp.mockReturnValue({ role: 'guest', session: null, sessionSettled: true, logout })
    renderGate('/events/evt-1/info')

    expect(screen.getByText('page content')).toBeTruthy()
  })

  describe('a guest on /home', () => {
    const replace = vi.fn()
    const realLocation = window.location
    beforeEach(() => {
      mockUseApp.mockReturnValue({ role: 'guest', session: null, sessionSettled: true, logout })
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: { ...realLocation, replace },
      })
    })
    afterEach(() => {
      Object.defineProperty(window, 'location', { configurable: true, value: realLocation })
    })

    it('goes to the site', () => {
      const view = renderGate('/home')

      expect(replace).toHaveBeenCalledWith('/')
      expect(view.container.innerHTML).toBe('')
    })

    it('gets the sign-in form when the site sent them to sign in', () => {
      renderGate('/home?signin=1')

      expect(screen.getByText('sign-in form')).toBeTruthy()
      expect(replace).not.toHaveBeenCalled()
    })

    it('keeps the query string on the way', () => {
      renderGate('/home?utm_source=ig')

      expect(replace).toHaveBeenCalledWith('/?utm_source=ig')
    })

    it('gets the sign-in form with a stale saved session, which the site would send back', () => {
      window.localStorage.setItem('sb-abc-auth-token', '{}')
      try {
        renderGate('/home')

        expect(screen.getByText('sign-in form')).toBeTruthy()
        expect(replace).not.toHaveBeenCalled()
      } finally {
        window.localStorage.clear()
      }
    })

    it('stays while the session is still loading', () => {
      mockUseApp.mockReturnValue({ role: 'guest', session: null, sessionSettled: false, logout })
      renderGate('/home')

      expect(replace).not.toHaveBeenCalled()
    })
  })

  it('shows only the panel for an incomplete session, on any route, and signs out', () => {
    mockCheck.mockReturnValue({ status: 'incomplete', reason: 'no_player' })
    renderGate('/home')

    expect(screen.getByText(/account isn.t fully set up/i)).toBeTruthy()
    expect(screen.queryByText('page content')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /sign out/i }))
    expect(logout).toHaveBeenCalled()
  })

  it('renders the page for a complete session', () => {
    renderGate('/community')

    expect(screen.getByText('page content')).toBeTruthy()
  })
})
