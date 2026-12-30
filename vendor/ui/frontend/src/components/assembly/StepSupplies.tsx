import { localize } from '../../i18n/localize'
import { useRef, useState } from 'react'
import { GuideText } from './GuideEditing'
import type { Build } from './buildContent'
import { stepPartImages } from './stepPartImages'
import { mediaImage } from './media'

export function StepSupplies({
  step,
  build,
  parts,
  tools,
}: {
  step: string
  build: Build
  parts: string[]
  tools: string[]
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    [kind, setKind] = useState<'parts' | 'tools'>('parts')
  function show(next: 'parts' | 'tools') {
    setKind(next)
    dialog.current?.showModal()
  }
  return (
    <div className="assembly-step-supplies">
      {localize(parts.length > 0 && (
        <button className="assembly-secondary" onClick={() => show('parts')}>{localize("\n          Parts\n        ")}</button>
      ))}
      {localize(tools.length > 0 && (
        <button className="assembly-secondary" onClick={() => show('tools')}>{localize("\n          Tools\n        ")}</button>
      ))}
      <dialog
        ref={dialog}
        className="assembly-parts-dialog assembly-step-parts-dialog"
        aria-label={localize(kind === 'parts' ? "Parts for this step" : "Tools for this step")}
        onCancel={(e) => e.stopPropagation()}
        onClick={(e) => {
          if (e.target === e.currentTarget) dialog.current?.close()
        }}
      >
        <div className="assembly-row assembly-parts-dialog-header">
          <h3>{localize(kind === 'parts' ? 'Parts' : 'Tools')}</h3>
          <button className="assembly-secondary" autoFocus onClick={() => dialog.current?.close()}>
            关闭 {localize(kind)} ×
          </button>
        </div>
        {localize(kind === 'parts' ? (
          <div className="assembly-part-detail-grid">
            {localize(parts.map((item, i) => (
              <figure key={i}>
                <div className="assembly-step-part-images">
                  {localize(stepPartImages(item, build, step).map((image) => (
                    <img
                      key={image.src}
                      {...mediaImage(image.src)}
                      alt={localize(image.label)}
                      title={localize(image.label)}
                    />
                  )))}
                </div>
                <figcaption>
                  <GuideText field={`${step}/part/${i}`} text={item} label={`Part ${i + 1}`} />
                </figcaption>
              </figure>
            )))}
          </div>
        ) : (
          <ul className="assembly-step-tools">
            {localize(tools.map((item, i) => (
              <li key={i}>
                <GuideText field={`${step}/tool/${i}`} text={item} label={`Tool ${i + 1}`} />
              </li>
            )))}
          </ul>
        ))}
      </dialog>
    </div>
  )
}
