import { localize } from '../../i18n/localize'
import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { EStopButton } from '../header/EStopButton'
import './assembly-card.css'

const Guide = lazy(() => import('./AssemblyGuide').then((m) => ({ default: m.AssemblyGuide })))
const UpkeepGuide = lazy(() => import('./UpkeepGuide').then((m) => ({ default: m.UpkeepGuide })))
class GuideBoundary extends Component<
  { children: ReactNode; onClose: () => void },
  { failed: boolean }
> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? (
      <div className="assembly-loading">
        <EStopButton />
        <p>装配指南未能加载，已保存的进度仍然保留。</p>
        <button className="btn" onClick={this.props.onClose}>
          
          返回装配维护
        </button>
      </div>
    ) : (
      this.props.children
    )
  }
}

function GuidePopup({ onClose, maintenance, onOpenAssembly, assemblyOpen }: {
  onClose: () => void
  maintenance?: boolean
  onOpenAssembly?: () => void
  assemblyOpen?: boolean
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const node = dialog.current!
    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    const previousOverflow = document.body.style.overflow
    node.showModal()
    document.body.style.overflow = 'hidden'
    return () => {
      node.close()
      document.body.style.overflow = previousOverflow
      requestAnimationFrame(() => {
        if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true })
      })
    }
  }, [])
  return createPortal(
    <dialog
      ref={dialog}
      className="assembly-dialog"
      aria-label={localize(maintenance ? 'Maintenance' : "Assembly instructions")}
      onCancel={(e) => {
        if (e.target === e.currentTarget) {
          e.preventDefault()
          onClose()
        }
      }}
    >
      <GuideBoundary onClose={onClose}>
        <Suspense
          fallback={
            <div className="assembly-loading">
              <EStopButton />
              <p>{localize(maintenance ? 'Opening maintenance…' : 'Opening your assembly guide…')}</p>
              <button className="btn" onClick={onClose}>
                关闭
              </button>
            </div>
          }
        >
          {localize(maintenance ? (
            <UpkeepGuide onClose={onClose} onOpenAssembly={onOpenAssembly!} active={!assemblyOpen} safetyControl={<EStopButton />} />
          ) : (
            <Guide onClose={onClose} safetyControl={<EStopButton />} />
          ))}
        </Suspense>
      </GuideBoundary>
    </dialog>,
    document.body,
  )
}
export function AssemblyCard() {
  const [open, setOpen] = useState(false),
    [maintenance, setMaintenance] = useState(false)
  return (
    <>
      <section className="assembly-launch">
        <div className="assembly-launch-icon" aria-hidden="true">
          ◈
        </div>
        <div className="assembly-launch-copy">
          <span className="assembly-launch-kicker">{localize("装配 · V2.1")}</span>
          <h2>装配说明</h2>
          <p>
            
            按照照片、视频和检查提示逐步装配。离开时会自动保存当前进度。
          </p>
        </div>
        <div className="assembly-launch-actions">
          <button type="button" className="btn btn-info" onClick={() => setOpen(true)}>
            
            打开装配指南
          </button>
          <button
            type="button"
            className="btn btn-info"
            aria-haspopup="dialog"
            onClick={() => setMaintenance(true)}
          >{localize("\n            Maintenance\n          ")}</button>
        </div>
      </section>
      {localize(maintenance && (
        <GuidePopup maintenance onClose={() => setMaintenance(false)} onOpenAssembly={() => setOpen(true)} assemblyOpen={open} />
      ))}
      {localize(open && <GuidePopup onClose={() => setOpen(false)} />)}
    </>
  )
}
