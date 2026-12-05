// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const state = vi.hoisted(() => ({
  session: null as object | null,
  feedbackLink: '',
}))
vi.mock('../../context/useApp', () => ({ useApp: () => ({ session: state.session }) }))
vi.mock('./useSettings', () => ({
  useFeedbackLink: () => ({ data: state.feedbackLink }),
}))

import { FeedbackLink } from './FeedbackLink'

const show = () =>
  render(
    <MemoryRouter>
      <FeedbackLink />
    </MemoryRouter>,
  )

afterEach(cleanup)

describe('FeedbackLink', () => {
  it('opens the feedback group in a new tab for a member', () => {
    state.session = { user: { id: 'u1' } }
    state.feedbackLink = 'https://chat.example/feedback'
    show()
    const link = screen.getByRole('link', { name: /idea or problem/i })
    expect(link.getAttribute('href')).toBe('https://chat.example/feedback')
    expect(link.getAttribute('target')).toBe('_blank')
  })

  it('is hidden until an admin sets the link', () => {
    state.session = { user: { id: 'u1' } }
    state.feedbackLink = ''
    show()
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('is hidden for a link that is not https', () => {
    state.session = { user: { id: 'u1' } }
    state.feedbackLink = 'chat.example/feedback'
    show()
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('is hidden when signed out', () => {
    state.session = null
    state.feedbackLink = 'https://chat.example/feedback'
    show()
    expect(screen.queryByRole('link')).toBeNull()
  })
})
