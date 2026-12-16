import type { Item } from '../pdf/content/item.ts'
import type { Span } from '../pdf/syntax/span.ts'
import type { TraceStep } from '../pdf/trace/trace.ts'

/** What the user is pointing at or has pinned. Every pane draws its highlights from this. */
export type Selection = {
  items: number[]
  /** Empty until the worker has replied. */
  steps: TraceStep[]
  /** Highlighted at once, before the worker replies. */
  spans: Span[]
}

export type Highlights = { strong: Span[]; light: Span[] }

export function selectItem(item: Item, steps: TraceStep[] = []): Selection {
  return { items: [item.id], steps, spans: item.spans }
}

export function highlightsOf(selection: Selection | null): Highlights {
  if (!selection) return { strong: [], light: [] }
  const strong = selection.steps.filter((step) => step.isStrong).flatMap((step) => step.spans)
  return {
    strong: strong.length > 0 ? strong : selection.spans,
    light: selection.steps.filter((step) => !step.isStrong).flatMap((step) => step.spans),
  }
}
