import { useEffect, useState } from 'react'
import sampleUrl from '../../fixtures/sample.pdf?url&no-inline'
import { PdfRenderer } from '../render/pdf-page.ts'
import { Inspector } from './inspector.ts'
import { strings } from './strings.ts'
import { type OpenFile, Viewer } from './Viewer.tsx'

async function loadSample(): Promise<Uint8Array> {
  const response = await fetch(sampleUrl)
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return new Uint8Array(await response.arrayBuffer())
}

export function App() {
  const [bytes, setBytes] = useState<Uint8Array | null>(null)
  const [file, setFile] = useState<OpenFile | null>(null)
  const [error, setError] = useState<string | null>(null)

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
    const renderer = new PdfRenderer(bytes)
    inspector.call('open', bytes.slice()).then(
      (info) => active && setFile({ bytes, info, inspector, renderer }),
      (reason: unknown) => {
        if (!active) return
        console.error(reason)
        setError(strings.inspectFailed)
      },
    )
    return () => {
      active = false
      inspector.dispose()
      renderer.dispose()
    }
  }, [bytes])

  return (
    <div className="app">
      <header>
        <h1>pdf-xray</h1>
        {file && (
          <p className="file-info">
            {file.info.version ? `PDF ${file.info.version}` : strings.noHeader} · {strings.fileSize(file.info.size)}
          </p>
        )}
      </header>
      {error && <p role="alert">{error}</p>}
      {file ? <Viewer file={file} /> : !error && <p className="note">{strings.loading}</p>}
    </div>
  )
}
