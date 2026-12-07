import { PageHeader } from '../../components/ui/PageHeader'
import { AlertBox } from '../../components/ui/AlertBox'
import { useConfirm } from '../../lib/confirmBus'
import { SitePhotoSlotCard } from './SitePhotoSlotCard'
import { sitePhotoUrl } from './sitePhotoQueries'
import { SITE_PHOTO_SLOTS, type SitePhotoSlot } from './sitePhotos'
import { useRemoveSitePhoto, useSaveSitePhoto, useSitePhotos } from './useSitePhotos'

/** Admin-only: the fixed photo slots of the public site. */
export default function SitePhotosPage() {
  const { data: photos, isError } = useSitePhotos()
  const savePhoto = useSaveSitePhoto()
  const removePhoto = useRemoveSitePhoto()
  const confirm = useConfirm()

  const handleRemove = async ({ id, label }: SitePhotoSlot) => {
    const confirmed = await confirm({
      title: 'Remove photo?',
      message: `The ${label.toLowerCase()} comes off the public site.`,
      confirmLabel: 'Remove',
      destructive: true,
    })
    if (confirmed) await removePhoto.mutateAsync({ slot: id })
    return confirmed
  }

  return (
    <div className="-mx-4">
      <PageHeader title="Site photos" backLink={{ to: '/admin', label: 'Admin' }} />
      <div className="px-4 pt-4 pb-6 space-y-5">
        <AlertBox variant="info" title="These photos are public">
          Anyone can see them on padelobsters.nl. Only use photos that everyone in them is happy to
          have online. Location data is removed on upload.
        </AlertBox>
        {isError && (
          <AlertBox variant="error">Couldn't load the photos. Reload to try again.</AlertBox>
        )}
        {photos &&
          SITE_PHOTO_SLOTS.map((slot) => {
            const photo = photos[slot.id]
            return (
              <SitePhotoSlotCard
                key={slot.id}
                slot={slot}
                photo={photo}
                photoUrl={photo && sitePhotoUrl({ path: photo.small })}
                onSave={({ alt, file }) => savePhoto.mutateAsync({ slot: slot.id, alt, file })}
                onRemove={() => handleRemove(slot)}
              />
            )
          })}
      </div>
    </div>
  )
}
