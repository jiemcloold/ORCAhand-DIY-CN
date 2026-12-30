import { localize } from '../../i18n/localize'
// Simple tensioning, the v2.0 protocol (the Tension step's third row): activate
// the current so the motors hold every tendon taut, then ratchet the spools.
// Nothing is scored. Shown for any running "tension" operation not started
// from the sweep dialog, so the same hand always gets the same steps.

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { api } from '../../api/rest'
import { EStopButton } from '../header/EStopButton'
import type { OperationSnapshot } from '../../api/types'
import { isOperationActive, useStartGate } from '../../state/operationStore'
import { DEFAULT_OFFSET_DEG, EXTRA_DEG, PULL_MORE, useTensionFlow } from '../../state/tensionFlow'
import { failToBanner } from './setupUtils'

type HoldStep = 'activate' | 'ratchet' | 'done'

const STEPS: { key: HoldStep; title: string; note: string }[] = [
  { key: 'activate', title: "Tension the hand", note: "motors take up the slack" },
  { key: 'ratchet', title: "Ratchet the spools", note: "clockwise until it clicks" },
  { key: 'done', title: "Done", note: "torque off" },
]

export function HoldTensionDialog({
  operation,
  onClose,
}: {
  operation: OperationSnapshot | null
  onClose: () => void
}) {
  const gate = useStartGate('motors')
  const wind = useTensionFlow((s) => s.wind)
  const setWind = useTensionFlow((s) => s.setWind)
  const holdClicks = useTensionFlow((s) => s.holdClicks)
  const listed = Object.entries(holdClicks ?? {}).sort(([, a], [, b]) => b - a)
  const active = operation !== null && isOperationActive(operation)
  const holding = active && operation.state === 'awaiting_input'
  const runStep: HoldStep = operation === null ? 'activate' : active && holding ? 'ratchet' : active ? 'activate' : 'done'
  // Jumping back to "Tension the hand" re-activates: a holding run is released first.
  const [again, setAgain] = useState(false)
  const [restarting, setRestarting] = useState(false)
  useEffect(() => setAgain(false), [operation?.run_id])
  const step: HoldStep = again ? 'activate' : runStep
  const stepIndex = STEPS.findIndex((s) => s.key === step)

  const activate = () =>
    void api.operationStart('tension', { move_motors: wind, offset_deg: DEFAULT_OFFSET_DEG }).catch(failToBanner)
  const release = () => void api.operationInput('Release').catch(failToBanner)
  const activateAgain = () => {
    setRestarting(true)
    void api.operationStop().catch((error) => {
      setRestarting(false)
      failToBanner(error)
    })
  }
  useEffect(() => {
    if (restarting && !active) {
      setRestarting(false)
      activate()
    }
  }, [restarting, active])
  const pulled = (operation?.extra as { pulled_deg?: number } | null)?.pulled_deg ?? null
  // Locked until the pull it asked for has been reported, so a double click pulls once.
  const [pullSentAt, setPullSentAt] = useState<number | null | undefined>(undefined)
  const pulling = pullSentAt !== undefined && pullSentAt === pulled
  const pullMore = () => {
    setPullSentAt(pulled)
    void api.operationInput(PULL_MORE).catch((error) => {
      setPullSentAt(undefined)
      failToBanner(error)
    })
  }
  // A cancelled hold also ends "done", but without a result.
  const released = (operation?.result as { released?: boolean } | null)?.released === true
  const primary =
    step === 'activate' && !active ? activate
      : step === 'activate' && again && !restarting ? activateAgain
        : step === 'ratchet' ? release : null

  useEffect(() => {
    if (!primary || (step === 'activate' && !active && gate.blocked)) return
    const onKey = (e: KeyboardEvent) => {
      // A focused button answers Enter itself.
      if (e.key === 'Enter' && !e.repeat && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault()
        primary()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [primary, step, active, gate.blocked])

  return createPortal(
    <div className="gt-overlay" role="dialog" aria-modal="true" aria-label={localize("Tensioning")}>
      <div className="gt-dialog compact">
        <header className="gt-header">
          <span className="gt-title">正在张紧</span>
          <span className="gt-header-spacer" />
          <EStopButton />
          {localize(active ? (
            <button
              className="btn btn-secondary"
              title={localize("Stop the run and close")}
              onClick={() => {
                void api.operationStop().catch(failToBanner)
                onClose()
              }}
            >
              取消
            </button>
          ) : (
            <button className="gt-close" aria-label={localize("Close")} title={localize("Close")} onClick={onClose}>
              ✕
            </button>
          ))}
        </header>
        <div className="gt-body">
          <nav className="gt-steps">
            {localize(STEPS.map((s, i) => {
              const jump =
                s.key === 'activate' && runStep !== 'activate' && !again ? () => setAgain(true)
                  : s.key === 'ratchet' && again && holding && !restarting ? () => setAgain(false)
                    : null
              return (
                <div
                  key={s.key}
                  className={`gt-step${i === stepIndex ? ' active' : i < stepIndex ? ' done' : ''}${jump ? ' jump' : ''}`}
                  role={jump ? 'button' : undefined}
                  title={localize(jump ? `Go to ${s.title.toLowerCase()}` : undefined)}
                  onClick={jump ?? undefined}
                >
                  <span className="gt-step-num">{localize(i < stepIndex ? '✓' : i + 1)}</span>
                  <span>
                    <div className="gt-step-title">{localize(s.title)}</div>
                    <div className="gt-step-note">{localize(s.note)}</div>
                  </span>
                </div>
              )
            }))}
          </nav>
          <section className="gt-content">
            {localize(step === 'activate' && (
              <div className="gt-pane">
                <h3 className="gt-heading">收紧机械手绳索</h3>
                <p className="setup-copy">
                  {localize(wind
                    ? "开启电流后，先让所有手指到达机械限位再返回，随后" +
                      `(the tendons seat), then slowly turns the finger motors ${DEFAULT_OFFSET_DEG}° ` +
                      "逆时针转动并保持位置，给底部绕线轮施加张力。"
                    : `Activating the current makes every finger motor slowly turn ${DEFAULT_OFFSET_DEG}° ` +
                      "逆时针转动并保持位置，给底部绕线轮施加张力。此模式不会" +
                      "先让手指运动到限位。")}{localize(' ')}
                  
                  舵机收线时，请勿将手指放入机械手的活动范围。
                </p>
                {localize((!active || again) && (
                  <label className="joint-check" title={localize("Drive every finger to its hard stops and back before holding")}>
                    <input type="checkbox" checked={wind} onChange={(e) => setWind(e.target.checked)} />
                    
                    先收线，让关节运动到机械限位
                  </label>
                ))}
                {localize(again && holding && (
                  <p className="setup-copy">先让舵机卸力，然后重新通电保持位置。</p>
                ))}
                {localize(active && !again && (
                  <p className="setup-copy">
                    {localize(operation.phase ?? 'starting')}
                    {localize(operation.detail ? ` — ${operation.detail}` : '')}…
                  </p>
                ))}
                {localize(!active && gate.blocked && gate.reason && (
                  <div className="gt-warning">{localize(gate.reason)}</div>
                ))}
              </div>
            ))}
            {localize(step === 'ratchet' && (
              <div className="gt-pane">
                <h3 className="gt-heading">用棘轮工具转动绕线轮</h3>
                <p className="setup-copy">
                  
                  舵机正在保持位置{localize(pulled ? `, turned ${pulled}° counterclockwise` : '')}。逐根手指操作，用棘轮工具顺时针转动顶部绕线轮，直到卡入下一齿。如果底部绕线轮的绳索仍不够紧，可再收线 {localize(EXTRA_DEG)}度。所有绕线轮的绳索收紧后，让舵机卸力。
                </p>
                {localize(holdClicks && (
                  <p className="setup-copy">
                    {localize(listed.length
                      ? `The slack test lists ${listed.map(([j, n]) => `${j.replace('_', ' ')} ~${n} click${n === 1 ? '' : 's'}`).join(', ')}: turn those spools by that much first, stopping early if a tendon feels firm.`
                      : "The slack test lists no clicks: every spool is within one click.")}
                  </p>
                ))}
              </div>
            ))}
            {localize(step === 'done' && operation && (
              <div className="gt-pane">
                <h3 className="gt-heading">
                  {localize(operation.state === 'error' ? "Stopped" : released ? 'Tensioned' : "Cancelled")}
                </h3>
                <p className="setup-copy">
                  {localize(operation.state === 'error'
                    ? `${operation.error ?? "the run ended with an error"} — torque is off.`
                    : released
                      ? "Motors released and torque is off. Next: calibrate, then the tension sweep says which spools still need the ratchet."
                      : "Torque is off. Nothing was recorded.")}
                </p>
              </div>
            ))}
            {localize(primary && (
              <div className="gt-actions">
                {localize(step === 'ratchet' && (
                  <button className="btn btn-secondary" disabled={pulling} onClick={pullMore}>
                    
                    再收线 {localize(EXTRA_DEG)}度
                  </button>
                ))}
                <button
                  className="btn btn-primary"
                  disabled={step === 'activate' && !active && gate.blocked}
                  title={localize(step === 'activate' ? (gate.reason ?? undefined) : undefined)}
                  onClick={primary}
                >
                  {localize(step === 'activate' ? (active ? "Release & activate again" : "Activate current") : "Done — release motors")}
                  <span className="gt-key">↵</span>
                </button>
              </div>
            ))}
          </section>
        </div>
      </div>
    </div>,
    document.body,
  )
}
