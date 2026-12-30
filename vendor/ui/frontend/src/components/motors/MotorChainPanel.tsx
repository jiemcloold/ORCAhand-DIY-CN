import { localize } from '../../i18n/localize'
// Motor-chain configuration (orca_core's configure_motor_chain workflow):
// guided per-motor ID'ing during assembly, visualized as the daisy chain
// hanging off the HIVE board. Factory reset is deliberately behind a two-step
// confirmation — resetting means redoing the whole ID'ing process.
//
// Runs as a maintenance operation, so it works with NO hand connected
// (assembly time); the transport bar carries progress/stop on every tab.

import { useEffect, useState } from 'react'
import { api } from '../../api/rest'
import type { MotorChainExtra, OperationSnapshot } from '../../api/types'
import { useAppStore } from '../../state/appStore'
import {
  isOperationActive,
  useOperationStore,
} from '../../state/operationStore'
import { isTeleopEngaged, useTeleopStore } from '../../state/teleopStore'
import { Panel } from '../common/Panel'

function fail(error: unknown) {
  useAppStore.getState().setError(String((error as Error).message ?? error))
}

function chainExtra(op: OperationSnapshot | null): MotorChainExtra | null {
  if (!op || op.kind !== 'configure_chain' || !op.extra) return null
  return op.extra as unknown as MotorChainExtra
}

export function MotorChainPanel() {
  const operation = useOperationStore((s) => s.operation)
  const teleopEngaged = useTeleopStore((s) => isTeleopEngaged(s.session))
  const [confirmingReset, setConfirmingReset] = useState(false)

  const anyOpActive = isOperationActive(operation)
  const chainOp =
    operation?.kind === 'configure_chain' ? operation : null
  const chainActive = chainOp !== null && isOperationActive(chainOp)
  const extra = chainExtra(chainOp)

  const startBlocked = anyOpActive || teleopEngaged
  const startReason = anyOpActive
    ? `${operation!.kind} is running — stop it first`
    : teleopEngaged
      ? "teleop is engaged — disengage first"
      : null

  // An armed confirmation must not survive a state change: if an operation
  // starts (or teleop engages) while "Yes, reset" sits on screen, the next
  // click after it clears would fire the destructive reset with one click.
  useEffect(() => {
    if (startBlocked) setConfirmingReset(false)
  }, [startBlocked])

  const startConfigure = () => {
    setConfirmingReset(false)
    void api
      .operationStart('configure_chain', { mode: 'configure' })
      .catch(fail)
  }

  const startReset = () => {
    setConfirmingReset(false)
    void api
      .operationStart('configure_chain', { mode: 'reset', confirm: true })
      .catch(fail)
  }

  const toolbar = chainActive ? (
    <button
      className="btn btn-danger"
      title={localize("stop the chain operation")}
      onClick={() => void api.operationStop().catch(fail)}
    >
      
      ■ 停止
    </button>
  ) : undefined

  return (
    <Panel title={localize("Motor Chain")} toolbar={toolbar}>
      <p className="setup-card-hint" style={{ marginBottom: 10 }}>
        
        装配时配置舵机编号：新舵机使用出厂设置，按串接顺序逐个接入并设置编号。最大编号先接转接板，手腕舵机最后配置。
      </p>

      {localize(extra && <ChainFlow extra={extra} />)}

      {localize(chainActive && chainOp && (
        <div className="chain-instruction">
          {localize(chainOp.detail ?? chainOp.phase ?? 'working…')}
        </div>
      ))}
      {localize(!chainActive && chainOp?.state === 'done' && (
        <div className="chain-instruction done">
          ✓ {localize(chainOp.detail ?? 'done')}
        </div>
      ))}
      {localize(!chainActive && chainOp?.state === 'error' && (
        <div className="chain-instruction error">
          ✕ {localize(chainOp.error ?? 'failed')}
        </div>
      ))}

      {localize(!chainActive && (
        <div className="setup-card-row" style={{ marginTop: 10 }}>
          <button
            className="btn btn-primary"
            disabled={startBlocked}
            title={localize(startReason ?? "start the guided per-motor configuration")}
            onClick={startConfigure}
          >
            
            ⚙ 配置舵机编号
          </button>
          {localize(!confirmingReset ? (
            <button
              className="btn btn-secondary"
              disabled={startBlocked}
              title={
                localize(startReason ??
                "revert motors to factory defaults (asks for confirmation)")
              }
              onClick={() => setConfirmingReset(true)}
            >
              
              恢复出厂设置…
            </button>
          ) : (
            <div className="chain-confirm">
              <span className="chain-confirm-text">
                
                ⚠ 确定恢复吗？线路上检测到的所有舵机都会恢复为出厂编号 1，之后必须重新逐个设置所有舵机编号。
              </span>
              <button
                className="btn btn-danger"
                disabled={startBlocked}
                onClick={startReset}
              >
                
                确认恢复舵机出厂设置
              </button>
              <button
                className="btn btn-secondary"
                onClick={() => setConfirmingReset(false)}
              >
                取消
              </button>
            </div>
          ))}
          {localize(startBlocked && (
            <span className="setup-card-reason">{localize(startReason)}</span>
          ))}
        </div>
      ))}
    </Panel>
  )
}

// ----- chain visualization -----------------------------------------------------

const STATE_GLYPH: Record<string, string> = {
  configured: '✓',
  expected: '▶',
  invalid: '✕',
  reset: '↺',
  pending: '·',
}

function ChainFlow({ extra }: { extra: MotorChainExtra }) {
  return (
    <div className="chain-flow">
      <div className="chain-node board">
        <span className="chain-node-id">{localize("HIVE")}</span>
        <span className="chain-node-model">控制板</span>
      </div>
      {localize(extra.chain.map((slot) => (
        <div key={slot.id} style={{ display: 'contents' }}>
          <span className="chain-arrow">→</span>
          <div
            className={`chain-node ${slot.state}${
              slot.role === 'wrist' ? ' wrist' : ''
            }`}
            title={localize(`${slot.model} (${slot.role}) — ${slot.state}`)}
          >
            <span className="chain-node-id">
              {localize(STATE_GLYPH[slot.state] ?? '')} {localize(slot.id)}
            </span>
            <span className="chain-node-model">{localize(slot.model)}</span>
          </div>
        </div>
      )))}
      <span className="chain-meta">
        {localize(extra.motor_type)} @ {localize(extra.target_baud.toLocaleString())}{localize(" bps\n        ")}{localize(extra.mode === 'reset' &&
          ` · reset mode (${extra.resets.length} reset)`)}
      </span>
    </div>
  )
}
