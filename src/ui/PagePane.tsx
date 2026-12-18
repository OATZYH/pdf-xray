import { type MouseEvent, useEffect, useMemo, useRef, useState } from 'react'
import type { Item } from '../pdf/content/item.ts'
import type { PageView, PdfRenderer, TextRun } from '../render/pdf-page.ts'
import { compareText } from './compare.ts'
import { itemsAt } from './hit-test.ts'
import { Pane } from './Pane.tsx'
import { itemLabel, strings } from './strings.ts'

const SCALES = [0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4]
/** How close the pointer must be to a thin item, in CSS pixels. */
const TOLERANCE = 2
/** Keeps the list of overlapping items short on pages with thousands of stacked shapes. */
const MAX_LISTED = 50

/** The items under the pointer, topmost first, and which of them is chosen. */
type Stack = { items: Item[]; index: number }

type Props = {
  renderer: PdfRenderer
  pageIndex: number
  pageCount: number
  onPageChange(index: number): void
  items: Item[]
  selected: number[]
  isPinned: boolean
  onHover(item: Item | null): void
  /** Called with null for a click on empty space. */
  onPin(item: Item | null): void
}

export function PagePane(props: Props) {
  const { renderer, pageIndex, pageCount, onPageChange, items, selected, isPinned, onHover, onPin } = props
  const container = useRef<HTMLDivElement>(null)
  const area = useRef<HTMLDivElement>(null)
  const [view, setView] = useState<PageView | null>(null)
  const [zoom, setZoom] = useState(3)
  const [failed, setFailed] = useState(false)
  const [showsInvisible, setShowsInvisible] = useState(false)
  const [stack, setStack] = useState<Stack>({ items: [], index: 0 })
  const scale = SCALES[zoom]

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

  // ── Comparing with pdf.js ────────────────────────────────────────────────

  const [isComparing, setComparing] = useState(false)
  const [runs, setRuns] = useState<{ pageIndex: number; runs: TextRun[] } | null>(null)
  useEffect(() => {
    if (!isComparing) return
    let active = true
    renderer.textRuns(pageIndex).then((found) => active && setRuns({ pageIndex, runs: found }), console.error)
    return () => {
      active = false
    }
  }, [isComparing, renderer, pageIndex])
  const shownRuns = isComparing && runs?.pageIndex === pageIndex ? runs.runs : null
  const comparison = useMemo(
    () => (shownRuns && items.length > 0 ? compareText(items, shownRuns) : null),
    [items, shownRuns],
  )
  const differences = comparison ? comparison.mismatched.size + comparison.missing : 0

  // ── Pointing at items ────────────────────────────────────────────────────

  const invisible = useMemo(() => items.filter((item) => item.invisible), [items])
  const reachable = useMemo(
    () => (showsInvisible ? items : items.filter((item) => !item.invisible)),
    [items, showsInvisible],
  )

  function point(event: MouseEvent) {
    if (!view) return
    const box = container.current!.getBoundingClientRect()
    const [x, y] = view.toPdf(event.clientX - box.left, event.clientY - box.top)
    const found = itemsAt(reachable, x, y, TOLERANCE / scale)
    const isSame = found.length === stack.items.length && found.every((item, i) => item === stack.items[i])
    const next = isSame ? stack : { items: found, index: 0 }
    if (!isSame && !isPinned) setStack(next)
    onHover(next.items[next.index] ?? null)
    return next
  }

  function pinAt(event: MouseEvent) {
    const next = point(event)
    if (next) setStack(next)
    onPin(next?.items[next.index] ?? null)
  }

  function choose(index: number) {
    setStack({ ...stack, index })
    onPin(stack.items[index])
  }

  // A new pin may be off screen, for example when it was chosen in another pane.
  useEffect(() => {
    if (!isPinned) return
    area.current?.querySelector('.selected')?.scrollIntoView({ block: 'center', inline: 'center' })
  }, [isPinned, selected, view])

  // React's own wheel listener can't stop the page from scrolling, so this one is added by hand.
  useEffect(() => {
    const element = area.current
    if (!element) return
    const cycle = (event: WheelEvent) => {
      if (!event.altKey || stack.items.length === 0) return
      event.preventDefault()
      const step = (event.deltaY || event.deltaX) > 0 ? 1 : -1
      const index = Math.max(0, Math.min(stack.index + step, stack.items.length - 1))
      if (index === stack.index) return
      setStack({ ...stack, index })
      if (isPinned) onPin(stack.items[index])
      else onHover(stack.items[index])
    }
    element.addEventListener('wheel', cycle, { passive: false })
    return () => element.removeEventListener('wheel', cycle)
  }, [stack, isPinned, onHover, onPin])

  function changePage(index: number) {
    setStack({ items: [], index: 0 })
    onPageChange(index)
  }

  const actions = (
    <>
      {comparison && (
        <span role="status" className={differences > 0 ? 'badge bad' : 'badge'}>
          {strings.mismatches(differences, comparison.total)}
        </span>
      )}
      <button type="button" aria-pressed={isComparing} onClick={() => setComparing(!isComparing)}>
        {strings.compare}
      </button>
      <button type="button" aria-pressed={showsInvisible} onClick={() => setShowsInvisible(!showsInvisible)}>
        {strings.showInvisible}
        {showsInvisible && ` · ${strings.invisibleCount(invisible.length)}`}
      </button>
      <button type="button" aria-label={strings.previousPage} disabled={pageIndex === 0} onClick={() => changePage(pageIndex - 1)}>‹</button>
      <label>
        <input
          type="number"
          aria-label={strings.pageNumber}
          min={1}
          max={pageCount}
          value={pageIndex + 1}
          onChange={(event) => {
            const number = event.target.valueAsNumber
            if (number >= 1 && number <= pageCount) changePage(Math.floor(number) - 1)
          }}
        />{' '}
        / {pageCount}
      </label>
      <button type="button" aria-label={strings.nextPage} disabled={pageIndex >= pageCount - 1} onClick={() => changePage(pageIndex + 1)}>›</button>
      <button type="button" aria-label={strings.zoomOut} disabled={zoom === 0} onClick={() => setZoom(zoom - 1)}>−</button>
      <span>{scale * 100}%</span>
      <button type="button" aria-label={strings.zoomIn} disabled={zoom === SCALES.length - 1} onClick={() => setZoom(zoom + 1)}>+</button>
    </>
  )

  return (
    <Pane title={strings.page} actions={actions}>
      {failed && <p role="alert">{strings.pageFailed}</p>}
      <div className="page-area" ref={area} onClick={pinAt}>
        <div className="page" onMouseMove={point} onMouseLeave={() => onHover(null)}>
          <div ref={container} />
          {view && (
            <svg className="overlay" width={view.width} height={view.height}>
              {showsInvisible && invisible.map((item) => <Outline key={item.id} item={item} view={view} className="invisible" />)}
              {shownRuns?.map((run, i) => <RunOutline key={i} run={run} view={view} />)}
              {comparison && [...comparison.mismatched].map((id) => (
                <Outline key={id} item={items[id]} view={view} className="mismatched" />
              ))}
              {selected.map((id) => items[id] && <Outline key={id} item={items[id]} view={view} className="selected" />)}
            </svg>
          )}
        </div>
      </div>
      {stack.items.length > 1 && (
        <div className="stack" role="group" aria-label={strings.stack(stack.items.length)}>
          <p>{strings.stack(stack.items.length)}</p>
          <ol>
            {stack.items.slice(0, MAX_LISTED).map((item, i) => (
              <li key={item.id}>
                <button type="button" aria-pressed={i === stack.index} onClick={() => choose(i)}>{itemLabel(item)}</button>
              </li>
            ))}
          </ol>
        </div>
      )}
    </Pane>
  )
}

type OutlineProps = { item: Item; view: PageView; className: string }

function Outline({ item: { quad }, view, className }: OutlineProps) {
  const points = [0, 2, 4, 6].map((i) => view.toScreen(quad[i], quad[i + 1]).join(','))
  return <polygon className={className} points={points.join(' ')} />
}

/** A pdf.js text run: its baseline, and its height above that. */
function RunOutline({ run: { origin, end, height }, view }: { run: TextRun; view: PageView }) {
  const length = Math.hypot(end[0] - origin[0], end[1] - origin[1])
  if (length === 0) return null
  const up = [(-(end[1] - origin[1]) / length) * height, ((end[0] - origin[0]) / length) * height]
  const corners = [origin, end, [end[0] + up[0], end[1] + up[1]], [origin[0] + up[0], origin[1] + up[1]]]
  return <polygon className="pdfjs-run" points={corners.map(([x, y]) => view.toScreen(x, y).join(',')).join(' ')} />
}
