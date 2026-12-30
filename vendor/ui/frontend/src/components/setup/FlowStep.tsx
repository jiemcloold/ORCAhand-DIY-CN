import { localize } from '../../i18n/localize'
// One tile of the Setup flow: numbered badge, title, a status chip, an info
// note and an optional settings drawer. The body carries the step's controls.

import { useState, type ReactNode } from 'react'
import { HoverNote } from '../common/HoverNote'

export type StepState = 'done' | 'next' | 'todo' | 'running' | 'warn'

const MARK: Record<StepState, string | null> = {
  done: '✓',
  running: '●',
  warn: '!',
  next: null,
  todo: null,
}

export function FlowStep({
  n,
  title,
  state,
  chip,
  info,
  settings,
  children,
}: {
  n: number
  title: string
  state: StepState
  chip?: ReactNode
  info: ReactNode
  settings?: ReactNode
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  return (
    <section className={`flow-step ${state}`}>
      <header className="flow-step-head">
        <span className="flow-step-num">{localize(MARK[state] ?? n)}</span>
        <span className="flow-step-title">{localize(title)}</span>
        {localize(chip !== undefined && <span className="flow-chip">{localize(chip)}</span>)}
        <span className="flow-step-tools">
          <HoverNote label="">{localize(info)}</HoverNote>
          {localize(settings && (
            <button
              type="button"
              className={`flow-settings-toggle${open ? ' on' : ''}`}
              title={localize("Additional settings")}
              aria-expanded={open}
              onClick={() => setOpen((o) => !o)}
            >
              <span>更多设置</span>
              <span aria-hidden="true">⚙</span>
            </button>
          ))}
        </span>
      </header>
      <div className="flow-step-body">{localize(children)}</div>
      {localize(settings && open && <div className="flow-settings">{localize(settings)}</div>)}
    </section>
  )
}

// A row title inside a step, its explanation behind the (i) on hover.
export function FlowRowTitle({ title, info }: { title: string; info: ReactNode }) {
  return (
    <div className="calib-step-title">
      <HoverNote label={title}>{localize(info)}</HoverNote>
    </div>
  )
}

export function FlowProgress({ value }: { value: number | null }) {
  if (value === null) return null
  return (
    <div className="setup-progress">
      <div
        className="setup-progress-fill"
        style={{ width: `${Math.min(Math.max(value, 0), 1) * 100}%` }}
      />
    </div>
  )
}

// Phase chip + detail for a running operation, in one compact line.
export function FlowRunning({
  phase,
  detail,
}: {
  phase: string | null
  detail: string | null
}) {
  return (
    <div className="flow-running">
      {localize(phase && <span className="phase-step active">{localize(phase)}</span>)}
      {localize(detail && <span className="flow-detail">{localize(detail)}</span>)}
    </div>
  )
}
