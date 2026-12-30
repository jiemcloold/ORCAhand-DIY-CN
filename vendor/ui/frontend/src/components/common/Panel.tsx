import { localize } from '../../i18n/localize'
import type { ReactNode } from 'react'

export function Panel({
  title,
  toolbar,
  children,
}: {
  title: string
  toolbar?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="panel">
      <div className="panel-header">
        <h2>{localize(title)}</h2>
        {localize(toolbar)}
      </div>
      {localize(children)}
    </section>
  )
}
