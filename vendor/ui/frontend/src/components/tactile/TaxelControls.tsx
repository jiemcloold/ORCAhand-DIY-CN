import { localize } from '../../i18n/localize'
// The taxel display toolbar: mode radios, color scheme, arrow size sliders,
// threshold — plus the backend stream-mode selector and zero buttons.

import { useState } from 'react'
import { api } from '../../api/rest'
import type { TactileMode } from '../../api/types'
import { useAppStore } from '../../state/appStore'

export function TaxelControls() {
  const tactile = useAppStore((s) => s.tactile)
  const setTactile = useAppStore((s) => s.setTactile)
  const control = useAppStore((s) => s.control)
  const setTactileMode = useAppStore((s) => s.setTactileMode)
  const setError = useAppStore((s) => s.setError)
  const [zeroBusy, setZeroBusy] = useState(false)
  const [zeroed, setZeroed] = useState(false)

  const changeStreamMode = async (mode: TactileMode) => {
    try {
      await api.setTactileMode(mode)
      setTactileMode(mode)
    } catch (error) {
      setError(String((error as Error).message ?? error))
    }
  }

  const zero = async () => {
    setZeroBusy(true)
    try {
      await api.zeroTactile(100)
      setZeroed(true)
      setError(null)
    } catch (error) {
      setError(String((error as Error).message ?? error))
    } finally {
      setZeroBusy(false)
    }
  }

  const clearZero = async () => {
    try {
      await api.clearTactileZero()
      setZeroed(false)
    } catch (error) {
      setError(String((error as Error).message ?? error))
    }
  }

  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
      <div className="toolbar">
        <label className="toggle-label">
          <input
            type="radio"
            name="taxel-display"
            checked={tactile.displayMode === 'magnitude'}
            onChange={() => setTactile({ displayMode: 'magnitude' })}
          />
          
          力度大小
        </label>
        <label className="toggle-label">
          <input
            type="radio"
            name="taxel-display"
            checked={tactile.displayMode === 'direction'}
            onChange={() => setTactile({ displayMode: 'direction' })}
          />
          
          方向
        </label>
        <label className="toggle-label">
          <input
            type="radio"
            name="taxel-display"
            checked={tactile.displayMode === 'arrows'}
            onChange={() => setTactile({ displayMode: 'arrows' })}
          />
          
          箭头
        </label>
        {localize(tactile.displayMode === 'direction' && (
          <span className="color-legend direction-legend">
            <span className="dir-right">{localize("+x")}</span>
            <span className="dir-left">{localize("−x")}</span>
            <span className="dir-up">{localize("+y")}</span>
            <span className="dir-down">{localize("−y")}</span>
          </span>
        ))}
        {localize(tactile.displayMode === 'arrows' && (
          <>
            <label className="toggle-label" style={{ gap: 6 }}>
              
              配色
              <select
                value={tactile.colorScheme}
                onChange={(e) =>
                  setTactile({ colorScheme: e.target.value as never })
                }
              >
                <option value="heat">热力图</option>
                <option value="intensity">强度</option>
                <option value="orca">{localize("orca")}</option>
              </select>
            </label>
            <span className="slider-control">
              <span>长度</span>
              <input
                type="range"
                min={0.1}
                max={2}
                step={0.1}
                value={tactile.lengthMult}
                onChange={(e) =>
                  setTactile({ lengthMult: parseFloat(e.target.value) })
                }
              />
              <span>{localize(tactile.lengthMult.toFixed(1))}{localize("x")}</span>
            </span>
            <span className="slider-control">
              <span>粗细</span>
              <input
                type="range"
                min={0.1}
                max={2}
                step={0.1}
                value={tactile.thicknessMult}
                onChange={(e) =>
                  setTactile({ thicknessMult: parseFloat(e.target.value) })
                }
              />
              <span>{localize(tactile.thicknessMult.toFixed(1))}{localize("x")}</span>
            </span>
          </>
        ))}
        <label className="toggle-label">
          <input
            type="checkbox"
            checked={tactile.thresholdEnabled}
            onChange={(e) => setTactile({ thresholdEnabled: e.target.checked })}
          />
          
          显示阈值
          <input
            type="number"
            min={0}
            max={25}
            step={0.5}
            value={tactile.threshold}
            disabled={!tactile.thresholdEnabled}
            onChange={(e) =>
              setTactile({ threshold: parseFloat(e.target.value) || 0 })
            }
          />{localize("\n          N\n        ")}</label>
      </div>

      <div className="toolbar">
        {localize((['resultant', 'taxels', 'combined'] as TactileMode[]).map((mode) => (
          <label key={mode} className="toggle-label">
            <input
              type="radio"
              name="stream-mode"
              checked={control?.tactile_mode === mode}
              onChange={() => void changeStreamMode(mode)}
            />
            {localize(mode)}
          </label>
        )))}
      </div>

      <button className="btn btn-info" onClick={() => void zero()} disabled={zeroBusy}>
        {localize(zeroBusy ? 'Zeroing…' : "Zero")}
      </button>
      {localize(zeroed && (
        <button className="btn btn-secondary" onClick={() => void clearZero()}>
          
          重新归零
        </button>
      ))}
    </div>
  )
}
