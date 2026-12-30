import { localize } from '../../i18n/localize'
// The calibration snapshots kept in the travel_baselines section: every
// calibration leaves one, and the Calibrate step shows the newest of each kind.

import { Fragment, useCallback, useEffect, useState } from 'react'
import { api } from '../../api/rest'
import type { TravelBaselines as Baselines } from '../../api/types'
import { useAppStore } from '../../state/appStore'
import { useOperationStore } from '../../state/operationStore'
import { refreshHandInfo } from '../hand/handStore'
import { failToBanner } from './setupUtils'

function when(iso: string): string {
  return new Date(iso).toLocaleString([], {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function useTravelBaselines() {
  const [state, setState] = useState<Baselines | null>(null)
  const refresh = useCallback(() => {
    api.baselines().then(setState).catch(failToBanner)
    void refreshHandInfo()
  }, [])
  const modelName = useAppStore((s) => s.handInfo?.model_name)
  const handId = useAppStore((s) => s.handInfo?.hand?.id)
  // A finished calibration adds a snapshot: refetch when one ends.
  const finishedRun = useOperationStore((s) =>
    s.operation?.kind === 'calibrate' && s.operation.state === 'done' ? s.operation.run_id : null,
  )
  useEffect(() => refresh(), [refresh, modelName, handId, finishedRun])
  return { state, refresh }
}

// This hand's last manual and last automatic calibration side by side, in
// motor degrees of travel, so both are known individually: the operator
// holds the stops by hand in one, the motors drive them in the other.
export function CalibrationRecords() {
  const { state } = useTravelBaselines()
  const joints = useAppStore((s) => s.handInfo?.joints) ?? []
  const handId = useAppStore((s) => s.handInfo?.hand?.id ?? null)
  if (!state) return null
  const newest = (source: string) =>
    Object.entries(state.snapshots).find(
      ([, snap]) => snap.source === source && !snap.partial,
    )
  const manual = newest('manual')
  const auto = newest('auto')
  if (!manual && !auto) return null
  const deg = (value?: number) => (value == null ? '—' : value.toFixed(1))
  const diff = (a?: number, m?: number) =>
    a == null || m == null ? '—' : `${a - m >= 0 ? '+' : ''}${(a - m).toFixed(1)}`
  const flag = (a?: number, m?: number) => (a != null && m != null && Math.abs(a - m) > 5 ? ' off' : '')
  return (
    <div className="flow-baselines travel-check">
      <div className="flow-row">
        <span className="flow-detail">
          
          校准记录{localize(handId ? ` · ${handId}` : '')}
          {localize(manual ? ` · manual ${when(manual[1].recorded_at)}` : " · no manual run yet")}
          {localize(auto ? ` · automatic ${when(auto[1].recorded_at)}` : " · no automatic run yet")}
        </span>
      </div>
      <div className="travel-grid four">
        <span className="travel-head">关节</span>
        <span className="travel-head">手动行程 °</span>
        <span className="travel-head">自动行程 °</span>
        <span className="travel-head">自动行程 − 手动行程</span>
        {localize(joints.map((j) => {
          const m = manual?.[1].travel[j.id]
          const a = auto?.[1].travel[j.id]
          return (
            <Fragment key={j.id}>
              <span className="travel-joint">{localize(j.id.replace('_', ' '))}</span>
              <span>{localize(deg(m))}</span>
              <span>{localize(deg(a))}</span>
              <span className={flag(a, m)} title={localize("motor-driven travel minus hand-held travel")}>{localize(diff(a, m))}</span>
            </Fragment>
          )
        }))}
      </div>
      <p className="setup-copy dim">
        motor travel between the hard stops, from the newest complete run of each kind on this hand
      </p>
    </div>
  )
}
