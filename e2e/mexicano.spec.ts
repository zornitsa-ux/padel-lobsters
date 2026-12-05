import { admin as db, cleanUp, createEvent, deleteEvent, registerPlayers } from './fixtures/db'
import { ADMIN, PLAYER, SEED_PLAYERS } from './fixtures/seed'
import { SESSION_FILES } from './fixtures/sessions'
import { expect, guardPage, test } from './fixtures/test'

/* ════════════════════════════════════════════════════════════════════════════
   A Mexicano night (event-system EV16): past the lock the admin draws round 1
   on the Schedule tab, scores it, and draws round 2 from the standings. In
   between, a player's You tab says the next round isn't drawn yet. Each save
   is read back from the database.
   ════════════════════════════════════════════════════════════════════════════ */

test.use({ storageState: SESSION_FILES.admin })

const roundsOf = async ({ eventId }: { eventId: string }) => {
  const { data } = await db.from('matches').select('round').eq('tournament_id', eventId)
  return [...new Set((data ?? []).map((m) => m.round))].sort()
}

test('a Mexicano: draw round 1, score it, draw round 2', async ({ page, browser }) => {
  const event = await createEvent({ format: 'mexicano', status: 'active', startsInHours: 3 })
  const playerCtx = await browser.newContext({ storageState: SESSION_FILES.player })
  try {
    await registerPlayers({
      eventId: event.id,
      playerIds: [ADMIN.id, PLAYER.id, SEED_PLAYERS.noor.id, SEED_PLAYERS.kofi.id],
    })

    // Registrations arrive after the rounds, the order that once left round 1
    // with nobody ticked (#255).
    const registrationsUrl = '**/rest/v1/registrations*'
    await page.route(registrationsUrl, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 500))
      await route.continue()
    })
    await page.goto(`/events/${event.id}/schedule`)
    await expect(page.getByText("Who's in for round 1")).toBeVisible()
    await expect(page.getByText('4 in · 1 court')).toBeVisible()
    await page.unroute(registrationsUrl)
    await page.getByRole('button', { name: 'Draw round 1' }).click()
    await expect(page.getByText('Preview — not saved yet')).toBeVisible()
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByText('Round 1 saved')).toBeVisible()
    await expect.poll(() => roundsOf({ eventId: event.id })).toEqual([1])

    // Round 2 waits for round 1's score.
    await expect(page.getByRole('button', { name: 'Draw round 2' })).toBeDisabled()
    await page.getByRole('spinbutton', { name: 'Team 1 score' }).fill('14')
    await page.getByRole('spinbutton', { name: 'Team 2 score' }).fill('10')
    await page.keyboard.press('Tab')
    await expect(page.getByText('✓ Done')).toBeVisible()

    const player = await playerCtx.newPage()
    const playerErrors = await guardPage({ page: player })
    await player.goto(`/events/${event.id}/me`)
    await expect(player.getByText("Round 2 isn't drawn yet")).toBeVisible()

    await page.getByRole('button', { name: 'Draw round 2' }).click()
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByText('Round 2 saved')).toBeVisible()
    await expect.poll(() => roundsOf({ eventId: event.id })).toEqual([1, 2])
    await expect(page.getByRole('button', { name: 'Round 2', exact: true })).toBeVisible()

    // Round 1 is as it was scored: the save only appended round 2.
    const { data: round1 } = await db
      .from('matches')
      .select('score1, score2, completed')
      .eq('tournament_id', event.id)
      .eq('round', 1)
    expect(round1).toEqual([{ score1: 14, score2: 10, completed: true }])
    expect(playerErrors).toEqual([])
  } finally {
    await playerCtx.close()
    await cleanUp(() => deleteEvent({ id: event.id }))
  }
})
