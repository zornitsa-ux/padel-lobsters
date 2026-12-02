import { describe, expect, it } from 'vitest'
import {
  CANCEL_MY_TEAM_MESSAGES,
  CHANGE_PARTNER_MESSAGES,
  REGISTER_TEAM_MESSAGES,
  RESPOND_INVITE_MESSAGES,
  teamStatusMessage,
} from './teamStatusMessages'

describe('teamStatusMessage', () => {
  it('names the partner who has no level', () => {
    const message = teamStatusMessage({
      map: REGISTER_TEAM_MESSAGES,
      status: 'partner_needs_level',
      partnerName: 'Sam',
    })
    expect(message).toMatch(/^Sam hasn't set a level yet/)
  })

  it('falls back to "That player" without a name', () => {
    const message = teamStatusMessage({
      map: CHANGE_PARTNER_MESSAGES,
      status: 'partner_needs_level',
      partnerName: '',
    })
    expect(message).toMatch(/^That player hasn't set a level yet/)
  })

  it('tells an admin to enter the level', () => {
    const message = teamStatusMessage({
      map: CHANGE_PARTNER_MESSAGES,
      status: 'partner_needs_level',
      partnerName: 'Sam',
      forAdmin: true,
    })
    expect(message).toBe('Sam has no level yet. Enter their level, then try again.')
  })

  it('reads any other status from the map', () => {
    expect(
      teamStatusMessage({
        map: REGISTER_TEAM_MESSAGES,
        status: 'captain_needs_level',
        partnerName: 'Sam',
      }),
    ).toBe(REGISTER_TEAM_MESSAGES.captain_needs_level)
  })
})

// The refusals at the lock, 12 hours before the start (EV-D12, C-9).
describe('lock refusals', () => {
  it.each([
    [CHANGE_PARTNER_MESSAGES, 'change_closed', 'Partner changes close 12 hours before the start.'],
    [CANCEL_MY_TEAM_MESSAGES, 'cancel_closed', 'Cancelling closes 12 hours before the start.'],
    [RESPOND_INVITE_MESSAGES, 'registration_closed', 'Teams are fixed 12 hours before the start.'],
  ] as const)('%#: %s', (map, status, message) => {
    expect(teamStatusMessage({ map, status, partnerName: 'Sam' })).toBe(message)
  })
})
