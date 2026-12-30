import { localize } from '../../i18n/localize'
import type { TeleopSnapshot } from '../../api/types'

const STATE_BADGE: Record<string, string> = {
  starting: 'starting',
  preview: 'preview',
  engaged: 'engaged',
  error: 'error',
}

export function TeleopStateBadge({ session }: { session: TeleopSnapshot }) {
  const label =
    session.state === 'engaged' && session.ramping
      ? 'engaging'
      : (STATE_BADGE[session.state] ?? session.state)
  return (
    <span className={`teleop-state-badge ${session.state}`}>{localize(label)}</span>
  )
}

export function TrackingDot({ session }: { session: TeleopSnapshot }) {
  const lost = session.tracking === 'lost'
  return (
    <span
      className={`tracking-dot${lost ? ' lost' : ''}`}
      title={localize(lost ? "tracking lost — holding last pose" : "tracking ok")}
    />
  )
}
