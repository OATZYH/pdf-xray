import { stepLabel, strings } from './strings.ts'
import type { Selection } from './selection.ts'

export function Breadcrumb({ selection, isPinned }: { selection: Selection | null; isPinned: boolean }) {
  if (!selection || selection.steps.length === 0) return <p className="breadcrumb">{strings.breadcrumbIdle}</p>
  return (
    <nav className="breadcrumb" aria-label={strings.breadcrumb}>
      {isPinned && <span className="pin" title={strings.pinned}>📌</span>}
      <ol lang="en">
        {selection.steps.map((step, i) => (
          <li key={i} className={step.isStrong ? 'strong-step' : undefined}>{stepLabel(step)}</li>
        ))}
      </ol>
    </nav>
  )
}
