import { type MouseEvent, useEffect, useRef, useState } from 'react'
import type { Item } from '../pdf/content/item.ts'
import type { PageView, PdfRenderer } from '../render/pdf-page.ts'
import { itemsAt } from './hit-test.ts'
import { Pane } from './Pane.tsx'
import { strings } from './strings.ts'

const SCALES = [0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4]
/** How close the pointer must be to a thin item, in CSS pixels. */
const TOLERANCE = 2

type Props = {
  renderer: PdfRenderer
  pageIndex: number
  pageCount: number
  onPageChange(index: number): void
  items: Item[]
  selected: number[]
  onHover(item: Item | null): void
  /** Called with null for a click on empty space. */
  onPin(item: Item | null): void
}

export function PagePane({ renderer, pageIndex, pageCount, onPageChange, items, selected, onHover, onPin }: Props) {
  const container = useRef<HTMLDivElement>(null)
  const [view, setView] = useState<PageView | null>(null)
  const [zoom, setZoom] = useState(3)
  const scale = SCALES[zoom]
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    renderer.draw(pageIndex, scale, container.current!, controller.signal).then(
      (drawn) => {
        setView(drawn)
        setFailed(false)
      },
      (error: unknown) => {
        if (controller.signal.aborted) return
        console.error(error)
        setFailed(true)
      },
    )
    return () => controller.abort()
  }, [renderer, pageIndex, scale])

  function itemUnder(event: MouseEvent): Item | null {
    if (!view) return null
    const box = container.current!.getBoundingClientRect()
    const [x, y] = view.toPdf(event.clientX - box.left, event.clientY - box.top)
    return itemsAt(items, x, y, TOLERANCE / scale)[0] ?? null
  }

  return (
    <Pane
      title={strings.page}
      actions={
        <>
          <button type="button" aria-label={strings.previousPage} disabled={pageIndex === 0} onClick={() => onPageChange(pageIndex - 1)}>‹</button>
          <label>
            <input
              type="number"
              aria-label={strings.pageNumber}
              min={1}
              max={pageCount}
              value={pageIndex + 1}
              onChange={(event) => {
                const number = event.target.valueAsNumber
                if (number >= 1 && number <= pageCount) onPageChange(Math.floor(number) - 1)
              }}
            />{' '}
            / {pageCount}
          </label>
          <button type="button" aria-label={strings.nextPage} disabled={pageIndex >= pageCount - 1} onClick={() => onPageChange(pageIndex + 1)}>›</button>
          <button type="button" aria-label={strings.zoomOut} disabled={zoom === 0} onClick={() => setZoom(zoom - 1)}>−</button>
          <span>{scale * 100}%</span>
          <button type="button" aria-label={strings.zoomIn} disabled={zoom === SCALES.length - 1} onClick={() => setZoom(zoom + 1)}>+</button>
        </>
      }
    >
      {failed && <p role="alert">{strings.pageFailed}</p>}
      <div className="page-area" onClick={(event) => onPin(itemUnder(event))}>
        <div className="page" onMouseMove={(event) => onHover(itemUnder(event))} onMouseLeave={() => onHover(null)}>
          <div ref={container} />
          {view && (
            <svg className="overlay" width={view.width} height={view.height}>
              {selected.map((id) => items[id] && <Outline key={id} item={items[id]} view={view} />)}
            </svg>
          )}
        </div>
      </div>
    </Pane>
  )
}

function Outline({ item: { quad }, view }: { item: Item; view: PageView }) {
  const points = [0, 2, 4, 6].map((i) => view.toScreen(quad[i], quad[i + 1]).join(','))
  return <polygon className="selected" points={points.join(' ')} />
}
