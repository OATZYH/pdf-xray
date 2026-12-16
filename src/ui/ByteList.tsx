import { useVirtualizer } from '@tanstack/react-virtual'
import { type MouseEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { type SourceId, sourceKey, type Span } from '../pdf/syntax/span.ts'
import type { SourceView } from '../protocol.ts'
import { RowIndex } from './row-index.ts'
import { byteAtColumn, type Ranges, rowContent } from './row-text.tsx'
import type { Highlights } from './selection.ts'
import { strings } from './strings.ts'

const ROW_HEIGHT = 20

/**
 * Browsers limit how tall an element can be, and a 30 MB hex dump goes past it. So the list holds
 * at most this many rows, and moves along the file as the user scrolls (ADR-006).
 */
const WINDOW_ROWS = 500_000
/** Move the window when this few rows are left before its edge. */
const EDGE_ROWS = 1_000

export type ByteSection = SourceView & { title?: string }

type Props = {
  sections: ByteSection[]
  highlights: Highlights
  isHex?: boolean
  /** Scrolls to the first strong highlight whenever this changes to a new object. */
  scrollKey: unknown
  onHover(source: SourceId, offset: number): void
  onLeave(): void
  onPin(): void
}

/** Shows the bytes of one or more sources as rows of text or hex, with highlights. */
export function ByteList({ sections, highlights, isHex = false, scrollKey, onHover, onLeave, onPin }: Props) {
  const scroller = useRef<HTMLDivElement>(null)
  const index = useMemo(() => new RowIndex(sections, isHex), [sections, isHex])
  const ranges = useMemo(() => rangesBySource(highlights), [highlights])

  const lastStart = Math.max(0, index.count - WINDOW_ROWS)
  const [wantedStart, setWindowStart] = useState(0)
  const windowStart = Math.min(wantedStart, lastStart)
  /** Where to scroll once the window has moved, in rows of the new window. */
  const afterMove = useRef<number | null>(null)

  const virtualizer = useVirtualizer({
    count: Math.min(WINDOW_ROWS, index.count),
    getScrollElement: () => scroller.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 10,
  })

  useLayoutEffect(() => {
    if (afterMove.current === null || !scroller.current) return
    scroller.current.scrollTop = afterMove.current * ROW_HEIGHT
    afterMove.current = null
    // The browser would report this scroll a frame late, and flash the wrong rows until then.
    scroller.current.dispatchEvent(new Event('scroll'))
  }, [windowStart])

  /** Moves the window so `row` is near its middle, with `row` at `fraction` of the way down the pane. */
  function showRow(row: number, fraction: number) {
    const pane = scroller.current
    if (!pane) return
    const top = row - (pane.clientHeight / ROW_HEIGHT) * fraction
    const isInWindow = row >= windowStart && row < windowStart + WINDOW_ROWS
    const start = isInWindow ? windowStart : Math.max(0, Math.min(Math.round(row - WINDOW_ROWS / 2), lastStart))
    if (start === windowStart) pane.scrollTop = (top - start) * ROW_HEIGHT
    else {
      afterMove.current = top - start
      setWindowStart(start)
    }
  }

  function followScroll() {
    const pane = scroller.current
    if (!pane || index.count <= WINDOW_ROWS) return
    const top = pane.scrollTop / ROW_HEIGHT
    const isNearEnd = top > WINDOW_ROWS - EDGE_ROWS && windowStart < lastStart
    const isNearStart = top < EDGE_ROWS && windowStart > 0
    if (!isNearEnd && !isNearStart) return
    const start = Math.max(0, Math.min(Math.round(windowStart + top - WINDOW_ROWS / 2), lastStart))
    afterMove.current = windowStart + top - start
    setWindowStart(start)
  }

  useEffect(() => {
    if (!scrollKey) return
    const row = [...highlights.strong, ...highlights.light]
      .map((span) => index.find(sourceKey(span.source), span.start))
      .find((found) => found !== null)
    if (row !== undefined) showRow(row, 0.4)
    // Scrolls on a new pin only, not whenever a highlight changes.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [scrollKey, index])

  function hover(event: MouseEvent) {
    const code = (event.target as Element).closest<HTMLElement>('[data-row]')
    const row = code && index.row(Number(code.dataset.row))
    if (!row || row.kind === 'title') return onLeave()
    const box = code.getBoundingClientRect()
    const column = Math.floor(((event.clientX - box.left) / box.width) * code.textContent.length)
    onHover(row.section.id, byteAtColumn(row, column))
  }

  const visible = virtualizer.getVirtualItems()
  return (
    <div className="bytes-frame">
      {index.count > WINDOW_ROWS && (
        <input
          className="position"
          type="range"
          aria-label={strings.filePosition}
          min={0}
          max={index.count - 1}
          value={windowStart + (visible[0]?.index ?? 0)}
          onChange={(event) => showRow(event.target.valueAsNumber, 0)}
        />
      )}
      <div
        className="bytes"
        ref={scroller}
        tabIndex={0}
        onScroll={followScroll}
        onMouseMove={hover}
        onMouseLeave={onLeave}
        onClick={onPin}
      >
        <div className="byte-rows" style={{ height: virtualizer.getTotalSize() }}>
          {visible.map(({ key, index: position, start }) => {
            const rowIndex = windowStart + position
            if (rowIndex >= index.count) return null
            const row = index.row(rowIndex)
            const style = { transform: `translateY(${start}px)` }
            if (row.kind === 'title') {
              return <div key={key} className="byte-row byte-title" style={style}>{row.text}</div>
            }
            return (
              <div key={key} className="byte-row" style={style}>
                <span className="offset">
                  {row.kind === 'hex' ? row.start.toString(16).toUpperCase().padStart(8, '0') : row.start}
                </span>
                <code data-row={rowIndex}>{rowContent(row, ranges.get(sourceKey(row.section.id)))}</code>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

function rangesBySource({ strong, light }: Highlights): Map<string, Ranges> {
  const bySource = new Map<string, Ranges>()
  const add = (kind: keyof Ranges, spans: Span[]) => {
    for (const span of spans) {
      const key = sourceKey(span.source)
      const ranges = bySource.get(key) ?? { strong: [], light: [] }
      ranges[kind].push(span)
      bySource.set(key, ranges)
    }
  }
  add('strong', strong)
  add('light', light)
  return bySource
}
