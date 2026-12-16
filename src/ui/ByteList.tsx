import { useVirtualizer } from '@tanstack/react-virtual'
import { type MouseEvent, type ReactNode, useEffect, useMemo, useRef } from 'react'
import { type SourceId, sourceKey, type Span } from '../pdf/syntax/span.ts'
import type { SourceView } from '../protocol.ts'
import { RowIndex } from './row-index.ts'
import type { Highlights } from './selection.ts'

const ROW_HEIGHT = 20

export type ByteSection = SourceView & { title?: string }

type Props = {
  sections: ByteSection[]
  highlights: Highlights
  /** Scrolls to the first strong highlight whenever this changes to a new object. */
  scrollKey: unknown
  onHover(source: SourceId, offset: number): void
  onLeave(): void
  onPin(): void
}

/** Shows the bytes of one or more sources as rows of text, with highlights. */
export function ByteList({ sections, highlights, scrollKey, onHover, onLeave, onPin }: Props) {
  const scroller = useRef<HTMLDivElement>(null)
  const index = useMemo(() => new RowIndex(sections), [sections])
  const ranges = useMemo(() => rangesBySource(highlights), [highlights])
  const virtualizer = useVirtualizer({
    count: index.count,
    getScrollElement: () => scroller.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 10,
  })

  useEffect(() => {
    if (!scrollKey) return
    const row = [...highlights.strong, ...highlights.light]
      .map((span) => index.find(sourceKey(span.source), span.start))
      .find((found) => found !== null)
    if (row !== undefined) virtualizer.scrollToIndex(row, { align: 'center' })
    // Scrolls on a new pin only, not whenever a highlight changes.
    // eslint-disable-next-line react/exhaustive-deps
  }, [scrollKey, index])

  function hover(event: MouseEvent) {
    const code = (event.target as Element).closest<HTMLElement>('[data-row]')
    if (!code) return onLeave()
    const row = index.row(Number(code.dataset.row))
    if (row.kind !== 'bytes' || row.end === row.start) return
    const box = code.getBoundingClientRect()
    const column = Math.floor(((event.clientX - box.left) / box.width) * code.textContent.length)
    onHover(row.section.id, Math.max(row.start, Math.min(row.start + column, row.end - 1)))
  }

  return (
    <div className="bytes" ref={scroller} tabIndex={0} onMouseMove={hover} onMouseLeave={onLeave} onClick={onPin}>
      <div className="byte-rows" style={{ height: virtualizer.getTotalSize() }}>
        {virtualizer.getVirtualItems().map(({ key, index: rowIndex, start }) => {
          const row = index.row(rowIndex)
          const style = { transform: `translateY(${start}px)` }
          if (row.kind === 'title') {
            return <div key={key} className="byte-row byte-title" style={style}>{row.text}</div>
          }
          const section = ranges.get(sourceKey(row.section.id))
          return (
            <div key={key} className="byte-row" style={style}>
              <span className="offset">{row.start}</span>
              <code data-row={rowIndex}>{highlight(row.section.bytes, row.start, row.end, section)}</code>
            </div>
          )
        })}
      </div>
    </div>
  )
}

type Ranges = { strong: Span[]; light: Span[] }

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

/** A row's text, cut wherever a highlight starts or ends. */
function highlight(bytes: Uint8Array, start: number, end: number, ranges: Ranges | undefined): ReactNode {
  const overlaps = (span: Span) => span.start < end && span.end > start
  const strong = ranges?.strong.filter(overlaps) ?? []
  const light = ranges?.light.filter(overlaps) ?? []
  if (strong.length === 0 && light.length === 0) return toText(bytes, start, end)

  const cuts = new Set([start, end])
  for (const span of [...strong, ...light]) {
    cuts.add(Math.max(span.start, start))
    cuts.add(Math.min(span.end, end))
  }
  const positions = [...cuts].sort((a, b) => a - b)
  return positions.slice(0, -1).map((from, i) => {
    const covers = (span: Span) => span.start <= from && from < span.end
    const className = strong.some(covers) ? 'strong' : light.some(covers) ? 'light' : undefined
    return <span key={from} className={className}>{toText(bytes, from, positions[i + 1])}</span>
  })
}

/** One character per byte, so a column is always one byte. Line endings show as a space. */
function toText(bytes: Uint8Array, start: number, end: number): string {
  let text = ''
  for (let i = start; i < end; i++) {
    const byte = bytes[i]
    if (byte === 0x0a || byte === 0x0d || byte === 0x09) text += ' '
    else text += byte >= 0x20 && byte < 0x7f ? String.fromCharCode(byte) : '·'
  }
  return text
}
