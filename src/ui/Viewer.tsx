import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Group, Panel, type PanelImperativeHandle, Separator } from 'react-resizable-panels'
import type { Item } from '../pdf/content/item.ts'
import { type DecodedId, type SourceId, sourceKey } from '../pdf/syntax/span.ts'
import type { DocumentInfo, PageInfo, SourceView } from '../protocol.ts'
import type { PdfRenderer } from '../render/pdf-page.ts'
import { Breadcrumb } from './Breadcrumb.tsx'
import { ByteList, type ByteSection } from './ByteList.tsx'
import { ContentStreamHelp } from './ContentStreamHelp.tsx'
import { DataColumn, STRIP_WIDTH } from './DataColumn.tsx'
import type { Inspector } from './inspector.ts'
import { ItemDetails } from './ItemDetails.tsx'
import { ObjectTree } from './ObjectTree.tsx'
import { PagePane } from './PagePane.tsx'
import { Pane } from './Pane.tsx'
import type { Focus } from './PatternsTab.tsx'
import { QpdfDialog } from './QpdfDialog.tsx'
import { highlightsOf, type Selection, selectItem } from './selection.ts'
import { problemLabel, sourceTitle, strings } from './strings.ts'
import { Term } from './Term.tsx'

export type OpenFile = { name: string; bytes: Uint8Array; info: DocumentInfo; inspector: Inspector; renderer: PdfRenderer }

const NO_ITEMS: Item[] = []

/** Everything shown once a file is open. One selection drives the highlights in every pane. */
/** `focus` opens a page and pins what is at a byte of a decoded stream. */
export function Viewer({ file, focus }: { file: OpenFile; focus: Focus | null }) {
  const { bytes, info, inspector, renderer } = file
  const [pageIndex, setPageIndex] = useState(focus?.page ?? 0)
  const [extraSources, setExtraSources] = useState<SourceView[]>([])
  const [page, setPage] = useState<PageInfo | null>(null)
  const [error, setError] = useState(false)
  const [hover, setHover] = useState<Selection | null>(null)
  const [pinned, setPinned] = useState<Selection | null>(null)
  const [treeOpen, setTreeOpen] = useState(false)
  const [isPretty, setPretty] = useState(false)
  const [isHex, setHex] = useState(false)
  const [isQpdfOpen, setQpdfOpen] = useState(false)
  const [dataOpen, setDataOpen] = useState(true)
  const tree = useRef<PanelImperativeHandle>(null)
  const data = useRef<PanelImperativeHandle>(null)

  useEffect(() => {
    let active = true
    inspector.call('getPage', pageIndex).then(
      (result) => active && setPage(result),
      (reason: unknown) => {
        if (!active) return
        console.error(reason)
        setError(true)
      },
    )
    return () => {
      active = false
    }
  }, [inspector, pageIndex])

  // Tries each offset in turn, and pins the first that something on the page comes from.
  useEffect(() => {
    if (!focus || !page) return
    let active = true
    const tryFrom = async (offsets: number[]) => {
      for (const offset of offsets) {
        const located = await inspector.call('traceAt', focus.page, focus.source, offset)
        if (!active) return
        if (located && located.items.length > 0) return setPinned({ ...located, spans: [] })
      }
    }
    tryFrom(focus.offsets).catch(console.error)
    return () => {
      active = false
    }
  }, [focus, page, inspector])

  useEffect(() => {
    const unpin = (event: KeyboardEvent) => event.key === 'Escape' && setPinned(null)
    window.addEventListener('keydown', unpin)
    return () => window.removeEventListener('keydown', unpin)
  }, [])

  // Counts pointer moves, so a reply that arrives after a newer move is dropped.
  const latest = useRef(0)
  const lastTarget = useRef<string | null>(null)

  const hoverItem = useCallback(
    (item: Item | null) => {
      const target = item && `item ${item.id}`
      if (target === lastTarget.current) return
      lastTarget.current = target
      const request = ++latest.current
      setHover(item && selectItem(item))
      if (!item) return
      inspector.call('trace', pageIndex, item.id).then(
        (steps) => request === latest.current && setHover(selectItem(item, steps)),
        console.error,
      )
    },
    [inspector, pageIndex],
  )

  const hoverByte = useCallback(
    (source: SourceId, offset: number) => {
      const target = `${JSON.stringify(source)} ${offset}`
      if (target === lastTarget.current) return
      lastTarget.current = target
      const request = ++latest.current
      inspector.call('traceAt', pageIndex, source, offset).then(
        (located) => request === latest.current && setHover(located && { ...located, spans: [] }),
        console.error,
      )
    },
    [inspector, pageIndex],
  )

  const leave = useCallback(() => hoverItem(null), [hoverItem])

  function pinItem(item: Item | null) {
    if (!item) return setPinned(null)
    const selection = hover?.items[0] === item.id && hover.steps.length > 0 ? hover : selectItem(item)
    setPinned(selection)
    if (selection.steps.length > 0) return
    inspector.call('trace', pageIndex, item.id).then((steps) => setPinned(selectItem(item, steps)), console.error)
  }

  const selection = pinned ?? hover
  const highlights = useMemo(() => highlightsOf(selection), [selection])
  const rawSections = useMemo<ByteSection[]>(() => [{ id: { kind: 'file' }, bytes, rows: info.rows }], [bytes, info])
  const decodedSections = useMemo<ByteSection[]>(
    () => 
      [...(page?.sources ?? []), ...extraSources].map((source) => ({
        ...source,
        title: sourceTitle(source),
        rows: (isPretty && source.pretty) || source.rows,
      })),
    [page, extraSources, isPretty],
  )
  const listProps = { highlights, scrollKey: pinned, onHover: hoverByte, onLeave: leave, onPin: () => setPinned(hover) }

  // A pinned chain can lead to a stream that isn't on the page, such as an object stream.
  useEffect(() => {
    const shown = new Set(decodedSections.map(({ id }) => sourceKey(id)))
    const missing = new Map<string, DecodedId>()
    for (const { source } of [...highlightsOf(pinned).strong, ...highlightsOf(pinned).light]) {
      if (source.kind === 'decoded' && !shown.has(sourceKey(source))) missing.set(sourceKey(source), source)
    }
    if (missing.size === 0) return
    let active = true
    Promise.all([...missing.values()].map((id) => inspector.call('getSource', pageIndex, id))).then((found) => {
      if (active) setExtraSources((current) => [...current, ...found.filter((source) => source !== null)])
    }, console.error)
    return () => {
      active = false
    }
  }, [pinned, decodedSections, inspector, pageIndex])

  function changePage(index: number) {
    latest.current++
    lastTarget.current = null
    setPageIndex(index)
    setPage(null)
    setExtraSources([])
    setHover(null)
    setPinned(null)
  }

  const problems = page?.problems ?? info.problems

  function toggleTree() {
    if (tree.current?.isCollapsed()) tree.current.resize('24%')
    else tree.current?.collapse()
  }

  return (
    <>
      <div className="toolbar">
        <button type="button" onClick={toggleTree} title={strings.toggleTree} aria-label={strings.toggleTree} aria-expanded={treeOpen}>
          ☰
        </button>
        <div className="path">
          <Breadcrumb selection={selection} isPinned={pinned !== null} />
          {selection?.items.length === 1 && page?.items[selection.items[0]] && (
            <ItemDetails item={page.items[selection.items[0]]} />
          )}
        </div>
      </div>
      {error && <p role="alert">{strings.inspectFailed}</p>}
      {problems.length > 0 && (
        <details className="problems">
          <summary>{strings.problems(problems.length)}</summary>
          <ul>{problems.map((problem, i) => <li key={i}>{problemLabel(problem)}</li>)}</ul>
        </details>
      )}
      {isQpdfOpen && <QpdfDialog inspector={inspector} onClose={() => setQpdfOpen(false)} />}
      <Group className="panes">
        <Panel
          panelRef={tree}
          id="tree"
          collapsible
          defaultSize="0%"
          minSize="12%"
          onResize={(size) => setTreeOpen(size.inPixels > 0)}
        >
          {treeOpen && (
            <Pane title={strings.objectTree} actions={<Term>{strings.glossary}</Term>}>
              <ObjectTree
                inspector={inspector}
                highlights={highlights}
                onHover={(span) => hoverByte(span.source, span.start)}
                onLeave={leave}
                onPin={() => setPinned(hover)}
              />
            </Pane>
          )}
        </Panel>
        <Separator className="divider-x" />
        <Panel id="page" minSize="20%">
          <PagePane
            renderer={renderer}
            pageIndex={pageIndex}
            pageCount={info.pageCount}
            onPageChange={changePage}
            items={page?.items ?? NO_ITEMS}
            selected={selection?.items ?? []}
            isPinned={pinned !== null}
            onHover={hoverItem}
            onPin={pinItem}
          />
        </Panel>
        <Separator className="divider-x" />
        <Panel
          panelRef={data}
          id="data"
          collapsible
          collapsedSize={STRIP_WIDTH}
          minSize="20%"
          onResize={(size) => setDataOpen(size.inPixels > STRIP_WIDTH + 1)}
        >
          <DataColumn
            column={data}
            isColumnOpen={dataOpen}
            decoded={{
              title: strings.decodedStream,
              actions: (
                <>
                  <ContentStreamHelp />
                  <button type="button" aria-pressed={isPretty} onClick={() => setPretty(!isPretty)}>{strings.pretty}</button>
                </>
              ),
              content: page && page.sources.length === 0 ? (
                <p className="note">{strings.noContent}</p>
              ) : (
                <ByteList sections={decodedSections} {...listProps} />
              ),
            }}
            raw={{
              title: strings.rawBytes,
              actions: (
                <>
                  <button type="button" onClick={() => setQpdfOpen(true)}>{strings.qpdf}</button>
                  <button type="button" aria-pressed={isHex} onClick={() => setHex(!isHex)}>hex</button>
                </>
              ),
              content: <ByteList sections={rawSections} isHex={isHex} {...listProps} />,
            }}
          />
        </Panel>
      </Group>
    </>
  )
}
