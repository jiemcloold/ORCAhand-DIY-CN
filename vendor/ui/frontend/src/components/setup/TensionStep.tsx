import { localize } from '../../i18n/localize'
// Step 1: the slack test (each joint held, at most half a turn of slack, with
// the clicks that slack needs), then the tensioning. v2.1 hands get guided
// tensioning (move each finger against the holding motors, then ratchet the
// listed spools) and simple tensioning below it; v2.0 and unknown hands get
// simple tensioning only (the motors hold, you ratchet). Both aim a little
// loose: the tension sweep after calibration counts the clicks still missing.
// Currents and pull are adjusted inside the dialogs, which live in TensionDialogs.

import { useEffect, useState } from 'react'
import type { SlackJoint, TensionProgress } from '../../api/types'
import { useAppStore } from '../../state/appStore'
import {
  isOperationActive,
  useOperationStore,
  useStartGate,
} from '../../state/operationStore'
import { formatHardwareVersion, isV21Family, useTensionFlow } from '../../state/tensionFlow'
import { FlowRowTitle, FlowStep, type StepState } from './FlowStep'
import { jointGroup, loadPassFractions } from './guidedSettings'
import { failToBanner, shortDate } from './setupUtils'
import { SLACK_HINT, startGuidedTension, startSlackTest } from './probeStart'

const GUIDED_INFO =
  "Finger by finger: the motors hold the pose at low current and you drive each joint by hand to both ends against their resistance, while the console scores how far each spool followed. Then ratchet the listed spools by the clicks shown, aiming a little loose; the tension sweep after calibration counts the rest."
const SIMPLE_INFO =
  "The v2.0 protocol: activate the current so the motors hold every tendon, then ratchet each top spool clockwise until it clicks, aiming a little loose. Nothing is scored."

export function TensionStep({ state }: { state: StepState }) {
  const gate = useStartGate('motors')
  const handInfo = useAppStore((s) => s.handInfo)
  const version = useAppStore((s) => s.status?.hardware_version ?? null)
  const operation = useOperationStore((s) => s.operation)
  const running =
    (operation?.kind === 'tension' || operation?.kind === 'guided_tension') &&
    isOperationActive(operation)

  const isV21 = isV21Family(version)
  const openHold = useTensionFlow((s) => s.openHold)
  const dismiss = useTensionFlow((s) => s.dismiss)
  // Restart wipes the saved scores, so it takes a second click to confirm.
  const [confirmRestart, setConfirmRestart] = useState(false)
  const slackCurrentMa = useTensionFlow((s) => s.slackCurrentMa)
  const setSlackCurrentMa = useTensionFlow((s) => s.setSlackCurrentMa)
  const slackCurrent = handInfo?.slack_current ?? null
  const slackCurrentChoice =
    slackCurrentMa !== null && slackCurrent?.choices_ma.includes(slackCurrentMa)
      ? slackCurrentMa
      : (slackCurrent?.default_ma ?? null)
  const slackTest = handInfo?.slack_test ?? null
  const slackBlock = slackTest?.block ?? null
  const slackRows = slackTest ? Object.values(slackTest.results) : []
  const slackTested = slackRows.filter((r) => r.status !== 'skipped')
  const slackSkipped = slackRows.length - slackTested.length
  const slackMax = Math.max(0, ...slackTested.map((r) => r.total_deg ?? 0))
  const slackClicks = slackTest ? clicksText(slackTest.results) : ''
  const runningKind = operation && isOperationActive(operation) ? operation.kind : null
  // A test whose every joint was skipped measured nothing: it does not count as done.
  const slackNone = !!slackTest && slackTested.length === 0
  const slackState = slackBlock ? 'warn' : slackTest && !slackNone ? 'done' : 'next'
  const tensionState = slackBlock ? 'todo' : 'next'
  useEffect(() => {
    if (!confirmRestart) return
    const timer = window.setTimeout(() => setConfirmRestart(false), 4000)
    return () => window.clearTimeout(timer)
  }, [confirmRestart])

  // Guided tensioning is scored against the v2.1 travel baseline: v2.1 hands only.
  const guided = isV21 && handInfo?.guided_tension !== false
  const progress = guided
    ? (handInfo?.tension_progress ?? null)
    : null
  const last = handInfo?.last_tension ?? null
  const blocked = gate.blocked
  const blockedReason = gate.reason ?? undefined
  // The hand family's currents; the guided dialog adjusts them during the run.
  const startGuided = (resume: boolean) => void startGuidedTension({ resume }).catch(failToBanner)

  const chip = progress ? (
    <ProgressChip progress={progress} />
  ) : last ? (
    <span
      title={localize(`Last tensioned ${new Date(last.completed_at).toLocaleString()} (${
        last.mode === 'hold' ? "hold and ratchet" : `guided, ${last.rounds ?? '?'} round${last.rounds === 1 ? '' : 's'}`
      })`)}
    >
      {localize(shortDate(last.completed_at))}
    </span>
  ) : undefined

  return (
    <FlowStep
      n={1}
      title={localize("Tension")}
      state={running ? 'running' : state}
      chip={chip}
      info={
        guided
          ? "Slack test first, then guided tensioning (range-check every finger, ratchet the listed spools) or simple tensioning (the motors hold, you ratchet every top spool until it clicks)."
          : `Slack test first, then simple tensioning: the motors hold, you ratchet every top spool until it clicks. A ${formatHardwareVersion(version)} hand has no guided tensioning.`
      }
    >
      {localize(running ? (
        <button className="btn btn-primary" onClick={() => dismiss(null)}>
          返回当前任务
        </button>
      ) : (
        <div className="calib-steps">
          <div className={`calib-step ${slackState}`}>
            <span className="calib-step-num">{localize(slackState === 'done' ? '✓' : slackState === 'warn' ? '!' : 'a')}</span>
            <span>
              <FlowRowTitle title={localize("Slack test")} info={SLACK_HINT} />
              {localize(slackTest && (
                <div className="calib-step-note">
                  {localize(slackBlock
                    ? `${slackBlock}${slackClicks ? ` · ${slackClicks}` : ''}`
                    : slackNone
                    ? `nothing tested ${shortDate(slackTest.recorded_at)} · all ${slackSkipped} joints skipped`
                    : `${slackSkipped ? `${slackSkipped} skipped, the rest passed` : 'passed'} ${shortDate(slackTest.recorded_at)} · most slack ${slackMax.toFixed(0)}°${slackClicks ? ` · ${slackClicks}` : ''}`)}
                </div>
              ))}
            </span>
            <span className="calib-step-actions">
              {localize(slackCurrent && (
                <label className="flow-field" title={localize("The winding current: enough to turn the spool through its slack against the held joint")}>
                  <span>{localize("at")}</span>
                  <select value={slackCurrentChoice ?? undefined} onChange={(e) => setSlackCurrentMa(Number(e.target.value))}>
                    {localize(slackCurrent.choices_ma.map((v) => (
                      <option key={v} value={v}>
                        {localize(v)}{localize(" mA\n                      ")}</option>
                    )))}
                  </select>
                </label>
              ))}
              <button
                className={`btn ${slackState === 'done' ? 'btn-secondary' : 'btn-primary'}`}
                disabled={gate.blocked}
                title={localize(gate.reason ?? SLACK_HINT)}
                onClick={() => void startSlackTest(slackCurrentChoice === null ? {} : { current_ma: slackCurrentChoice }).catch(failToBanner)}
              >
                {localize(runningKind === 'slack_test' ? "Running…" : slackTest ? "Slack test again" : "Slack test")}
              </button>
            </span>
          </div>
          {localize(guided && (
            <div className={`calib-step ${tensionState}`}>
              <span className="calib-step-num">{localize("b")}</span>
              <span>
                <FlowRowTitle title={localize("Guided tensioning")} info={GUIDED_INFO} />
                {localize(slackBlock && <div className="calib-step-note">请先通过松绳检测</div>)}
              </span>
              <span className="calib-step-actions">
                {localize(progress && (
                  <button
                    className={`btn ${confirmRestart ? 'btn-danger' : 'btn-secondary'}`}
                    disabled={blocked || !!slackBlock}
                    title={localize("Forget the saved scores and check every joint again")}
                    onClick={() => {
                      if (!confirmRestart) return setConfirmRestart(true)
                      setConfirmRestart(false)
                      startGuided(false)
                    }}
                  >
                    {localize(confirmRestart ? "Erase saved scores?" : "Restart")}
                  </button>
                ))}
                <button
                  className="btn btn-primary"
                  disabled={blocked || !!slackBlock}
                  title={localize(blockedReason ?? slackBlock ?? undefined)}
                  onClick={() => startGuided(true)}
                >
                  {localize(progress ? "Continue" : "Start")}
                </button>
              </span>
            </div>
          ))}
          <div className="calib-step next">
            <span className="calib-step-num">{localize(guided ? 'c' : 'b')}</span>
            <span>
              <FlowRowTitle title={localize("Simple tensioning")} info={SIMPLE_INFO} />
            </span>
            <span className="calib-step-actions">
              <button
                className={`btn ${guided ? 'btn-secondary' : 'btn-primary'}`}
                disabled={gate.blocked}
                title={localize(gate.reason ?? undefined)}
                onClick={() => openHold(operation?.run_id ?? null)}
              >
                启动
              </button>
            </span>
          </div>
        </div>
      ))}
    </FlowStep>
  )
}

// The joints whose slack still needs clicks: "index mcp ~3 clicks, …".
function clicksText(results: Record<string, SlackJoint>): string {
  return Object.entries(results)
    .filter(([, r]) => (r.clicks ?? 0) > 0)
    .sort(([, a], [, b]) => (b.clicks ?? 0) - (a.clicks ?? 0))
    .map(([joint, r]) => `${joint.replace('_', ' ')} ~${r.clicks} click${r.clicks === 1 ? '' : 's'}`)
    .join(', ')
}

function ProgressChip({ progress }: { progress: TensionProgress }) {
  const passes = loadPassFractions()
  const joints = Object.entries(progress.best ?? {})
  const passed = joints.filter(([joint, f]) => f >= passes[jointGroup(joint)]).length
  return (
    <span title={localize(`${progress.rounds} round${progress.rounds === 1 ? '' : 's'}`)}>
      {localize(passed)}/{localize(joints.length)}
    </span>
  )
}
