import type { ReactNode } from 'react'
import { strings } from './strings.ts'

type Props = {
  title: string
  actions?: ReactNode
  /** Given when the pane can be collapsed to its header. */
  collapse?: { isOpen: boolean; onToggle(): void }
  children: ReactNode
}

export function Pane({ title, actions, collapse, children }: Props) {
  const isOpen = collapse?.isOpen ?? true
  return (
    <section className="pane" aria-label={title}>
      <div className="pane-head">
        <h2>
          {collapse ? (
            <button
              type="button"
              className="pane-toggle"
              aria-expanded={isOpen}
              title={isOpen ? strings.collapse : strings.expand}
              onClick={collapse.onToggle}
            >
              <span aria-hidden="true">{isOpen ? '▾' : '▸'}</span> {title}
            </button>
          ) : (
            title
          )}
        </h2>
        {actions && isOpen && <div className="pane-actions">{actions}</div>}
      </div>
      {/* Kept in place while collapsed, so the scroll position isn't lost. */}
      <div className="pane-body" inert={!isOpen}>{children}</div>
    </section>
  )
}
