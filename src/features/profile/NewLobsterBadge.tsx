import { Badge } from '../../components/ui/Badge'

export const NEW_LOBSTER_LINE = 'First event, say hi!'

/** The first-event marker (DESIGN §5). It never says anything about level. */
export function NewLobsterBadge() {
  return <Badge tone="accent" label="🦞 New Lobster" title={NEW_LOBSTER_LINE} />
}
