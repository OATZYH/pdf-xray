import { useEffect, useState } from 'react'
import { Group, Panel, Separator, usePanelRef } from 'react-resizable-panels'
import sampleUrl from '../../fixtures/sample.pdf?url&no-inline'
import type { OpenResult } from '../protocol.ts'
import { Inspector } from './inspector.ts'
import { PagePane } from './PagePane.tsx'
import { Pane } from './Pane.tsx'
import { RawPane } from './RawPane.tsx'
import { strings } from './strings.ts'
import { Term } from './Term.tsx'

async function loadSample(): Promise<Uint8Array> {
  const response = await fetch(sampleUrl)
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return new Uint8Array(await response.arrayBuffer())
}

export function App() {
  const [bytes, setBytes] = useState<Uint8Array | null>(null)
  const [info, setInfo] = useState<OpenResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [treeOpen, setTreeOpen] = useState(false)
  const tree = usePanelRef()

  // STUB: always opens the bundled sample. FEAT-003 adds the file picker.
  useEffect(() => {
    loadSample().then(setBytes, (reason: unknown) => {
      console.error(reason)
      setError(strings.sampleFailed)
    })
  }, [])

  useEffect(() => {
    if (!bytes) return
    let active = true
    const inspector = new Inspector()
    inspector.open(bytes).then(
      (result) => active && setInfo(result),
      (reason: unknown) => {
        if (!active) return
        console.error(reason)
        setError(strings.inspectFailed)
      },
    )
    return () => {
      active = false
      inspector.dispose()
    }
  }, [bytes])

  function toggleTree() {
    if (tree.current?.isCollapsed()) tree.current.expand()
    else tree.current?.collapse()
  }

  return (
    <div className="app">
      <header>
        <button type="button" onClick={toggleTree} title={strings.toggleTree} aria-label={strings.toggleTree} aria-expanded={treeOpen}>
          ☰
        </button>
        <h1>pdf-xray</h1>
        {/* STUB: FEAT-001 fills in the breadcrumb. */}
        <p className="breadcrumb">{strings.breadcrumbIdle}</p>
        {info && (
          <p className="file-info">
            {info.version ? `PDF ${info.version}` : strings.noHeader} · {strings.fileSize(info.size)}
          </p>
        )}
      </header>

      {error && <p role="alert">{error}</p>}

      <Group className="panes">
        <Panel
          panelRef={tree}
          id="tree"
          collapsible
          defaultSize="0%"
          minSize="12%"
          onResize={(size) => setTreeOpen(size.inPixels > 0)}
        >
          {/* STUB: FEAT-011 adds the object tree. */}
          {treeOpen && (
            <Pane title={strings.objectTree}>
              <p className="note">
                {strings.notReady} (<Term>xref</Term>, <Term>trailer</Term>)
              </p>
            </Pane>
          )}
        </Panel>
        <Separator className="divider-x" />
        <Panel id="page" minSize="20%">
          {bytes ? <PagePane bytes={bytes} /> : <Pane title={strings.page}>{!error && strings.loading}</Pane>}
        </Panel>
        <Separator className="divider-x" />
        <Panel id="data" minSize="20%">
          <Group orientation="vertical">
            <Panel id="decoded" minSize="15%">
              {/* STUB: FEAT-001 shows the decoded content stream. */}
              <Pane title={strings.decodedStream}>
                <p className="note">{strings.notReady}</p>
              </Pane>
            </Panel>
            <Separator className="divider-y" />
            <Panel id="raw" minSize="15%">
              {bytes && info ? (
                <RawPane bytes={bytes} rowStarts={info.rowStarts} />
              ) : (
                <Pane title={strings.rawBytes}>{!error && strings.loading}</Pane>
              )}
            </Panel>
          </Group>
        </Panel>
      </Group>
    </div>
  )
}
