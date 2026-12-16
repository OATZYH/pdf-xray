import { type ChangeEvent, type DragEvent, useEffect, useState } from 'react'
import sampleUrl from '../../fixtures/sample.pdf?url&no-inline'
import { PdfRenderer } from '../render/pdf-page.ts'
import { Inspector } from './inspector.ts'
import { strings } from './strings.ts'
import { type OpenFile, Viewer } from './Viewer.tsx'

/** Larger files still open, after a warning (architecture §2). */
const DESIGN_LIMIT = 30 * 1024 * 1024

type Input = { name: string; bytes: Uint8Array }
type Result = { input: Input; file?: OpenFile; error?: string }

async function loadSample(): Promise<Input> {
  const response = await fetch(sampleUrl)
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return { name: 'sample.pdf', bytes: new Uint8Array(await response.arrayBuffer()) }
}

export function App() {
  const [input, setInput] = useState<Input | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  // A result for an earlier file is ignored.
  const current = result?.input === input ? result : null
  const file = current?.file
  const error = loadError ?? current?.error

  useEffect(() => {
    loadSample().then(
      // Keep a file the user opened while the sample was still loading.
      (sample) => setInput((existing) => existing ?? sample),
      (reason: unknown) => {
        console.error(reason)
        setLoadError(strings.sampleFailed)
      },
    )
  }, [])

  useEffect(() => {
    if (!input) return
    const { name, bytes } = input
    let active = true
    let renderer: PdfRenderer | null = null
    const inspector = new Inspector()
    const finish = (outcome: Omit<Result, 'input'>) => setResult({ input, ...outcome })

    inspector.call('open', bytes.slice()).then(
      (info) => {
        if (!active) return
        if (info.isEncrypted) return finish({ error: strings.encrypted })
        if (info.pageCount === 0) return finish({ error: strings.notPdf })
        renderer = new PdfRenderer(bytes)
        finish({ file: { name, bytes, info, inspector, renderer } })
      },
      (reason: unknown) => {
        if (!active) return
        console.error(reason)
        finish({ error: strings.inspectFailed })
      },
    )
    return () => {
      active = false
      inspector.dispose()
      renderer?.dispose()
    }
  }, [input])

  async function open(chosen: File | undefined) {
    if (!chosen) return
    try {
      const bytes = new Uint8Array(await chosen.arrayBuffer())
      setLoadError(null)
      setInput({ name: chosen.name, bytes })
    } catch (reason) {
      console.error(reason)
      setLoadError(strings.openFailed)
    }
  }

  function choose(event: ChangeEvent<HTMLInputElement>) {
    void open(event.target.files?.[0])
    event.target.value = '' // lets the same file be chosen again
  }

  function drop(event: DragEvent) {
    event.preventDefault()
    void open(event.dataTransfer.files[0])
  }

  return (
    <div className="app" onDragOver={(event) => event.preventDefault()} onDrop={drop}>
      <header>
        <h1>pdf-xray</h1>
        <label className="open-file">
          <input type="file" accept="application/pdf,.pdf" onChange={choose} />
          {strings.openFile}
        </label>
        <p className="hint">{strings.dropHint} · {strings.privacy}</p>
        {file && (
          <p className="file-info">
            {file.name} · {file.info.version ? `PDF ${file.info.version}` : strings.noHeader} · {strings.fileSize(file.info.size)}
          </p>
        )}
      </header>
      {input && input.bytes.length > DESIGN_LIMIT && (
        <p role="status" className="warning">{strings.largeFile(Math.round(input.bytes.length / 1024 / 1024))}</p>
      )}
      {error && <p role="alert">{error}</p>}
      {file ? <Viewer file={file} /> : !error && <p className="note">{strings.loading}</p>}
    </div>
  )
}
