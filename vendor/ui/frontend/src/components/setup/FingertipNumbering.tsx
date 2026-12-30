import { localize } from '../../i18n/localize'
// Fingertip module numbers (tactile hands): the number decides which finger a
// fingertip's data appears as. The connector board renumbers one fingertip; the
// others may stay connected if their numbers differ. The hand is then
// power-cycled and checked.

import { useState } from 'react'
import { api } from '../../api/rest'
import type { Finger, FingertipExtra, FoundFingertip } from '../../api/types'
import { FINGERS } from '../../api/types'
import { useAppStore } from '../../state/appStore'
import { isOperationActive, useOperationStore } from '../../state/operationStore'
import { FlowRunning } from './FlowStep'
import { failToBanner } from './setupUtils'

const KIND = 'number_fingertip'
const SPARE = 5
type Target = [number, Finger | 'spare']

// Module per finger from the hand config, as the backend resolves it.
const targetsFor = (mapping: Partial<Record<Finger, number>> | undefined): Target[] => [
  ...FINGERS.map((f, i): Target => [mapping?.[f] ?? i, f]),
  [SPARE, 'spare'],
]
const fitsText = (tip: FoundFingertip, targets: Target[]) =>
  tip.fits.map((m) => `${m} ${targets.find(([n]) => n === m)?.[1] ?? '?'}`).join(', ')
const misfit = (tip: FoundFingertip) => tip.part !== null && tip.module !== SPARE && !tip.fits.includes(tip.module)

export function FingertipNumbering() {
  const operation = useOperationStore((s) => s.operation)
  const targets = targetsFor(useAppStore((s) => s.handInfo?.finger_to_sensor_id))
  const [source, setSource] = useState<number | null>(null)
  const [target, setTarget] = useState<number | null>(null)
  const mine = operation?.kind === KIND ? operation : null
  const active = mine && isOperationActive(mine) ? mine : null
  const busy = isOperationActive(operation)
  const extra = (mine?.extra ?? null) as FingertipExtra | null
  const found = extra?.found ?? []
  const taken = new Set(found.map((t) => t.module))
  // A lone fingertip is the one to renumber; picks drop out when a scan contradicts them.
  const from = found.length === 1 ? found[0].module : source !== null && taken.has(source) ? source : null
  const to = target !== null && !taken.has(target) ? target : null
  const collision = extra !== null && (extra.garbled_modules.length > 0 || extra.result === 'bus_error')
  const blocked = collision || (found.length > 1 && extra?.targeted === false)

  const read = () => api.operationStart(KIND, { mode: 'detect' }).catch(failToBanner)
  const set = () =>
    api
      .operationStart(KIND, { mode: 'number', finger: targets.find(([m]) => m === to)![1], current_module: from })
      .catch(failToBanner)
  const awaiting = active?.state === 'awaiting_input' ? active.awaiting : null

  return (
    <div className="fingertip-numbering">
      <span className="flow-step-title">指尖传感器模块编号</span>
      <span className="fingertip-hint">先读取，选择指尖及未被占用的编号（5 为备用），再按提示断电并重新上电。</span>
      {localize(found.length > 0 && (
        <div className="flow-row">
          <span className="fingertip-label">指尖</span>
          {localize(found.map((tip) => (
            <button
              key={tip.module}
              className={`finger-chip${tip.module === from ? ' has-selection' : ''}`}
              disabled={active !== null}
              title={localize(tip.part ? `${tip.part}, fits ${fitsText(tip, targets) || "no finger"}` : undefined)}
              onClick={() => setSource(tip.module)}
            >
              {localize(tip.module)} {localize(tip.finger)}
              {localize(misfit(tip) ? ' ⚠' : '')}
            </button>
          )))}
        </div>
      ))}
      <div className="flow-row">
        <span className="fingertip-label">新编号</span>
        {localize(targets.map(([m, label]) => (
          <button
            key={m}
            className={`finger-chip${m === to ? ' has-selection' : ''}`}
            disabled={active !== null || taken.has(m)}
            onClick={() => setTarget(m)}
          >
            {localize(m)} {localize(label)}
          </button>
        )))}
      </div>
      {localize(awaiting ? (
        <div className="fingertip-prompt">
          <span>{localize(awaiting.prompt)}</span>
          <div className="flow-row">
            {localize(awaiting.options.map((option, i) => (
              <button
                key={option}
                className={i === 0 ? 'btn btn-primary' : 'btn'}
                onClick={() => void api.operationInput(option).catch(failToBanner)}
              >
                {localize(option)}
              </button>
            )))}
          </div>
        </div>
      ) : active ? (
        <div className="flow-row">
          <FlowRunning phase={active.phase} detail={active.detail} />
          <button
            className="btn"
            disabled={active.state === 'stopping'}
            onClick={() => void api.operationStop().catch(failToBanner)}
          >
            停止
          </button>
        </div>
      ) : (
        <div className="flow-row">
          <button className="btn" disabled={busy} onClick={() => void read()}>
            
            读取
          </button>
          <button
            className="btn btn-primary"
            disabled={busy || blocked || from === null || to === null}
            onClick={() => void set()}
          >
            {localize(from !== null && to !== null ? `Set ${from} → ${to}` : "Set")}
          </button>
        </div>
      ))}
      {localize(extra ? (
        <FingertipResult extra={extra} targets={targets} from={from} collision={collision} error={mine?.error ?? null} />
      ) : (
        mine?.error && <span className="flow-info warn">⚠ {localize(mine.error)}</span>
      ))}
    </div>
  )
}

function FingertipResult({
  extra,
  targets,
  from,
  collision,
  error,
}: {
  extra: FingertipExtra
  targets: Target[]
  from: number | null
  collision: boolean
  error: string | null
}) {
  const found = extra.found
  const tip = found.find((t) => t.module === from)
  const shared = extra.garbled_modules
  return (
    <div className="fingertip-result">
      {localize(collision ? (
        <span className="flow-info warn">
          
          ⚠ 两个指尖共用了 {localize(shared.length > 0 ? `module ${shared.join(', ')}` : "a number")}  （也可能是线缆故障）。请先拔掉其中一个。
        </span>
      ) : found.length === 0 ? (
        <span>没有指尖传感器响应。</span>
      ) : found.length > 1 && !extra.targeted ? (
        <span className="flow-info warn">⚠ 此控制板固件只能在单个指尖传感器连接时修改编号，请只连接一个。</span>
      ) : null)}
      {localize(tip && (
        <span>
          
          模块 {localize(tip.module)} ({localize(tip.finger)}){localize(tip.part ? ` · ${tip.part}` : '')}
          {localize(tip.fits.length > 0 ? ` · fits ${fitsText(tip, targets)}` : '')}
        </span>
      ))}
      {localize(extra.verified === true && <span>设为 {localize(extra.target_module)} ✓</span>)}
      {localize(error && <span className="flow-info warn">⚠ {localize(error)}</span>)}
    </div>
  )
}

// Warning lines for fingers whose slot reports another finger's fingertip model.
export function FingertipMismatches({
  mismatches,
}: {
  mismatches: Partial<Record<Finger, [string, string]>> | undefined
}) {
  const entries = Object.entries(mismatches ?? {}) as [Finger, [string, string]][]
  if (entries.length === 0) return null
  return (
    <div className="flow-info warn" title={localize("Renumber under Setup › Advanced")}>
      
      ⚠ 指尖接错接口：{localize(' ')}
      {localize(entries.map(([f, [expected, found]]) => `${f} reports ${found} (expects ${expected})`).join('; '))}
    </div>
  )
}
