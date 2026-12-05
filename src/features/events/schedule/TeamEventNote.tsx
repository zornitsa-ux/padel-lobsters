export const TEAM_EVENT_NOTE = "The Americano schedule generator doesn't run on team events."

export default function TeamEventNote() {
  return <p className="card text-sm text-lob-muted">{TEAM_EVENT_NOTE}</p>
}
