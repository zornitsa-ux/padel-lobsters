// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import ScoreEntry from './ScoreEntry'

afterEach(cleanup)

const match = (overrides: Record<string, unknown> = {}) => ({
  id: 'm1',
  score1: null as number | null,
  score2: null as number | null,
  completed: false,
  ...overrides,
})

const boxes = () => ({
  t1: screen.getByLabelText('Team 1 score') as HTMLInputElement | HTMLSelectElement,
  t2: screen.getByLabelText('Team 2 score') as HTMLInputElement | HTMLSelectElement,
})

const conflictButton = () => screen.queryByRole('button')

describe('ScoreEntry — peer updates vs. a local draft', () => {
  it('applies an incoming score when the admin is not mid-edit', () => {
    const { rerender } = render(<ScoreEntry match={match()} onUpdate={vi.fn()} />)

    rerender(
      <ScoreEntry match={match({ score1: 6, score2: 4, completed: true })} onUpdate={vi.fn()} />,
    )

    expect(boxes().t1.value).toBe('6')
    expect(boxes().t2.value).toBe('4')
    expect(conflictButton()).toBeNull()
  })

  // The reported bug: a peer's score arriving mid-entry wiped the boxes and the
  // admin had to start over.
  it('keeps a half-typed draft and parks the peer score instead of clobbering it', () => {
    const { rerender } = render(<ScoreEntry match={match()} onUpdate={vi.fn()} />)

    fireEvent.change(boxes().t1, { target: { value: '6' } })
    rerender(
      <ScoreEntry match={match({ score1: 3, score2: 5, completed: true })} onUpdate={vi.fn()} />,
    )

    expect(boxes().t1.value).toBe('6') // draft survives
    expect(boxes().t2.value).toBe('')
    expect(conflictButton()?.closest('p')?.textContent).toContain('Another admin: 3–5')
  })

  it('adopts the parked peer score when the admin taps it', () => {
    const { rerender } = render(<ScoreEntry match={match()} onUpdate={vi.fn()} />)

    fireEvent.change(boxes().t1, { target: { value: '6' } })
    rerender(
      <ScoreEntry match={match({ score1: 3, score2: 5, completed: true })} onUpdate={vi.fn()} />,
    )
    fireEvent.click(screen.getByRole('button'))

    expect(boxes().t1.value).toBe('3')
    expect(boxes().t2.value).toBe('5')
    expect(conflictButton()).toBeNull()
  })

  it("lets the admin's own entry win over a parked peer score", () => {
    const onUpdate = vi.fn()
    const { rerender } = render(<ScoreEntry match={match()} onUpdate={onUpdate} />)

    fireEvent.change(boxes().t1, { target: { value: '6' } })
    rerender(
      <ScoreEntry match={match({ score1: 3, score2: 5, completed: true })} onUpdate={onUpdate} />,
    )
    fireEvent.change(boxes().t2, { target: { value: '4' } })
    fireEvent.blur(boxes().t2)

    expect(onUpdate).toHaveBeenCalledWith('m1', { score1: 6, score2: 4, completed: true })
    expect(conflictButton()).toBeNull()
  })

  // Regression: the "score didn't change" early return in commit() used to skip
  // the dirty/conflict reset, leaving the pill up and the cell dirty forever.
  it('resolves a parked peer score even when the admin types that same score', () => {
    const onUpdate = vi.fn()
    const { rerender } = render(<ScoreEntry match={match()} onUpdate={onUpdate} />)

    fireEvent.change(boxes().t1, { target: { value: '6' } })
    rerender(
      <ScoreEntry match={match({ score1: 6, score2: 4, completed: true })} onUpdate={onUpdate} />,
    )
    expect(conflictButton()).not.toBeNull()

    fireEvent.change(boxes().t2, { target: { value: '4' } })
    fireEvent.blur(boxes().t2)

    // Nothing to write — the persisted score already matches.
    expect(onUpdate).not.toHaveBeenCalled()
    expect(conflictButton()).toBeNull()

    // …and the cell is no longer dirty, so the next peer update applies
    // straight away instead of parking as another conflict.
    rerender(
      <ScoreEntry match={match({ score1: 7, score2: 5, completed: true })} onUpdate={onUpdate} />,
    )
    expect(boxes().t1.value).toBe('7')
    expect(boxes().t2.value).toBe('5')
    expect(conflictButton()).toBeNull()
  })

  it('shows no conflict when the admins own write echoes back', () => {
    const onUpdate = vi.fn()
    const { rerender } = render(<ScoreEntry match={match()} onUpdate={onUpdate} />)

    fireEvent.change(boxes().t1, { target: { value: '6' } })
    fireEvent.change(boxes().t2, { target: { value: '4' } })
    fireEvent.blur(boxes().t2)
    // The optimistic cache patch flows back down as new props.
    rerender(
      <ScoreEntry match={match({ score1: 6, score2: 4, completed: true })} onUpdate={onUpdate} />,
    )

    expect(conflictButton()).toBeNull()
    expect(boxes().t1.value).toBe('6')
  })

  it('protects the select variant too', () => {
    const onUpdate = vi.fn()
    const { rerender } = render(<ScoreEntry match={match()} onUpdate={onUpdate} variant="select" />)

    fireEvent.change(boxes().t1, { target: { value: '6' } })
    rerender(
      <ScoreEntry
        match={match({ score1: 3, score2: 5, completed: true })}
        onUpdate={onUpdate}
        variant="select"
      />,
    )

    expect(boxes().t1.value).toBe('6')
    expect(conflictButton()?.closest('p')?.textContent).toContain('Another admin: 3–5')
  })
})

describe('ScoreEntry — mobile keypad and auto-advance (input variant)', () => {
  it('raises a numeric keypad on both boxes', () => {
    render(<ScoreEntry match={match()} onUpdate={vi.fn()} />)
    expect(boxes().t1.getAttribute('inputmode')).toBe('numeric')
    expect(boxes().t2.getAttribute('inputmode')).toBe('numeric')
  })

  it('advances focus to team 2 after an unambiguous single digit (2-9)', () => {
    render(<ScoreEntry match={match()} onUpdate={vi.fn()} />)
    fireEvent.change(boxes().t1, { target: { value: '6' } })
    expect(document.activeElement).toBe(boxes().t2)
  })

  it('does not steal focus after an ambiguous leading digit (0 or 1)', () => {
    render(<ScoreEntry match={match()} onUpdate={vi.fn()} />)
    fireEvent.change(boxes().t1, { target: { value: '1' } })
    expect(document.activeElement).not.toBe(boxes().t2)
  })

  it('advances focus once a second digit completes a two-digit score', () => {
    render(<ScoreEntry match={match()} onUpdate={vi.fn()} />)
    fireEvent.change(boxes().t1, { target: { value: '1' } })
    fireEvent.change(boxes().t1, { target: { value: '15' } })
    expect(document.activeElement).toBe(boxes().t2)
  })

  // The auto-advance-triggered blur must commit team 1's fresh value, not the
  // one from before the keystroke — see the comment in ScoreEntry.tsx on why
  // the focus() call is deferred to an effect rather than fired inline.
  it('commits the just-typed value, not a stale one, when auto-advance fires', () => {
    const onUpdate = vi.fn()
    render(<ScoreEntry match={match()} onUpdate={onUpdate} />)
    fireEvent.change(boxes().t1, { target: { value: '6' } })
    fireEvent.change(boxes().t2, { target: { value: '4' } })
    fireEvent.blur(boxes().t2)
    expect(onUpdate).toHaveBeenCalledWith('m1', { score1: 6, score2: 4, completed: true })
  })

  // The auto-advance flag is cleared by an effect keyed on s1, so it would
  // strand on `true` — and steal focus on some later unrelated s1 change — if
  // handleTeam1Change could ever run without changing s1. It cannot: React's
  // value tracker suppresses the change event entirely when the value is
  // unchanged, so retyping the digit already in the box is a no-op.
  it('ignores a keystroke that does not change the value, leaving no armed advance', () => {
    const onUpdate = vi.fn()
    const { rerender } = render(<ScoreEntry match={match()} onUpdate={onUpdate} />)

    fireEvent.change(boxes().t1, { target: { value: '6' } })
    fireEvent.change(boxes().t2, { target: { value: '4' } })
    fireEvent.blur(boxes().t2)
    rerender(
      <ScoreEntry match={match({ score1: 6, score2: 4, completed: true })} onUpdate={onUpdate} />,
    )

    fireEvent.change(boxes().t1, { target: { value: '6' } })
    fireEvent.blur(boxes().t1)
    boxes().t1.focus()

    // A peer's score lands while the admin sits in team 1.
    rerender(
      <ScoreEntry match={match({ score1: 3, score2: 5, completed: true })} onUpdate={onUpdate} />,
    )

    expect(boxes().t1.value).toBe('3')
    expect(document.activeElement).toBe(boxes().t1)
  })
})

describe('ScoreEntry — a match to 24 (Mexicano)', () => {
  it('waits on a "2", which may be 22, then saves 22–2', () => {
    const onUpdate = vi.fn()
    render(<ScoreEntry match={match()} onUpdate={onUpdate} maxTotal={24} />)
    fireEvent.change(boxes().t1, { target: { value: '2' } })
    expect(document.activeElement).not.toBe(boxes().t2)
    fireEvent.change(boxes().t1, { target: { value: '22' } })
    expect(document.activeElement).toBe(boxes().t2)
    fireEvent.change(boxes().t2, { target: { value: '2' } })
    fireEvent.blur(boxes().t2)
    expect(onUpdate).toHaveBeenCalledWith('m1', { score1: 22, score2: 2, completed: true })
  })

  it('marks a total over 24 and saves nothing until it is fixed', () => {
    const onUpdate = vi.fn()
    render(
      <ScoreEntry
        match={match({ score1: 20, score2: 4, completed: true })}
        onUpdate={onUpdate}
        maxTotal={24}
      />,
    )
    // Correcting 20–4 to 22–2 from team 1: 22–4 is over 24 on the way.
    fireEvent.change(boxes().t1, { target: { value: '22' } })
    fireEvent.blur(boxes().t1)
    expect(onUpdate).not.toHaveBeenCalled()
    expect(boxes().t1.value).toBe('22')
    expect(boxes().t1.getAttribute('aria-invalid')).toBe('true')

    fireEvent.change(boxes().t2, { target: { value: '2' } })
    fireEvent.blur(boxes().t2)
    expect(onUpdate).toHaveBeenCalledWith('m1', { score1: 22, score2: 2, completed: true })
    expect(boxes().t1.getAttribute('aria-invalid')).toBe('false')
  })

  it('offers 0 to 24 in the select variant', () => {
    render(<ScoreEntry match={match()} onUpdate={vi.fn()} variant="select" maxTotal={24} />)
    const values = [...(boxes().t1 as HTMLSelectElement).options].map((o) => o.value)
    expect(values.at(-1)).toBe('24')
    expect(values).toHaveLength(26)
  })

  it('keeps an Americano score to 15 a side', () => {
    render(<ScoreEntry match={match()} onUpdate={vi.fn()} variant="select" />)
    const values = [...(boxes().t1 as HTMLSelectElement).options].map((o) => o.value)
    expect(values.at(-1)).toBe('15')
  })
})
