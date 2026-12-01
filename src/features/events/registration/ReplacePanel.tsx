import { useState } from 'react'
import type { Player } from '../../../lib/normalise'
import type { DisplayName } from './utils'
import PlayerPicker from './PlayerPicker'
import { NoLevelField } from './LevelField'
import { isLevelGiven, levelConfirmLine } from './levelHelpers'
import { useSaveLevels } from './useSaveLevels'
import { useAdminLevelCheck } from '../../levelling/useAdminLevelCheck'
import { useConfirmOnBehalf } from '../../../lib/confirmOnBehalf'
import { useToast } from '../../../lib/toastBus'
import { useReplacePlayer } from '../useReplacePlayer'
import { REPLACE_MESSAGES, replacedMessage } from '../replaceMessages'
import { ActionRow } from '../../../components/ui/ActionRow'
import { Button } from '../../../components/ui/Button'
import { TextButton } from '../../../components/ui/TextButton'
import { AlertBox } from '../../../components/ui/AlertBox'

interface ReplacePanelProps {
  tournamentId: string
  eventName: string
  outPlayer: Player
  /** Active members who could step in. */
  candidates: Player[]
  displayName: DisplayName
  onClose: () => void
}

/**
 * From the lock, a member or a guest takes a registered player's place in
 * their unscored matches (event-system DESIGN §8, C-8). Confirmed naming both.
 */
export default function ReplacePanel({
  tournamentId,
  eventName,
  outPlayer,
  candidates,
  displayName,
  onClose,
}: ReplacePanelProps) {
  const confirmOnBehalf = useConfirmOnBehalf()
  const { showToast } = useToast()
  const replace = useReplacePlayer()
  const needsLevel = useAdminLevelCheck()
  const saveLevels = useSaveLevels()
  const [mode, setMode] = useState<'member' | 'guest'>('member')
  const [selectedId, setSelectedId] = useState('')
  const [level, setLevel] = useState('')
  const [guestName, setGuestName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const picked = candidates.find((p) => p.id === selectedId)
  const levelAsked = mode === 'member' && !!picked && needsLevel({ player: picked })
  const guest = guestName.trim().replace(/\s+/g, ' ')
  const ready =
    mode === 'guest' ? guest !== '' : !!picked && (!levelAsked || isLevelGiven({ level }))
  const outName = displayName(outPlayer)
  const inName = mode === 'guest' ? guest : picked ? displayName(picked) : ''

  const submit = async () => {
    const ok = await confirmOnBehalf({
      title: 'Replace this player?',
      lines: [
        `Out: ${outName}`,
        `In: ${inName}${mode === 'guest' ? ' (guest)' : ''}`,
        ...(levelAsked ? [levelConfirmLine({ label: 'Level', level })] : []),
        `Event: ${eventName}`,
      ],
      confirmLabel: 'Replace',
    })
    if (!ok) return
    setBusy(true)
    setError('')
    try {
      if (
        levelAsked &&
        picked &&
        !(await saveLevels({
          levels: [{ playerId: picked.id, name: inName, level }],
          outcome: 'nobody was replaced',
        }))
      )
        return
      const result = await replace({
        tournamentId,
        outPlayerId: outPlayer.id,
        ...(mode === 'guest' ? { guestName: guest } : { inPlayerId: selectedId }),
      })
      if (result.status !== 'replaced') {
        setError(REPLACE_MESSAGES[result.status])
        return
      }
      showToast({
        variant: 'success',
        message: replacedMessage({
          outName,
          inName,
          matches: result.replacedMatches,
          noShow: result.noShow,
        }),
      })
      onClose()
    } catch {
      setError(REPLACE_MESSAGES.error)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm font-semibold text-lob-slate">Who takes {outName}&apos;s place?</p>
      {mode === 'member' ? (
        <>
          <PlayerPicker
            players={candidates}
            selectedId={selectedId}
            onSelect={(id) => {
              setSelectedId(id)
              setLevel('')
            }}
            displayName={displayName}
          />
          {picked && levelAsked && (
            <NoLevelField name={displayName(picked)} value={level} onChange={setLevel} />
          )}
          <TextButton onClick={() => setMode('guest')}>Add a guest instead →</TextButton>
        </>
      ) : (
        <>
          <label className="block text-xs font-semibold text-lob-muted">
            Guest&apos;s first name
            <input
              className="input py-2 text-sm mt-1"
              value={guestName}
              onChange={(e) => setGuestName(e.target.value)}
              maxLength={100}
              autoComplete="off"
            />
          </label>
          <TextButton onClick={() => setMode('member')}>← Pick a member instead</TextButton>
        </>
      )}
      {error && (
        <AlertBox variant="error" size="sm">
          {error}
        </AlertBox>
      )}
      <ActionRow>
        <Button variant="neutral" onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button onClick={() => void submit()} disabled={!ready || busy}>
          {busy ? 'Replacing…' : 'Replace'}
        </Button>
      </ActionRow>
    </div>
  )
}
