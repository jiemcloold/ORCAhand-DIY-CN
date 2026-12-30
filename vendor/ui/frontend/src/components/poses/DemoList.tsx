import { localize } from '../../i18n/localize'
// Movement scripts: orca_core demo presets + orca_ui built-in sequences,
// played as `demo` operations (they acquire the control source and render
// in the transport bar).

import { useState } from 'react'
import { api } from '../../api/rest'
import type { DemoEntry } from '../../api/types'
import { useAppStore } from '../../state/appStore'
import { useStartGate } from '../../state/operationStore'
import { Panel } from '../common/Panel'

// One run by default; one step up is nonstop (loops until stopped from
// the transport bar or E-stop).
const CYCLE_CHOICES = ['1', '∞'] as const
type CycleChoice = (typeof CYCLE_CHOICES)[number]

function fail(error: unknown) {
  useAppStore.getState().setError(String((error as Error).message ?? error))
}

export function DemoList({ demos }: { demos: DemoEntry[] }) {
  const gate = useStartGate('motors')
  const torqueOn = useAppStore((s) => s.control?.torque_enabled ?? false)
  const [cycles, setCycles] = useState<Record<string, CycleChoice>>({})

  const blocked = gate.blocked || !torqueOn
  const reason =
    gate.reason ?? (!torqueOn ? "enable torque to play scripts" : null)

  const play = (name: string) => {
    const choice = cycles[name] ?? '1'
    const params =
      choice === '∞' ? { name, loop: true } : { name, cycles: 1 }
    void api.operationStart('demo', params).catch(fail)
  }

  return (
    <Panel title={localize("Movement Scripts")}>
      {localize(demos.length === 0 ? (
        <div className="panel-empty">暂无可播放的动作</div>
      ) : (
        <>
          {localize(blocked && <div className="panel-hint">{localize(reason)}</div>)}
          {localize(demos.map((demo) => (
            <div key={demo.name} className="demo-row">
              <span className="demo-name">{localize(demo.name)}</span>
              <span
                className={`source-badge${
                  demo.source === 'orca_core' ? ' core' : ''
                }`}
              >
                {localize(demo.source)}
              </span>
              <span className="demo-poses">{localize(demo.poses)}  个姿态</span>
              <span className="demo-controls">
                <label className="demo-cycles">
                  
                  循环次数
                  <select
                    value={cycles[demo.name] ?? '1'}
                    onChange={(e) =>
                      setCycles((prev) => ({
                        ...prev,
                        [demo.name]: e.target.value as CycleChoice,
                      }))
                    }
                  >
                    {localize(CYCLE_CHOICES.map((n) => (
                      <option key={n} value={n}>
                        {localize(n)}
                      </option>
                    )))}
                  </select>
                </label>
                <button
                  className="btn btn-primary"
                  disabled={blocked}
                  title={localize(reason ?? `play ${demo.name}`)}
                  onClick={() => play(demo.name)}
                >
                  
                  ▶ 播放
                </button>
              </span>
            </div>
          )))}
        </>
      ))}
    </Panel>
  )
}
