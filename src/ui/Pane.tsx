import type { ReactNode } from 'react'

export function Pane({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="pane" aria-label={title}>
      <h2>{title}</h2>
      <div className="pane-body">{children}</div>
    </section>
  )
}
