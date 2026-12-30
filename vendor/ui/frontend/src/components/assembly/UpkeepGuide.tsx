import { localize } from '../../i18n/localize'
import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { downloadMedia, mediaUrl } from './media'
import { UPKEEP_STEPS } from './upkeepSteps'
import './assembly.css'
import './upkeep.css'

const PDF = './assembly/upkeep/index-ap-maintenance.pdf'
function PdfLink({ children }: { children: ReactNode }) {
  return (
    <a
      href={mediaUrl(PDF)}
      download
      onClick={(e) => {
        e.preventDefault()
        downloadMedia(PDF)
      }}
    >
      {localize(children)}
    </a>
  )
}

const Animation = lazy(() =>
  import('./UpkeepAnimation').then((m) => ({ default: m.UpkeepAnimation })),
)
class AnimationBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? (
      <p role="alert">
        
        动画未能加载。{localize(' ')}
        <PdfLink>{localize("下载图解 PDF")}</PdfLink>{localize(' ')}
        
        或刷新重试。
      </p>
    ) : (
      this.props.children
    )
  }
}
const STORAGE_KEY = 'orca-ui.upkeep.v3'
function readStep() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    const index = UPKEEP_STEPS.findIndex((step) => step.id === saved?.current)
    return index < 0 ? 0 : index
  } catch {
    return 0
  }
}
export function UpkeepGuide({
  onOpenAssembly,
  onClose,
  safetyControl,
  active = true,
}: {
  onOpenAssembly: () => void
  onClose: () => void
  safetyControl: ReactNode
  active?: boolean
}) {
  const [selected, setSelected] = useState(readStep)
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ ...saved, current: UPKEEP_STEPS[selected].id }),
      )
    } catch {
      /* Playback remains available without browser storage. */
    }
  }, [selected])
  return (
    <section id="maintenance" className="assembly-app upkeep-app" aria-label={localize("Maintenance")}>
      <header className="assembly-header">
        <div className="assembly-brand">
          <i className="assembly-logo" role="img" aria-label={localize("ORCA")} />
          <span>{localize("MAINTENANCE")}</span>
        </div>
        <div className="assembly-header-actions">
          {localize(safetyControl)}
          <button className="assembly-close" onClick={onClose} aria-label={localize("Close maintenance")}>
            
            关闭 ×
          </button>
        </div>
      </header>
      <div className="upkeep-main">
        <div className="upkeep-section-heading">
          <span className="assembly-eyebrow">{localize("维护 · 基础版右手 · Dynamixel")}</span>
          <PdfLink>{localize("下载 PDF ↓")}</PdfLink>
        </div>
        <p className="upkeep-intro">
          
          普通手指有六个绳索末端，拇指有八个。其他末端保持固定在绕线轮上，只拆出需要操作的部件，销钉和轴承留在原位。
        </p>
        <h2>{localize("逐步演示更换食指 AP 绳索")}</h2>
        <AnimationBoundary>
          <Suspense fallback={<p role="status">{localize("Loading the walkthrough…")}</p>}>
            <Animation selected={selected} onSelect={setSelected} active={active} />
          </Suspense>
        </AnimationBoundary>
        <button className="assembly-text-button upkeep-reference" onClick={onOpenAssembly}>
          
          装配指南：打结与穿线 →
        </button>
      </div>
    </section>
  )
}
