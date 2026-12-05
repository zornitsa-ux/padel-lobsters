// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { ComponentProps } from 'react'
import { LinkCard, LinkCardIcon } from './LinkCard'

function renderCard(
  props: Omit<
    ComponentProps<typeof LinkCard>,
    'to' | 'href' | 'external' | 'onClick' | 'title'
  > = {},
) {
  return render(
    <MemoryRouter>
      <LinkCard to="/somewhere" title="Title" {...props} />
    </MemoryRouter>,
  )
}

afterEach(cleanup)

describe('LinkCard', () => {
  it('is a card-styled link to the target', () => {
    renderCard()
    const link = screen.getByRole('link', { name: 'Title' })
    expect(link.getAttribute('href')).toBe('/somewhere')
    expect(link.className).toContain('card')
  })

  it('renders without a leading tile when none is given', () => {
    const { container } = renderCard()
    expect(container.querySelector('.w-9')).toBeNull()
  })

  it('renders leading, subtitle and trailing slots', () => {
    renderCard({
      leading: <LinkCardIcon>L</LinkCardIcon>,
      subtitle: 'Sub',
      trailing: <span>Badge</span>,
    })
    expect(screen.getByText('L').className).toContain('bg-lob-cream')
    expect(screen.getByText('Sub')).toBeTruthy()
    expect(screen.getByText('Badge')).toBeTruthy()
  })

  it('wraps a long title to two lines before cutting it off', () => {
    renderCard()
    expect(screen.getByText('Title').className).toContain('line-clamp-2')
    expect(screen.getByText('Title').className).not.toContain('truncate')
  })
})

describe('LinkCard as an action', () => {
  it('renders a button that runs onClick', () => {
    const onClick = vi.fn()
    render(<LinkCard onClick={onClick} title="Open" />)
    fireEvent.click(screen.getByRole('button', { name: 'Open' }))
    expect(onClick).toHaveBeenCalledOnce()
  })
})

describe('LinkCard with href', () => {
  it('opens an external link in a new tab', () => {
    render(<LinkCard href="https://example.com" external title="Out" />)
    const link = screen.getByRole('link', { name: 'Out' })
    expect(link.getAttribute('href')).toBe('https://example.com')
    expect(link.getAttribute('target')).toBe('_blank')
  })
})
