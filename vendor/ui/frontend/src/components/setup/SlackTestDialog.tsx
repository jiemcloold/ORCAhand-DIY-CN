import { localize } from '../../i18n/localize'
// Slack test: one joint at a time, the operator holds the finger so the joint
// cannot move while its motor winds each way at low current. Everything the
// spool turns is slack, shown with the ratchet clicks that take it up (rounded
// down, at most five a round); more than half a turn fails the joint and blocks
// calibration until the hand is tensioned and tested again. After the last
// joint the run waits on a review (Back tests it again); Close and On to
// tensioning finish it. On to tensioning opens guided tensioning at the
// ratchet with these clicks on a v2.1 hand, and on any other hand holds the
// motors for simple tensioning with the clicks listed. The tower shows the
// spools the way guided tensioning does.

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { api } from '../../api/rest'
import { EStopButton } from '../header/EStopButton'
import type { OperationSnapshot, SlackJoint, SlackStatus, SlackTestExtra, SpreadStatus } from '../../api/types'
import { useAppStore } from '../../state/appStore'
import { isOperationActive } from '../../state/operationStore'
import { isV21Family, useTensionFlow } from '../../state/tensionFlow'
import { failToBanner } from './setupUtils'
import { RunProgress } from './RunProgress'
import { TowerFaces } from './TowerFaces'
import type { SpoolMark } from './TowerPreview'
import { startAfter, startGuidedTension, startHoldTension } from './probeStart'

const label = (joint: string) => joint.replace('_', ' ')
const deg = (v: number | null | undefined) => (v == null ? '—' : `${v.toFixed(1)}°`)
const SPOOL: Record<SlackStatus, SpreadStatus> = { pass: 'pass', fail: 'slack', skipped: 'unscored' }
const WORD: Record<SlackStatus, string> = { pass: 'pass', fail: "too slack", skipped: 'skipped' }
const VERDICT: Record<SlackStatus, string> = { pass: 'ok', fail: 'over', skipped: 'none' }
const clicks = (n: number | null | undefined) => (n == null ? '·' : n === 0 ? 'none' : `~${n}`)
// Mirrors SLACK_MAX_CLICKS in orca_ui/hand/reference.py.
const MAX_CLICKS = 5

export function marksFromSlack(results: Record<string, SlackJoint>, joint: string | null, live: number | null): SpoolMark[] {
  return Object.entries(results).map(([j, r]) => ({
    joint: j,
    motor: r.motor ?? 0,
    status: r.status ? SPOOL[r.status] : j === joint ? 'unconfirmed' : 'unscored',
    fraction: null,
    tag: r.status ? `${(r.total_deg ?? 0).toFixed(0)}°` : j === joint && live != null ? `${live.toFixed(0)}°` : '…',
  }))
}

export function SlackTestDialog({ operation, onClose }: { operation: OperationSnapshot; onClose: () => void }) {
  const extra = operation.extra as SlackTestExtra | null
  const active = isOperationActive(operation)
  const results = extra?.results ?? {}
  const joint = extra?.joint ?? null
  const live = extra?.live ?? null
  const awaiting = active && operation.state === 'awaiting_input'
  const holding = awaiting && extra?.step === 'hold'
  const reviewing = awaiting && extra?.step === 'review'
  const finished = reviewing || extra?.step === 'done'
  const testing = active && extra?.step === 'testing' && joint != null
  const rows = Object.entries(results)
  const tested = rows.filter(([, r]) => r.status != null).length
  const failed = rows.filter(([, r]) => r.status === 'fail').map(([j]) => j)
  const skipped = rows.filter(([, r]) => r.status === 'skipped').map(([j]) => j)
  const skippedText = `${skipped.length} joint${skipped.length === 1 ? '' : 's'} skipped, not checked`
  const current = extra?.settings?.current_ma
  const perClick = extra?.deg_per_click ?? null
  const failedClicks = failed.map((j) => `${label(j)}${results[j].clicks ? ` ~${results[j].clicks} clicks` : ''}`)
  // One answer per prompt: the buttons lock until the next prompt arrives.
  const promptKey = awaiting ? [extra?.step, joint, tested].join('|') : null
  const [sentFor, setSentFor] = useState<string | null>(null)
  useEffect(() => {
    if (!awaiting) setSentFor(null)
  }, [awaiting])
  const [leaving, setLeaving] = useState(false)
  const locked = promptKey === null || sentFor === promptKey || leaving
  const answer = (value: string) => {
    setSentFor(promptKey)
    void api.operationInput(value).catch((error) => {
      setSentFor(null)
      failToBanner(error)
    })
  }
  const finish = () => (reviewing ? api.operationInput('Finish') : Promise.resolve())
  const close = () => {
    setLeaving(true)
    void finish().catch(failToBanner).finally(onClose)
  }
  const isV21 = isV21Family(useAppStore((s) => s.status?.hardware_version ?? null))
  const setHoldClicks = useTensionFlow((s) => s.setHoldClicks)
  const withClicks = rows.filter(([, r]) => (r.clicks ?? 0) > 0)
  const next = () => {
    if (isV21) {
      const ratchet = Object.fromEntries(withClicks.map(([j, r]) => [j, { pct: null, clicks: r.clicks }]))
      return startGuidedTension({ start_at: 'tension', ratchet_joints: ratchet })
    }
    setHoldClicks(Object.fromEntries(withClicks.map(([j, r]) => [j, r.clicks!])))
    return startHoldTension()
  }
  const toTensioning = () => {
    setLeaving(true)
    void finish()
      .then(() => startAfter(operation.run_id, next))
      .catch((error) => {
        setLeaving(false)
        failToBanner(error)
      })
  }

  return createPortal(
    <div className="gt-overlay" role="dialog" aria-modal="true" aria-label={localize("Slack test")}>
      <div className="gt-dialog">
        <header className="gt-header">
          <span className="gt-title">松绳检测</span>
          {localize(active && joint && <span className="setup-badge">{localize(label(joint))}</span>)}
          {localize(current != null && <span className="setup-badge auto">{localize(current)}{localize(" mA")}</span>)}
          <span className="gt-header-spacer" />
          <EStopButton />
          {localize(active && !reviewing ? (
            <>
              <button className="btn btn-secondary" title={localize("Keeps the run going")} onClick={onClose}>
                
                隐藏窗口（任务继续）
              </button>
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
            </>
          ) : (
            <button className="gt-close" aria-label={localize("Close")} title={localize("Close")} disabled={leaving} onClick={close}>
              ✕
            </button>
          ))}
        </header>
        <div className="gt-body single">
          <section className="gt-content gt-slack">
            {localize(rows.length > 0 && (
              <RunProgress done={tested} total={rows.length} label={active && joint ? label(joint) : undefined} />
            ))}
            {localize(operation.state === 'error' ? (
              <div className="gt-pane">
                <h3 className="gt-heading">已停止</h3>
                <p className="setup-copy">{localize(operation.error ?? "the run ended with an error")}  ——电机已关闭并卸力。</p>
              </div>
            ) : finished ? (
              <div className="gt-pane">
                <h3 className="gt-heading">
                  {localize(failed.length
                    ? `Too much slack on ${failed.length} joint${failed.length === 1 ? '' : 's'} — calibration blocked`
                    : skipped.length === 0
                      ? 'Every joint is within half a turn'
                      : skipped.length === rows.length
                        ? `No joint tested — ${skippedText}`
                        : `Every tested joint is within half a turn — ${skippedText}`)}
                </h3>
                {localize(failed.length > 0 && (
                  <div className="gt-warning slack-advice">
                    <b>张紧 {localize(failed.map(label).join(', '))}  请先手动收紧。</b>  按装配说明拆下顶部绕线轮，增加初始预紧量后重新安装。不要仅靠棘轮收掉这么多松绳，否则会加剧棘轮磨损。随后重新检测松绳。
                  </div>
                ))}
                <p className="setup-copy">
                  {localize(failed.length
                    ? `${failedClicks.join(', ')}: the spool turned more than half a turn before the tendons went taut.`
                    : skipped.length === rows.length
                      ? 'Nothing was measured.'
                      : 'Passed. The click counts are what the ratchet takes up of each joint’s slack, rounded down; go on to tensioning.')}{' '}
                  {skipped.length > 0 &&
                    `Not checked: ${skipped.map(label).join(', ')} — run the slack test on ${skipped.length === 1 ? 'it' : 'them'} before trusting ${skipped.length === 1 ? 'its' : 'their'} slack. `}
                  {perClick == null && 'The degrees one click takes up are not set yet, so no click counts are shown. '}
                  {reviewing ? 'Back tests the last joint again. ' : ''}Torque is off.
                </p>
                <div className="gt-actions">
                  {localize(reviewing && (
                    <button
                      className="btn btn-secondary"
                      disabled={locked}
                      title={localize("Discard the last joint's result and test it again")}
                      onClick={() => answer('Back')}
                    >
                      上一步
                    </button>
                  ))}
                  <button className="btn btn-secondary" disabled={leaving} onClick={close}>
                    关闭
                  </button>
                  <button
                    className="btn btn-primary"
                    disabled={leaving}
                    title={localize(isV21 ? "Guided tensioning at the ratchet step, with these clicks" : "Simple tensioning: the motors hold while you ratchet, with these clicks listed")}
                    onClick={toTensioning}
                  >
                    
                    进入张紧步骤
                  </button>
                </div>
              </div>
            ) : (
              <div className="gt-pane">
                <h3 className="gt-heading">
                  {localize(holding && joint
                    ? `Hold ${label(joint)}`
                    : testing
                      ? `Testing ${label(joint!)}${extra?.direction != null ? ` · winding ${extra.direction > 0 ? 'positive' : 'negative'}` : ''}`
                      : "Taking over the hand…")}
                </h3>
                {/* Both texts share one cell, so the dialog keeps its height when Test swaps them. */}
                <div className="slack-copy">
                  <p className={`setup-copy${holding ? '' : ' slack-copy-off'}`} aria-hidden={!holding}>
                    
                    请握住手指，使 {localize(joint ? label(joint) : "the joint")}  无法活动，然后点击“检测”。舵机{localize(' ')}
                    {localize((joint && results[joint]?.motor) ?? '?')}  将使用以下电流向两侧收线： {localize(current ?? '…')}{localize("  mA，直到绳索绷紧。请一直固定住此关节，直到页面显示下一个关节。\n                  ")}</p>
                  <p className={`setup-copy${holding ? ' slack-copy-off' : ''}`} aria-hidden={holding}>
                    {localize(testing ? "Keep holding the joint still." : '')}
                  </p>
                </div>
                <div className="gt-actions">
                  <button
                    className="btn btn-secondary"
                    disabled={!holding || locked || !extra?.can_back}
                    title={localize(extra?.can_back ? "Discard the previous joint's result and test it again" : "the first joint has no previous one")}
                    onClick={() => answer('Back')}
                  >
                    上一步
                  </button>
                  <button className="btn btn-secondary" disabled={!holding || locked} onClick={() => answer('Skip')}>
                    跳过
                  </button>
                  <button className="btn btn-primary" disabled={!holding || locked} onClick={() => answer("Test")}>
                    
                    检测
                  </button>
                </div>
              </div>
            ))}
            {localize(rows.length > 0 && (
              <TowerFaces
                marks={marksFromSlack(results, active ? joint : null, live)}
                joints={rows.map(([j]) => j)}
                head={['positive', 'negative', 'total', 'clicks', '']}
                columns="1fr 1fr 60px 50px 80px"
                activeJoints={new Set(active && joint ? [joint] : [])}
                row={(j) => {
                  const r = results[j]
                  const running = active && j === joint && r.status == null
                  return [
                    <span key="p">
                      {localize(r.plus_deg != null ? deg(r.plus_deg) : running && extra?.direction === 1 ? deg(live) : '·')}
                      {localize(r.plus_sense ? <small> {localize(r.plus_sense)}</small> : null)}
                    </span>,
                    <span key="m">
                      {localize(r.minus_deg != null ? deg(r.minus_deg) : running && extra?.direction === -1 ? deg(live) : '·')}
                      {localize(r.minus_sense ? <small> {localize(r.minus_sense)}</small> : null)}
                    </span>,
                    <span key="t" title={localize("the reference hand's slack on this joint")}>
                      {localize(r.status && r.status !== 'skipped' ? deg(r.total_deg) : '·')}
                      {localize(r.ref_deg != null && <small> / {localize(r.ref_deg.toFixed(0))}°</small>)}
                    </span>,
                    <span key="c" title={localize(perClick ? `${perClick}° per click, rounded down, at most ${MAX_CLICKS}` : "degrees per click not set")}>
                      {localize(clicks(r.clicks))}
                    </span>,
                    <span key="s" className={`probe-verdict ${r.status ? VERDICT[r.status] : 'none'}`}>
                      {localize(r.status ? WORD[r.status] : '·')}
                    </span>,
                  ]
                }}
              />
            ))}
            <p className="setup-copy dim">
              
              各绕线轮的舵机转动角度；测试电流为 {localize(current ?? '…')}{localize("  mA，并固定住对应关节。分别显示两个方向的转角，总和表示两根绳索分别绷紧之前的空转量。超过半圈（180°）则不通过。齿数表示收掉这些松绳所需的棘轮格数")}{localize(perClick ? ` at ${perClick}° each` : '')}，向下取整，每轮最多{localize(' ')}
              {localize(MAX_CLICKS)}  齿；下一次松绳检测会列出尚需收紧的齿数。
            </p>
          </section>
        </div>
      </div>
    </div>,
    document.body,
  )
}
