import { localize } from '../../i18n/localize'
// Supervisor/operation event log: status transitions, backend errors, and
// operation terminals accumulated client-side (bounded, newest first).

import { useEventLogStore } from '../../state/eventLogStore'
import { Panel } from '../common/Panel'

const KIND_COLOR: Record<string, string> = {
  status: 'var(--accent)',
  error: 'var(--err)',
  operation: 'var(--purple)',
}

export function EventLog() {
  const events = useEventLogStore((s) => s.events)
  const clear = useEventLogStore((s) => s.clear)

  const toolbar = (
    <button
      className="btn btn-secondary"
      disabled={events.length === 0}
      onClick={clear}
    >
      清除
    </button>
  )

  return (
    <Panel title={localize("Event Log")} toolbar={toolbar}>
      {localize(events.length === 0 ? (
        <div style={{ fontSize: 10, color: 'var(--dimmer)' }}>
          
          暂无事件；状态变化、错误和任务结果将在此显示
        </div>
      ) : (
        <div className="event-log">
          {localize(events
            .slice()
            .reverse()
            .map((event) => (
              <div key={event.id} className="event-log-line">
                <span className="event-time">
                  {localize(new Date(event.t).toLocaleTimeString())}
                </span>
                <span
                  className="event-kind"
                  style={{ color: KIND_COLOR[event.kind] }}
                >
                  {localize(event.kind)}
                </span>
                <span className="event-text">{localize(event.text)}</span>
              </div>
            )))}
        </div>
      ))}
    </Panel>
  )
}
