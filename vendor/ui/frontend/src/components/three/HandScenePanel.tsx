import { localize } from '../../i18n/localize'
// The URDF hand scene as a panel, with its own asset loading. Shared by the
// dashboard (where it is the always-present centrepiece) and the 3D tab
// (where it gets the full window height).
//
// The bundle, fingertips and sensor mounts are all per-side and the backend
// serves whichever hand it currently believes is plugged in, so a model swap
// re-fetches rather than re-renders.

import { lazy, Suspense, useEffect, useState } from 'react'
import { ErrorBoundary } from '../common/ErrorBoundary'
import { api } from '../../api/rest'
import { useAppStore } from '../../state/appStore'
import { Panel } from '../common/Panel'
import type { HandAssets } from './HandScene'
import { SceneControls } from './SceneControls'

// The renderer is most of the bundle. This panel is on the front page, so it
// loads as its own chunk: the console paints while three.js is still in
// flight, and the asset fetch below runs in parallel with the download.
const HandScene = lazy(() =>
  import('./HandScene').then((m) => ({ default: m.HandScene })),
)

export function HandScenePanel({ height }: { height: string | number }) {
  const status = useAppStore((s) => s.status)
  const handInfo = useAppStore((s) => s.handInfo)
  const side = handInfo?.side ?? null
  const [assets, setAssets] = useState<HandAssets | null>(null)
  const [assetError, setAssetError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    Promise.all([
      api.modelMetadata(),
      api.modelFingertips(),
      // Tactile extras are optional — non-touch hands have neither.
      api.modelSensorMounts().catch(() => null),
      api.taxelGeometry().catch(() => null),
    ])
      .then(([metadata, fingertips, sensorMounts, taxelGeometry]) => {
        if (cancelled) return
        setAssets({ metadata, fingertips, sensorMounts, taxelGeometry })
        setAssetError(null)
      })
      .catch((error) => {
        if (!cancelled) setAssetError(String(error.message ?? error))
      })
    return () => {
      cancelled = true
    }
  }, [side])

  // A disconnected hand still has a model and can preview teleop targets.
  // This fallback is only for rendering; hardware controls keep their real capabilities.
  const caps = status?.capabilities ?? { motors: false, tactile: false, encoders: false, feedback_loop: false, declared: {}, degraded: false }

  if (assetError) {
    return (
      <Panel title={localize("3D View")}>
        <div className="detecting-card">
          <div className="big">缺少三维模型文件</div>
          <div>{localize(assetError)}</div>
        </div>
      </Panel>
    )
  }

  // With no session the scene has no capabilities to know which layers exist,
  // so the panel holds its place on the page rather than vanishing from it.
  if (!assets || !handInfo) {
    return (
      <Panel title={localize("3D View")}>
        <div className="detecting-card" style={{ minHeight: 320 }}>
          <div className="big">正在加载</div>
          <div>正在读取机械手模型…</div>
        </div>
      </Panel>
    )
  }

  return (
    <Panel
      title={localize(`三维模型 · ${assets.metadata.side === 'right' ? '右手' : '左手'}`)}
      toolbar={<SceneControls />}
    >
      <div style={{ height, minHeight: 320 }}>
        <ErrorBoundary
          label="The 3D view"
          fallback={(error) => (
            <div className="detecting-card" title={localize(error.message)}>此窗口无法显示三维视图</div>
          )}
        >
          <Suspense
            fallback={<div className="detecting-card">正在加载三维显示程序</div>}
          >
            <HandScene assets={assets} joints={handInfo.joints} caps={caps} />
          </Suspense>
        </ErrorBoundary>
      </div>
    </Panel>
  )
}
