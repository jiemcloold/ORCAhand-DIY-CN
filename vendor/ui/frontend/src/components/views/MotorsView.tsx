import { localize } from '../../i18n/localize'
// Motors tab: link status (capability badges + stream Hz meters + reconnect),
// per-motor health, control-loop tuning/diagnostics, and the event log —
// everything relocated off the daily-driver dashboard and header.

import { TOPICS } from '../../api/types'
import { useAppStore } from '../../state/appStore'
import { LinkActions } from '../common/LinkActions'
import { Panel } from '../common/Panel'
import { EventLog } from '../motors/EventLog'
import { LoopStatsBar } from '../motors/LoopStatsBar'
import { MotorChainPanel } from '../motors/MotorChainPanel'
import { MotorHealthPanel } from '../motors/MotorHealthPanel'
import { ServoTuningPanel } from '../motors/ServoTuningPanel'
import { TuningPanel } from '../motors/TuningPanel'

export function MotorsView() {
  const status = useAppStore((s) => s.status)
  const rates = useAppStore((s) => s.rates)

  const caps = status?.capabilities
  const measuredHz = rates[TOPICS.jointsMeasured] ?? 0
  const taxelHz = rates[TOPICS.tactileTaxels] ?? 0

  return (
    <>
      <Panel title={localize("Link Status")} toolbar={<LinkActions />}>
        <div
          style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}
        >
          {localize(caps ? (
            <>
              <span className={`capability-badge ${caps.motors ? 'on' : ''}`}>
                
                舵机
              </span>
              <span className={`capability-badge ${caps.tactile ? 'on' : ''}`}>
                
                触觉传感器
              </span>
              <span className={`capability-badge ${caps.encoders ? 'on' : ''}`}>
                
                关节角度传感器
              </span>
              {localize(caps.degraded && (
                <span className="capability-badge warn">部分功能不可用</span>
              ))}
            </>
          ) : (
            <span style={{ fontSize: 10, color: 'var(--dimmer)' }}>
              
              尚未连接设备，连接后显示可用功能
            </span>
          ))}
          <span className="rate-meters">
            {localize(measuredHz > 0 && `joints ${measuredHz}Hz`)}
            {localize(measuredHz > 0 && taxelHz > 0 && ' · ')}
            {localize(taxelHz > 0 && `taxels ${taxelHz}Hz`)}
          </span>
        </div>
      </Panel>
      <MotorHealthPanel />
      <ServoTuningPanel />
      {localize(caps?.feedback_loop && (
        <Panel title={localize("Control Loop")}>
          <TuningPanel />
          <LoopStatsBar />
        </Panel>
      ))}
      <MotorChainPanel />
      <EventLog />
    </>
  )
}
