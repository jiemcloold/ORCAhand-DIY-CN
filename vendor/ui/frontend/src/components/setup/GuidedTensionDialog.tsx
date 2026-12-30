import { localize } from '../../i18n/localize'
// Guided tensioning as an installer-style dialog over the console. The
// operation drives the steps (centre → range check → score → tension, per
// round); this mirrors its snapshot and answers its prompts. Enter takes the
// primary answer. The dialog outlives the run until closed, so the final
// score stays readable.
//
// The run's scoring (extra.scoring) picks what the rows say: fraction scoring
// shows percent of the expected travel with kept scores; slack scoring shows
// the slack in motor degrees and the ends reached. The ratchet step lists the
// clicks each joint's missing travel needs, rounded down, so a round aims a
// little loose; the tension sweep after calibration counts the last clicks.

import { lazy, Suspense, useEffect, useMemo, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { api } from '../../api/rest'
import { EStopButton } from '../header/EStopButton'
import type {
  GuidedTensionExtra,
  ModelMetadata,
  MotorSpread,
  OperationSnapshot,
  SpreadStatus,
  TensionStep,
  RangeStage,
} from '../../api/types'
import { useAppStore } from '../../state/appStore'
import { ErrorBoundary } from '../common/ErrorBoundary'
import { isOperationActive } from '../../state/operationStore'
import { EXTRA_DEG, PULL_MORE } from '../../state/tensionFlow'
import type { PreviewMode } from './TensionPreview'
import { TowerFaces } from './TowerFaces'
import {
  DEFAULT_PASS,
  DEFAULT_PASS_SLACK,
  PASS_BOUNDS_DEG,
  PASS_BOUNDS_PCT,
  PASS_GROUPS,
  savePassFractions,
  savePassSlack,
  type PassFractions,
  type PassSlack,
} from './guidedSettings'

const TensionPreview = lazy(() =>
  import('./TensionPreview').then((m) => ({ default: m.TensionPreview })),
)

// The loop as the sidebar shows it: ratchet → move each finger → score, and round again.
const BEFORE_STAGES: { key: TensionStep; title: string; note: string }[] = [
  { key: 'tension', title: "Ratchet", note: "the listed spools" },
]
const AFTER_STAGES: { key: TensionStep; title: string; note: string }[] = [
  { key: 'score', title: "Score", note: "range check scored" },
]

function fail(error: unknown) {
  useAppStore.getState().setError(String((error as Error).message ?? error))
}

const answer = (option: string) => void api.operationInput(option).catch(fail)
const GOTO = 'goto:'

const previewUnavailable = (error: Error) => (
  <div className="gt-preview" title={localize(error.message)}>
    
    此窗口无法显示三维预览，仍可按步骤操作。
  </div>
)

function fixedHolds(extra: GuidedTensionExtra): string {
  const fixed = Object.entries(extra.hold_fixed ?? {}).filter(([j]) => extra.stage?.joints.includes(j))
  return fixed.map(([j, ma]) => `, ${j.replace('_', ' ')} at ${ma} mA`).join('')
}

function pct(fraction: number | null | undefined): string {
  return fraction == null ? '—' : `${Math.round(fraction * 100)}%`
}

const deg = (value: number | null | undefined, digits = 0) =>
  value == null ? '—' : `${value.toFixed(digits)}°`

// A joint this round never swept: no slack to show and no clicks to suggest.
const NOT_CHECKED = 'not checked'

// Slack scoring: a latched motor shows what it is, not a number it cannot have
// earned; the others show the slack still in their tendons, in motor degrees.
function slackCell(motor: MotorSpread): string {
  if (motor.status === 'fault') return 'FAULT'
  if (motor.not_checked) return NOT_CHECKED
  if (motor.slack_deg == null) return 'n/a'
  return deg(Math.max(0, motor.slack_deg))
}

const clicksText = (clicks: number) => `~${clicks} click${clicks === 1 ? '' : 's'}`

// What the ratchet step says for a joint: the clicks its missing travel
// needs, or the travel itself while the degrees per click are unknown.
function todoCell(motor: MotorSpread, slack: boolean): string {
  if (motor.status === 'fault') return 'FAULT'
  if (motor.not_checked) return NOT_CHECKED
  if (motor.clicks_left != null) return motor.clicks_left > 0 ? clicksText(motor.clicks_left) : 'under 1 click'
  return slack ? `${deg(Math.max(0, motor.slack_deg ?? 0))} slack` : pct(motor.fraction)
}

// Thresholds the rows fall back on when a row carries none of its own.
interface Thresholds {
  slack: boolean
  passFraction: number
  passSlack: number
}

export function GuidedTensionDialog({
  operation,
  onClose,
}: {
  operation: OperationSnapshot
  onClose: () => void
}) {
  const handInfo = useAppStore((s) => s.handInfo)
  const caps = useAppStore((s) => s.status?.capabilities)
  const [metadata, setMetadata] = useState<ModelMetadata | null>(null)
  useEffect(() => {
    api.modelMetadata().then(setMetadata).catch(fail)
  }, [handInfo?.side])

  const extra = operation.extra as GuidedTensionExtra | null
  const active = isOperationActive(operation)
  const step: TensionStep | null = active ? (extra?.step ?? null) : 'done'
  const awaiting = operation.state === 'awaiting_input' ? operation.awaiting : null
  const slack = extra?.scoring === 'slack'
  const thresholds: Thresholds = {
    slack,
    passFraction: Math.min(...Object.values(extra?.pass_fractions ?? DEFAULT_PASS)),
    passSlack: Math.max(...Object.values(extra?.pass_slack_deg ?? DEFAULT_PASS_SLACK)),
  }
  // One answer per prompt: the buttons lock until the next prompt arrives.
  const promptKey = awaiting
    ? [awaiting.prompt, extra?.step, extra?.stage?.key, extra?.round, extra?.pulled_deg].join('|')
    : null
  const [sentFor, setSentFor] = useState<string | null>(null)
  const [confirmRestart, setConfirmRestart] = useState(false)
  // Which round last had a range check: a run resumed with every joint already
  // passed opens straight on the score, where Finish alone would be a dead end.
  const [checkedRound, setCheckedRound] = useState<number | null>(null)
  useEffect(() => {
    if (extra?.step === 'range') setCheckedRound(extra.round)
  }, [extra?.step, extra?.round])
  const recheck =
    extra?.step === 'score' && checkedRound !== extra.round
      ? (extra.stages ?? [])
          .filter((st) => awaiting?.options.includes(`${GOTO}${st.key}`))
          .map((st) => ({ title: st.title, option: `${GOTO}${st.key}` }))
      : []

  // Stop this run, then start a fresh one with the same settings and no saved
  // progress: resume=false makes the backend drop the scores it kept.
  const restart = async () => {
    setConfirmRestart(false)
    // A restart opens at the first stage: the slack test's start step and clicks were for that run only.
    const { defaults: _defaults, start_at: _startAt, ratchet_joints: _ratchet, ...params } =
      (operation.params ?? {}) as Record<string, unknown>
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
    try {
      if (active) await api.operationStop()
      for (let i = 0; i < 100; i++) {
        const current = (await api.operation()).operation
        if (!current || !isOperationActive(current)) break
        await sleep(300)
      }
      let lastError: unknown = null
      for (let i = 0; i < 60; i++) {
        try {
          await api.operationStart('guided_tension', { ...params, resume: false })
          return
        } catch (error) {
          lastError = error   // the hand is still reconnecting after the stopped run
          await sleep(500)
        }
      }
      fail(lastError)
    } catch (error) {
      fail(error)
    }
  }
  const sent = promptKey !== null && sentFor === promptKey
  const send = (option: string) => {
    setSentFor(promptKey)
    answer(option)
  }

  useEffect(() => {
    if (!awaiting) return
    const onKey = (e: KeyboardEvent) => {
      if (sent) return
      // Fields take Enter themselves, and a focused button answers it.
      if (e.key === 'Enter' && !e.repeat && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLButtonElement)) {
        e.preventDefault()
        send(awaiting.options[0])
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const motors = extra?.motors ?? []
  const statusKey = motors.map((m) => `${m.joint}:${m.status}`).join(',')
  const statuses = useMemo(
    () => Object.fromEntries(motors.map((m) => [m.joint, m.status])) as Record<string, SpreadStatus>,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [statusKey],
  )

  const previewMode: PreviewMode = step === 'range' ? 'sweep' : step === 'pose' ? 'pose' : 'still'
  const stage = step === 'pose' || step === 'range' ? (extra?.stage ?? null) : null
  const preview =
    metadata && handInfo ? (
      <ErrorBoundary label="The hand preview" fallback={previewUnavailable}>
        <Suspense fallback={<div className="gt-preview">正在加载模型…</div>}>
          <TensionPreview
            urdfUrl={metadata.urdf_url}
            joints={handInfo.joints}
            mode={previewMode}
            stage={stage}
            statuses={
              stage
                ? Object.fromEntries(Object.entries(statuses).filter(([j]) => stage.joints.includes(j)))
                : statuses
            }
            blackSkin={(handInfo.tactile_skin ?? caps?.declared?.tactile ?? caps?.tactile) === true}
          />
        </Suspense>
      </ErrorBoundary>
    ) : (
      <div className="gt-preview">正在加载模型…</div>
    )

  // Sidebar: one entry per finger stage, then score and tension.
  const stages = extra?.stages ?? []
  const steps = [
    ...BEFORE_STAGES,
    ...stages.map((st) => ({ key: `stage:${st.key}`, title: st.title, note: "pose, then move" })),
    ...AFTER_STAGES,
  ]
  const currentKey = stage ? `stage:${stage.key}` : step
  const buttons = awaiting?.options.filter((o) => !o.startsWith(GOTO)) ?? []
  const stepIndex = steps.findIndex((s) => s.key === currentKey)
  const keptBefore = motors.filter(
    (m) => m.kept != null && m.kept >= (m.pass_fraction ?? thresholds.passFraction),
  ).length

  return createPortal(
    <div className="gt-overlay" role="dialog" aria-modal="true" aria-label={localize("Guided tensioning")}>
      <div className="gt-dialog">
        <header className="gt-header">
          <span className="gt-title">引导张紧</span>
          {localize(extra && <span className="setup-badge">轮 {localize(extra.round)}</span>)}
          {localize(extra?.baseline && (
            <span
              className="setup-badge"
              title={
                localize(extra.baseline.name
                  ? `Expected travel per joint from baseline ${extra.baseline.name} (${extra.baseline.source}, ${extra.baseline.joints ?? '?'} joints)`
                  : "Expected travel per joint from the shared v2.1 block")
              }
            >{localize("\n              vs ")}{localize(extra.baseline.source === 'reference' ? "reference hand" : (extra.baseline.name ?? "v2.1 shared"))}
            </span>
          ))}
          {localize(extra?.resumed && !slack && (
            <span className="setup-badge" title={localize("Joints that passed before stay passed")}>
              
              已继续 · {localize(keptBefore)}  此前已通过
            </span>
          ))}
          {localize(extra?.resumed && slack && (
            <span
              className="setup-badge"
              title={localize("Every joint is checked again this round; the earlier rounds only count towards the total")}
            >
              
              轮 {localize(extra.resumed.rounds)}  之前 · {localize(extra.resumed.passed ?? 0)}/{localize(extra.resumed.joints)}  当时已通过
            </span>
          ))}
          <span className="gt-header-spacer" />
          <EStopButton />
          {localize(active ? (
            <>
              <button
                className="btn btn-secondary"
                title={localize("Reset the rounds and every saved score, then start again")}
                onClick={() => setConfirmRestart(true)}
              >
                重新开始
              </button>
              <button className="btn btn-secondary" title={localize("Keeps the run going")} onClick={onClose}>
                
                隐藏窗口（任务继续）
              </button>
              <button
                className="btn btn-secondary"
                title={localize("Stop the run and close")}
                onClick={() => {
                  void api.operationStop().catch(fail)
                  onClose()
                }}
              >
                取消
              </button>
            </>
          ) : (
            <button className="gt-close" aria-label={localize("Close")} title={localize("Close")} onClick={onClose}>
              ✕
            </button>
          ))}
        </header>
        {localize(confirmRestart && (
          <div className="gt-warning gt-confirm">
            <span>
              
              确定将张紧流程恢复到初始状态，并删除已有的检测结果吗？
            </span>
            <button className="btn btn-danger" onClick={() => void restart()}>
              重置
            </button>
            <button className="btn btn-secondary" onClick={() => setConfirmRestart(false)}>
              
              继续当前任务
            </button>
          </div>
        ))}
        {extra?.torque_off_failed && (
          <div className="gt-warning">
            Torque off was not confirmed on{' '}
            {extra.torque_off_failed.motors
              .map((m, i) => `M${m}${extra.torque_off_failed!.joints[i] ? ` (${extra.torque_off_failed!.joints[i]})` : ''}`)
              .join(', ')}
            : they may still be holding. Press E-STOP or power-cycle the hand.
          </div>
        )}
        {extra?.sampler_failed && active && (
          <div className="gt-warning">
            The live readings stopped in round {extra.sampler_failed.round}
            {extra.sampler_failed.error ? ` (${extra.sampler_failed.error})` : ''}, so the spreads shown no longer
            update. Stop the run and start guided tensioning again.
          </div>
        )}
        <div className="gt-body">
          <nav className="gt-steps">
            {localize(steps.map((s, i) => {
              const jump = `${GOTO}${s.key.startsWith('stage:') ? s.key.slice(6) : s.key}`
              const canJump = awaiting?.options.includes(jump) ?? false
              return (
                <div
                  key={s.key}
                  className={`gt-step${i === stepIndex ? ' active' : i < stepIndex || step === 'done' ? ' done' : ''}${canJump ? ' jump' : ''}`}
                  role={canJump ? 'button' : undefined}
                  title={localize(canJump ? `Go to ${s.title.toLowerCase()}` : undefined)}
                  onClick={canJump && !sent ? () => send(jump) : undefined}
                >
                  <span className="gt-step-num">{localize(i + 1)}</span>
                  <span>
                    <div className="gt-step-title">{localize(s.title)}</div>
                    <div className="gt-step-note">
                      {localize(i === stepIndex && step === 'pose' ? "pose the hand · torque off"
                        : i === stepIndex && step === 'range' ? "move · motors hold the pose"
                          : s.note)}
                    </div>
                  </span>
                </div>
              )
            }))}
            {localize(extra && active && (
              <details className="gt-advanced">
                <summary className="gt-todo-title">高级设置</summary>
                <CurrentsEditor extra={extra} step={step} />
                <PassEditor extra={extra} step={step} />
              </details>
            ))}
            {localize(extra && extra.history.length > 0 && (
              <div className="gt-history">
                {localize(extra.history.map((h) => (
                  <div key={h.round}>
                    
                    轮 {localize(h.round)}: {localize(h.passed)}/{localize(h.scored)} · {localize(pct(h.fraction))}
                  </div>
                )))}
              </div>
            ))}
          </nav>
          <section className="gt-content">
            <StepContent
              operation={operation}
              extra={extra}
              step={step}
              preview={preview}
              thresholds={thresholds}
              recheck={recheck}
              onRecheck={sent ? undefined : send}
            />
            {localize(awaiting && (
              <div className="gt-actions">
                {/* The Enter answer sits bottom right, where the eye ends up. */}
                {localize([...buttons.slice(1), buttons[0]].map((option) => {
                  const primary = option === awaiting.options[0]
                  return (
                    <button
                      key={option}
                      className={`btn ${primary ? 'btn-primary' : 'btn-secondary'}`}
                      disabled={sent}
                      onClick={() => send(option)}
                    >
                      {localize(option === PULL_MORE
                        ? `Pull ${EXTRA_DEG}° more`
                        : option === 'Done' && step === 'tension'
                          ? `Round ${(extra?.round ?? 1) + 1}`
                          : option)}
                      {localize(primary && <span className="gt-key">↵</span>)}
                    </button>
                  )
                }))}
              </div>
            ))}
          </section>
        </div>
      </div>
    </div>,
    document.body,
  )
}

function StepContent({
  operation,
  extra,
  step,
  preview,
  thresholds,
  recheck,
  onRecheck,
}: {
  operation: OperationSnapshot
  extra: GuidedTensionExtra | null
  step: TensionStep | null
  preview: ReactNode
  thresholds: Thresholds
  recheck: { title: string; option: string }[]
  onRecheck?: (option: string) => void
}) {
  if (operation.state === 'error') {
    return (
      <div className="gt-pane">
        <h3 className="gt-heading">Stopped</h3>
        <p className="setup-copy">
          {operation.error ?? 'the run ended with an error'} —{' '}
          {extra?.torque_off_failed ? 'some motors may still hold (see above).' : 'torque is off.'}
        </p>
      </div>
    )
  }
  if (!extra || step === null) {
    return (
      <div className="gt-pane">
        <h3 className="gt-heading">正在取得机械手控制权…</h3>
        <p className="setup-copy">{localize(operation.detail)}</p>
      </div>
    )
  }
  const motors = extra.motors
  const { slack } = thresholds
  switch (step) {
    case 'pose':
      return (
        <div className="gt-split">
          {localize(preview)}
          <div className="gt-pane">
            <div className="gt-todo-title">
              
              阶段 {localize((extra.stage_index ?? 0) + 1)}{localize(" of ")}{localize(extra.stage_count ?? 1)} · {localize(extra.stage?.title)}
            </div>
            <h3 className="gt-heading">参照三维模型，用手将实物机械手摆成相同姿势</h3>
            <p className="setup-copy">
              
              按住鼠标左键拖动，可以旋转模型查看。当前电机已关闭并卸力，可以用手摆动各关节。
            </p>
            <p className="setup-copy">{localize(extra.stage?.pose)}</p>
            <p className="setup-copy">
              
              点击“继续”后，舵机会出力保持当前姿势，并进入张紧流程的下一步。
            </p>
          </div>
        </div>
      )
    case 'range': {
      const testing = new Set(extra.stage?.joints ?? [])
      return (
        <div className="gt-range">
          <div className="gt-range-top">
            {localize(preview)}
            <div className="gt-pane">
              <div className="gt-todo-title">
                
                阶段 {localize((extra.stage_index ?? 0) + 1)}{localize(" of ")}{localize(extra.stage_count ?? 1)} · {localize(extra.stage?.title)}
              </div>
              <h3 className="gt-heading">
                
                活动 {localize(stageSubject(extra.stage))}，在绳索张紧状态下走遍{localize(' ')}
                {localize(stagePossessive(extra.stage))}  整个活动范围
              </h3>
              {localize(slack ? (
                <p className="setup-copy">
                  
                  舵机正使用以下电流保持此姿势： {localize(extra.hold_ap)}/{localize(extra.hold_mcp)}/{localize(extra.hold_pip)}{localize("  mA（依次为侧摆、指根屈伸、指间屈伸关节）")}{localize(fixedHolds(extra))}。参照模型，用手将高亮关节逐个活动到两端，并且 <b>在每一端保持片刻</b>  ——快速甩动不计入结果，以免因舵机过冲而误判通过。每一端都要到达两次。活动行程对应的松绳量在允许范围内（{localize(passTargets(extra))}  的松绳量），且两端均到达两次后，关节会变绿。如果某端只到达一次，会提示“再检查一次”。橙色表示已走过超过 30% 的行程。将各关节尽可能活动到两端后，点击“下一步”。
                </p>
              ) : (
                <p className="setup-copy">
                  
                  舵机正使用以下电流保持此姿势： {localize(extra.hold_ap)}/{localize(extra.hold_mcp)}/{localize(extra.hold_pip)}{localize("  mA（依次为侧摆、指根屈伸、指间屈伸关节）")}{localize(fixedHolds(extra))}。参照模型，用手将高亮关节逐个活动到两端。舵机会产生一定阻力，需要稍加用力。舵机跟随行程达到所属组的通过标准（{localize(passTargets(extra))}）后变绿，超过 30% 时变橙。第一轮未达到 {localize(Math.round(thresholds.passFraction * 100))}  的百分比目标也没关系；将每个关节活动到当前能到达的最大范围后，点击“下一步”。
                </p>
              ))}
              <ScoreLine extra={extra} slack={slack} />
            </div>
          </div>
          <MotorGrid motors={motors} thresholds={thresholds} focus={testing} canRetest />
          <ExcludedNote excluded={extra.excluded} />
        </div>
      )
    }
    case 'score':
      return (
        <div className="gt-range">
          <div className="gt-score">
            <div className="gt-score-big">{localize(pct(extra.fraction))}</div>
            <div>
              <ScoreLine extra={extra} slack={slack} />
              {localize(slack ? (
                <p className="setup-copy">
                  {localize(extra.passed === extra.scored
                    ? "Every joint is within its slack tolerance and confirmed. Finish, then calibrate."
                    : `Joints with more slack than their tolerance (${passTargets(extra)}) are listed in red and orange. ` +
                      "We will now tension them and then check every joint again.")}
                </p>
              ) : (
                <p className="setup-copy">
                  {localize(extra.passed === extra.scored
                    ? "Every motor follows its joint. Finish, then calibrate."
                    : `Joints under the tensioning target (${passTargets(extra)}) still have slack. ` +
                      "We will now tension them and then proceed to the next round.")}
                </p>
              ))}
              {localize(slack && motors.some((m) => m.status === 'unconfirmed') && (
                <p className="setup-copy">
                  
                  标记“再检查一次”的关节已在允许范围内，只是某端只到达过一次；无需再收紧，下一轮重复活动确认即可。
                </p>
              ))}
            </div>
          </div>
          {localize(recheck.length > 0 && (
            <div className="flow-info warn">
              <div>
                Nothing was checked this round; the scores shown are from earlier rounds. Check a
                finger again, or Finish to keep those scores.
              </div>
              <div className="gt-actions" style={{ marginTop: 6 }}>
                {localize(recheck.map((r) => (
                  <button
                    key={r.option}
                    className="btn btn-secondary"
                    disabled={!onRecheck}
                    onClick={onRecheck ? () => onRecheck(r.option) : undefined}
                  >
                    
                    检查 {localize(r.title.toLowerCase())}  再检查一次
                  </button>
                )))}
              </div>
            </div>
          ))}
          <MotorGrid motors={motors} thresholds={thresholds} canRetest />
          <ExcludedNote excluded={extra.excluded} />
        </div>
      )
    case 'tension': {
      // From the slack test the run was opened with, or from this round's score;
      // each listed spool carries its clicks on the tower.
      const motorOf = Object.fromEntries(motors.map((m) => [m.joint, m.motor]))
      const marks = extra.ratchet
        ? Object.entries(extra.ratchet).map(([joint, r]) => ({
            joint,
            motor: motorOf[joint] ?? 0,
            status: (r.clicks ? 'low' : 'partial') as SpreadStatus,
            fraction: null,
            tag: r.clicks ? clicksText(r.clicks) : "under 1 click",
          }))
        : motors.map((m) => ({
            joint: m.joint,
            motor: m.motor,
            status: m.not_checked ? ('unscored' as SpreadStatus) : m.status,
            fraction: m.fraction,
            tag: m.not_checked
              ? NOT_CHECKED
              : ['pass', 'unconfirmed', 'unscored'].includes(m.status) ? undefined : todoCell(m, slack),
          }))
      return (
        <div className="gt-tension">
          <div className="gt-pane">
            <h3 className="gt-heading">现在使用棘轮工具收紧绳索</h3>
            <p className="setup-copy">
              
              请拆下外壳。手指舵机已缓慢转动{localize(' ')}
              {localize(extra.pulled_deg ?? extra.tension_offset_deg)}度（逆时针），并以各舵机当前可用的最大电流保持停下的位置；这会给底部绕线轮连接的绳索施加张力。如果这些绳索仍松，点击“{localize(PULL_MORE)}" ({localize(EXTRA_DEG)}度）。
            </p>
            <p className="setup-copy">
              
              按标注的齿数转动对应舵机的顶部绕线轮。齿数已特意向下取整，此处先略留余量；校准后的张力扫描会计算最后还需收紧多少齿。
              {localize(extra.deg_per_click == null &&
                " The degrees one click takes up are not set yet, so the spools show the missing travel instead.")}
              {localize(extra.ratchet && Object.keys(extra.ratchet).length === 0 &&
                " The slack test lists no clicks: every spool is within one click. Check that each tendon feels firm, then press Done.")}
            </p>
          </div>
          <ErrorBoundary label="The tower preview" fallback={previewUnavailable}>
            <TowerFaces withList={false} tags="full" marks={marks} head={[]} columns="" row={() => []} />
          </ErrorBoundary>
          <div className="gt-warning">
            
            谨慎收紧，感觉绳索已绷住就停止。过紧会让关节无法走完整个行程，并加剧舵机磨损。
          </div>
        </div>
      )
    }
    case 'done':
      if (!extra.completed && operation.result == null) {
        return (
          <div className="gt-pane">
            <h3 className="gt-heading">Cancelled</h3>
            <p className="setup-copy">
              {extra.torque_off_failed ? 'Some motors may still hold (see above).' : 'Torque is off.'} Nothing was
              recorded — calibrate before use.
            </p>
          </div>
        )
      }
      return (
        <div className="gt-range">
          <div className="gt-score">
            <div className="gt-score-big">{localize(pct(extra.fraction))}</div>
            <div>
              <h3 className="gt-heading">
                {localize(extra.completed ? "Tensioning complete" : "Finished below 100%")}
              </h3>
              <p className="setup-copy">
                {localize(extra.completed
                  ? "Saved as this hand’s last successful tension. Next: calibrate, then the tension sweep counts the clicks still missing."
                  : "Not recorded as a successful tension. Calibrate (Calibrate step), then run the tension sweep.")}
              </p>
            </div>
          </div>
          {localize(motors.length > 0 && <MotorGrid motors={motors} thresholds={thresholds} />)}
        </div>
      )
  }
}

// The thumb is "the thumb"; any other stage is one finger.
function stageSubject(stage?: RangeStage): string {
  if (!stage) return 'joints'
  const title = stage.title.toLowerCase()
  return title === 'thumb' ? title : `${title} finger`
}

function stagePossessive(stage?: RangeStage): string {
  return stage && stage.title.toLowerCase().includes(' and ') ? 'their' : 'its'
}

// The pass target per joint group: "80% APs / 80% MCPs / 80% PIPs" under
// fraction scoring, "3° APs / 5° MCPs / 5° PIPs" of slack under slack scoring.
function passTargets(extra: GuidedTensionExtra): string {
  if (extra.scoring === 'slack') {
    const p = extra.pass_slack_deg
    const show = (v: number | undefined, key: keyof PassSlack) => `${v ?? DEFAULT_PASS_SLACK[key]}°`
    return `${show(p?.ap, 'ap')} APs / ${show(p?.mcp, 'mcp')} MCPs / ${show(p?.pip, 'pip')} PIPs`
  }
  const p = extra.pass_fractions
  const show = (f: number | undefined) => `${Math.round((f ?? DEFAULT_PASS.ap) * 100)}%`
  return `${show(p?.ap)} APs / ${show(p?.mcp)} MCPs / ${show(p?.pip)} PIPs`
}

function ScoreLine({ extra, slack }: { extra: GuidedTensionExtra; slack: boolean }) {
  return (
    <div className="gt-scoreline">
      <b>
        {localize(extra.passed ?? 0)}/{localize(extra.scored ?? 0)}
      </b>{localize(' ')}
      {localize(slack ? "joints within tolerance" : "motors at full travel")}
    </div>
  )
}

// Joints the run left out, with the reason: nobody should wonder where a finger went.
function ExcludedNote({ excluded }: { excluded?: GuidedTensionExtra['excluded'] }) {
  if (!excluded || excluded.length === 0) return null
  const reasons = new Map<string, string[]>()
  for (const e of excluded) reasons.set(e.reason, [...(reasons.get(e.reason) ?? []), e.joint])
  return (
    <div className="flow-info warn gt-excluded">
      {localize([...reasons.entries()].map(([reason, joints]) => (
        <div key={reason}>
          
          未计入检测结果—— {localize(reason)}: {localize(joints.join(', '))}
        </div>
      )))}
    </div>
  )
}

function MotorGrid({
  motors,
  thresholds,
  focus,
  canRetest = false,
}: {
  motors: MotorSpread[]
  thresholds: Thresholds
  focus?: Set<string>
  // A passed row gets a button that drops its pass so it is tested again.
  canRetest?: boolean
}) {
  // The stage's joints first; the rest stay visible but dimmed.
  const ordered = focus
    ? [...motors.filter((m) => focus.has(m.joint)), ...motors.filter((m) => !focus.has(m.joint))]
    : motors
  const Row = thresholds.slack ? SlackRow : FractionRow
  return (
    <div className="gt-grid">
      {localize(ordered.map((m) => (
        <Row
          key={m.joint}
          motor={m}
          thresholds={thresholds}
          dim={focus !== undefined && !focus.has(m.joint)}
          canRetest={canRetest}
        />
      )))}
    </div>
  )
}

interface RowProps {
  motor: MotorSpread
  thresholds: Thresholds
  dim?: boolean
  canRetest?: boolean
}

// The last cell of a row: on a passed joint, a button that drops the pass so
// the range check scores it again; empty otherwise, so the columns line up.
function RetestCell({ motor, canRetest }: { motor: MotorSpread; canRetest?: boolean }) {
  if (!canRetest || (motor.status !== 'pass' && motor.status !== 'unconfirmed')) return <span />
  return (
    <button
      className="gt-retest"
      title={localize(`Test ${motor.joint.replace('_', ' ')} again: drop its pass and sweep it once more`)}
      onClick={() => answer(`again:${motor.joint}`)}
    >
      ↺
    </button>
  )
}

// Fraction scoring: percent of the expected travel, the pass band on the track.
function FractionRow({ motor, thresholds, dim = false, canRetest }: RowProps) {
  const passFraction = motor.pass_fraction ?? thresholds.passFraction
  // Passing on an earlier score rather than this check's movement.
  const keptPass =
    motor.kept != null && motor.kept >= passFraction && (motor.live_fraction ?? 0) < passFraction
  // Track spans one full travel centred on the hold position.
  const half = (motor.expected_deg ?? 1) / 2
  const at = (deg: number) => `${50 + Math.max(-50, Math.min(50, (deg / half) * 50))}%`
  return (
    <div className={`gt-row ${motor.status}${dim ? ' dim' : ''}`} title={localize(`${motor.spread_deg.toFixed(0)}° of ${motor.expected_deg ?? '?'}°`)}>
      <span className="gt-row-id">{localize("M")}{localize(motor.motor)}</span>
      <span className="gt-row-joint">
        {localize(motor.joint)}
        {localize(keptPass && <em className="gt-kept">  保留此前结果</em>)}
      </span>
      <span className="gt-track">
        {localize(motor.expected_deg != null && (
          <>
            <span className="gt-track-goal" style={{ left: at(-half * passFraction), right: `calc(100% - ${at(half * passFraction)})` }} />
            <span className="gt-track-fill" style={{ left: at(motor.minus_deg), right: `calc(100% - ${at(motor.plus_deg)})` }} />
            <span className="gt-track-centre" />
            <span className="gt-track-now" style={{ left: at(motor.offset_deg) }} />
          </>
        ))}
      </span>
      <span className="gt-row-pct">
        {motor.status === 'fault' ? 'FAULT' : motor.not_checked ? NOT_CHECKED : motor.expected_deg == null ? 'n/a' : pct(motor.fraction)}
        {motor.status !== 'fault' && !motor.not_checked && <small>/{Math.round(passFraction * 100)}</small>}
      </span>
      <RetestCell motor={motor} canRetest={canRetest} />
    </div>
  )
}

// Slack scoring: slack in motor degrees, the goal band is the travel less the
// tolerance, and the ends reached so far.
function SlackRow({ motor, thresholds, dim = false, canRetest }: RowProps) {
  const tolerance = motor.pass_slack_deg ?? thresholds.passSlack
  const half = (motor.expected_deg ?? 1) / 2
  const goal = Math.max(0, half - tolerance / 2)
  const at = (deg: number) => `${50 + Math.max(-50, Math.min(50, (deg / half) * 50))}%`
  const ends = `${motor.plus_hits}/${motor.minus_hits}`
  const title =
    `${motor.spread_deg.toFixed(0)}° swept of ${motor.expected_deg ?? '?'}° · slack ${deg(motor.slack_deg)} ` +
    `(tolerance ${tolerance}°) · ends reached +${motor.plus_hits} / −${motor.minus_hits}`
  return (
    <div className={`gt-row ${motor.status}${dim ? ' dim' : ''}`} title={localize(title)}>
      <span className="gt-row-id">{localize("M")}{localize(motor.motor)}</span>
      <span className="gt-row-joint">
        {localize(motor.joint)}
        {localize(motor.status === 'unconfirmed' && <em className="gt-again">  再检查一次</em>)}
      </span>
      <span className="gt-track">
        {localize(motor.expected_deg != null && (
          <>
            <span className="gt-track-goal" style={{ left: at(-goal), right: `calc(100% - ${at(goal)})` }} />
            <span className="gt-track-fill" style={{ left: at(motor.minus_deg), right: `calc(100% - ${at(motor.plus_deg)})` }} />
            <span className="gt-track-centre" />
            <span className="gt-track-now" style={{ left: at(motor.offset_deg) }} />
          </>
        ))}
      </span>
      <span className="gt-row-pct">
        {slackCell(motor)}
        {motor.status !== 'fault' && !motor.not_checked && motor.slack_deg != null && (
          <small title="ends reached: + / −">/{tolerance}° · {ends}</small>
        )}
      </span>
      <RetestCell motor={motor} canRetest={canRetest} />
    </div>
  )
}

const CURRENT_FIELDS = [
  { key: 'hold_ap', label: "Hold · APs", step: 'range', min: 20, max: 500, unit: 'mA', inc: 10 },
  { key: 'hold_mcp', label: "Hold · MCPs", step: 'range', min: 20, max: 500, unit: 'mA', inc: 10 },
  { key: 'hold_pip', label: "Hold · PIPs", step: 'range', min: 20, max: 500, unit: 'mA', inc: 10 },
  { key: 'tension_offset_deg', label: "Turn CCW", step: null, min: 0, max: 45, unit: '°', inc: 5 },
] as const

// Changes apply to the next step that uses the current, and at once when that
// step is the one running (the pull applies from the next tension step).
function CurrentsEditor({ extra, step }: { extra: GuidedTensionExtra; step: TensionStep | null }) {
  return (
    <div className="gt-currents">
      <div className="gt-todo-title">电流设置</div>
      {localize(CURRENT_FIELDS.map((f) => (
        <CurrentField
          key={f.key}
          label={f.label}
          live={step === f.step}
          value={extra[f.key] ?? 0}
          min={f.min}
          max={f.max}
          unit={f.unit}
          step={f.inc}
          onCommit={(v) => answer(`current:${f.key}=${v}`)}
        />
      )))}
    </div>
  )
}

function CurrentField({
  label,
  hint,
  unit = 'mA',
  live,
  value,
  min,
  max,
  step = 10,
  onCommit,
}: {
  label: string
  hint?: string
  unit?: string
  live: boolean
  value: number
  min: number
  max: number
  step?: number
  onCommit: (value: number) => void
}) {
  const [draft, setDraft] = useState(String(value))
  useEffect(() => setDraft(String(value)), [value])
  const parsed = Number(draft)
  const valid = draft !== '' && Number.isFinite(parsed) && parsed >= min && parsed <= max
  const commit = () => {
    if (valid && parsed !== value) onCommit(parsed)
    else setDraft(String(value))
  }
  return (
    <label className={`gt-current${live ? ' live' : ''}`} title={localize(hint ?? `${min}–${max} ${unit}`)}>
      <span>
        {localize(label)}
        {localize(live && <em>  · 实时生效</em>)}
      </span>
      <span className="gt-setting-input">
        <input
          type="number"
          min={min}
          max={max}
          step={step}
          value={draft}
          className={valid ? undefined : 'invalid'}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              e.stopPropagation()
              commit()
            }
          }}
        />
        {localize(unit)}
      </span>
    </label>
  )
}

// Pass thresholds per joint group: percent of each joint's travel (fraction
// scoring) or a slack tolerance in motor degrees (slack scoring). Live during
// the range check, otherwise from the next check.
function PassEditor({ extra, step }: { extra: GuidedTensionExtra; step: TensionStep | null }) {
  if (extra.scoring === 'slack') {
    const passes = extra.pass_slack_deg
    if (!passes) return null
    return (
      <div className="gt-currents">
        <div className="gt-todo-title">允许的松绳量</div>
        {localize(PASS_GROUPS.map((g) => (
          <CurrentField
            key={g.key}
            label={g.label}
            hint={`${g.hint} · pass when the sweep falls short of the expected travel by at most this`}
            unit="°"
            live={step === 'range'}
            value={passes[g.key]}
            min={PASS_BOUNDS_DEG[0]}
            max={PASS_BOUNDS_DEG[1]}
            step={0.5}
            onCommit={(v) => {
              savePassSlack({ ...passes, [g.key]: v } as PassSlack)
              answer(`pass:${g.key}=${v}`)
            }}
          />
        )))}
      </div>
    )
  }
  const passes = extra.pass_fractions
  if (!passes) return null
  return (
    <div className="gt-currents">
      <div className="gt-todo-title">通过标准</div>
      {localize(PASS_GROUPS.map((g) => (
        <CurrentField
          key={g.key}
          label={g.label}
          hint={g.hint}
          unit="%"
          live={step === 'range'}
          value={Math.round(passes[g.key] * 100)}
          min={PASS_BOUNDS_PCT[0]}
          max={PASS_BOUNDS_PCT[1]}
          step={5}
          onCommit={(v) => {
            savePassFractions({ ...passes, [g.key]: v / 100 } as PassFractions)
            answer(`pass:${g.key}=${v / 100}`)
          }}
        />
      )))}
    </div>
  )
}
