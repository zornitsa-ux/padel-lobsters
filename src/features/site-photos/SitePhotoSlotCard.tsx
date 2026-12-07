import { useEffect, useId, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { ImageIcon, ImagePlus, Save } from 'lucide-react'
import { ActionRow } from '../../components/ui/ActionRow'
import { AlertBox } from '../../components/ui/AlertBox'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import { Section } from '../../components/ui/Section'
import { TextButton } from '../../components/ui/TextButton'
import { errorMessage } from '../../lib/errors'
import { ALT_MAX_LENGTH, cleanAlt, type SitePhoto, type SitePhotoSlot } from './sitePhotos'

interface SitePhotoSlotCardProps {
  slot: SitePhotoSlot
  photo?: SitePhoto
  /** Public URL of the saved photo's small file. */
  photoUrl?: string
  /** `file` is null when only the description changed. */
  onSave: (input: { alt: string; file: File | null }) => Promise<void>
  /** Resolves false when the admin backed out, so the card keeps its edits. */
  onRemove: () => Promise<boolean>
}

function useObjectUrl({ file }: { file: File | null }) {
  const url = useMemo(() => (file ? URL.createObjectURL(file) : null), [file])
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url)
    },
    [url],
  )
  return url
}

/** One photo slot: the photo, its description, and the choose, save and remove actions. */
export function SitePhotoSlotCard({
  slot,
  photo,
  photoUrl,
  onSave,
  onRemove,
}: SitePhotoSlotCardProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const altId = useId()
  const [file, setFile] = useState<File | null>(null)
  const [altDraft, setAltDraft] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const chosenUrl = useObjectUrl({ file })

  const alt = altDraft ?? photo?.alt ?? ''
  const altText = cleanAlt({ alt })
  const changed = !!file || (!!photo && altText !== photo.alt)
  const canSave = changed && altText !== '' && !busy
  const preview = chosenUrl ?? photoUrl

  const run = async (action: () => Promise<boolean | void>) => {
    setBusy(true)
    setError('')
    try {
      if ((await action()) === false) return
      setFile(null)
      setAltDraft(null)
    } catch (err) {
      setError(errorMessage(err, 'Something went wrong. Try again.'))
    } finally {
      setBusy(false)
    }
  }

  const handlePick = (event: ChangeEvent<HTMLInputElement>) => {
    setFile(event.target.files?.[0] ?? null)
    // So picking the same file again still fires a change.
    event.target.value = ''
  }

  return (
    <Section title={slot.label} description={slot.hint} level={3}>
      <div className="card space-y-3">
        {preview ? (
          <img src={preview} alt={altText} className="w-full h-auto rounded-xl" />
        ) : (
          <EmptyState variant="inline" icon={<ImageIcon />} title="No photo yet" />
        )}
        {file && <p className="caption">New photo chosen. It goes live when you save.</p>}

        <div>
          <label className="label" htmlFor={altId}>
            Describe the photo
          </label>
          <input
            id={altId}
            className="input"
            maxLength={ALT_MAX_LENGTH}
            placeholder="Twenty players smiling on court after a tournament"
            value={alt}
            onChange={(e) => setAltDraft(e.target.value)}
          />
          <p className="caption mt-1.5">
            Read out by screen readers and shown when the photo can't load. Needed to save.
          </p>
        </div>

        {error && (
          <AlertBox variant="error" size="sm">
            {error}
          </AlertBox>
        )}

        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          className="hidden"
          aria-label={`${slot.label} file`}
          onChange={handlePick}
        />
        <ActionRow>
          <Button
            variant="secondary"
            icon={<ImagePlus />}
            disabled={busy}
            onClick={() => inputRef.current?.click()}
          >
            {photo || file ? 'Replace photo' : 'Choose photo'}
          </Button>
          <Button
            icon={<Save />}
            disabled={!canSave}
            onClick={() => run(() => onSave({ alt, file }))}
          >
            {busy ? 'Saving...' : 'Save'}
          </Button>
        </ActionRow>
        {photo && (
          <TextButton tone="destructive" disabled={busy} onClick={() => run(onRemove)}>
            Remove photo
          </TextButton>
        )}
      </div>
    </Section>
  )
}
