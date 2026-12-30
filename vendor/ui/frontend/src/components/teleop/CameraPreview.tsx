import { localize } from '../../i18n/localize'
// Annotated camera frames from the streamer child (teleop.preview topic,
// base64 JPEG ≤10 Hz). Bandwidth is opt-in twice over: the WS subscription
// only exists while this panel wants frames, and the child only encodes
// frames while config.preview is true. The <img> is updated outside React
// state (streamStore slot + rAF); the skeleton overlay is green when the
// orientation gate passes and gray when it's rejecting the pose.

import { useEffect, useRef, useState } from 'react'
import { api } from '../../api/rest'
import { subscribeTopic, unsubscribeTopic } from '../../api/streamClient'
import { TOPICS } from '../../api/types'
import { useStreamFrame } from '../../hooks/useStreamFrame'
import { isTeleopActive, useTeleopStore } from '../../state/teleopStore'
import { Panel } from '../common/Panel'
import { TrackingDot } from './TeleopIndicators'

const CAMERA_SOURCES = new Set(['mediapipe'])

export function CameraPreview() {
  const session = useTeleopStore((s) => s.session)
  const [enabled, setEnabled] = useState(true)
  const [hasFrame, setHasFrame] = useState(false)
  const imgRef = useRef<HTMLImageElement>(null)
  const lastSeq = useRef<number | null>(null)

  const show =
    isTeleopActive(session) &&
    session?.source != null &&
    CAMERA_SOURCES.has(session.source)
  const streaming = show && enabled
  const sessionId = session?.session_id ?? null

  useEffect(() => {
    // fresh session: forget the previous session's frames
    lastSeq.current = null
    setHasFrame(false)
  }, [sessionId])

  useEffect(() => {
    if (!streaming) return
    subscribeTopic(TOPICS.teleopPreview)
    void api.teleopConfig({ preview: true }).catch(() => undefined)
    return () => {
      unsubscribeTopic(TOPICS.teleopPreview)
      void api.teleopConfig({ preview: false }).catch(() => undefined)
    }
  }, [streaming])

  useStreamFrame((frames) => {
    const preview = frames.teleop.preview
    if (!preview || !imgRef.current) return
    if (preview.seq !== null && preview.seq === lastSeq.current) return
    lastSeq.current = preview.seq
    imgRef.current.src = `data:image/jpeg;base64,${preview.jpeg}`
    setHasFrame(true) // no-op re-render once true (Object.is bailout)
  })

  if (!show || !session) return null

  return (
    <Panel
      title={localize("Camera")}
      toolbar={
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <TrackingDot session={session} />
          <label className="toggle-label">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
            />
            
            实时摄像头画面
          </label>
        </div>
      }
    >
      {localize(enabled ? (
        <div className="teleop-preview-stage">
          <img
            ref={imgRef}
            className="teleop-preview-img"
            style={hasFrame ? undefined : { display: 'none' }}
            alt={localize("camera preview with hand landmarks")}
          />
          {localize(!hasFrame && (
            <div className="teleop-preview-waiting">{localize("\n              \n              正在等待浏览器传来的摄像头画面。启动预览后，请保持此页面打开。\n            ")}</div>
          ))}
        </div>
      ) : (
        <p className="setup-card-hint">
          
          已关闭画面预览，仍可在控制卡片中查看手部识别状态
        </p>
      ))}
    </Panel>
  )
}
