import { describe, expect, it } from 'vitest'
import type { PublicEvent } from '../features/events/public/publicEventHelpers'
import { normaliseTournaments } from '../lib/normalise'
import { eventJsonLd } from './eventJsonLd'

const event = (raw: Record<string, unknown> = {}, registeredCount = 4): PublicEvent => ({
  ...normaliseTournaments([
    {
      id: 'evt-1',
      name: 'Sunday mix',
      date: '2099-11-15',
      time: '10:00',
      duration: 120,
      location: 'Padel Club Amsterdam',
      status: 'upcoming',
      max_players: 20,
      total_price: 200,
      ...raw,
    },
  ])[0],
  registeredCount,
})

const NOW = new Date('2099-11-01T12:00:00')
interface EventData {
  startDate: string
  endDate?: string
  location?: object
  offers: { price: string; availability: string }
}
const jsonLd = (e: PublicEvent) =>
  eventJsonLd({ event: e, imageUrl: 'https://padelobsters.nl/i.png', now: NOW }) as EventData

describe('eventJsonLd', () => {
  it('describes the event as a SportsEvent with Amsterdam times', () => {
    expect(jsonLd(event())).toMatchObject({
      '@type': 'SportsEvent',
      name: 'Sunday mix',
      startDate: '2099-11-15T10:00:00+01:00',
      endDate: '2099-11-15T12:00:00+01:00',
      eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
      location: { '@type': 'Place', name: 'Padel Club Amsterdam' },
      organizer: { '@type': 'Organization', name: 'Padel Lobsters' },
      image: 'https://padelobsters.nl/i.png',
      offers: {
        price: '10.00',
        priceCurrency: 'EUR',
        availability: 'https://schema.org/InStock',
        url: 'https://padelobsters.nl/events/evt-1/info',
      },
    })
  })

  it('uses the summer offset in summer', () => {
    expect(jsonLd(event({ date: '2099-07-12' })).startDate).toBe('2099-07-12T10:00:00+02:00')
  })

  it('gives only the day when the event has no clock time', () => {
    const data = jsonLd(event({ time: 'TBD' }))
    expect(data.startDate).toBe('2099-11-15')
    expect(data.endDate).toBeUndefined()
  })

  it('is sold out when full or when sign-ups are closed', () => {
    expect(jsonLd(event({}, 20)).offers.availability).toBe('https://schema.org/SoldOut')
    expect(jsonLd(event({ status: 'completed' })).offers.availability).toBe(
      'https://schema.org/SoldOut',
    )
  })

  it('prices a team event per team and leaves out a missing venue', () => {
    const data = jsonLd(event({ entry_mode: 'team', location: null }))
    expect(data.offers.price).toBe('20.00')
    expect(data.location).toBeUndefined()
  })

  it('has nothing to say about an event with no date', () => {
    expect(
      eventJsonLd({ event: event({ date: null }), imageUrl: 'https://x/i.png', now: NOW }),
    ).toBeNull()
  })
})
