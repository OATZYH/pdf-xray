import type { ReactNode } from 'react'

type Props = { title: string; actions?: ReactNode; children: ReactNode }

export function Pane({ title, actions, children }: Props) {
  return (
    <section className="pane" aria-label={title}>
      <div className="pane-head">
        <h2>{title}</h2>
        {actions && <div className="pane-actions">{actions}</div>}
      </div>
      <div className="pane-body">{children}</div>
    </section>
  )
}
