import { type ChangeEvent, type DragEvent, useCallback, useEffect, useRef, useState } from 'react'
import { PdfRenderer } from '../render/pdf-page.ts'
import { Inspector } from './inspector.ts'
import { PresetGuide, PresetMenu } from './PresetMenu.tsx'
import { type Preset, presets } from './presets.ts'
import { strings } from './strings.ts'
import { type OpenFile, Viewer } from './Viewer.tsx'

/** Larger files still open, after a warning (architecture §2). */
const DESIGN_LIMIT = 30 * 1024 * 1024

type Input = { name: string; bytes: Uint8Array; preset?: Preset }
type Result = { input: Input; file?: OpenFile; error?: string }

async function readPreset(preset: Preset): Promise<Input> {
  const response = await fetch(preset.url)
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return { name: preset.name, bytes: new Uint8Array(await response.arrayBuffer()), preset }
}

async function readFile(file: File): Promise<Input> {
  return { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) }
}

export function App() {
  const [input, setInput] = useState<Input | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  // A result for an earlier file is ignored.
  const current = result?.input === input ? result : null
  const file = current?.file
  const error = loadError ?? current?.error

  // Counts choices, so a slow download can't replace a file that was chosen after it.
  const latest = useRef(0)
  const load = useCallback((reading: Promise<Input>, failure: string) => {
    const request = ++latest.current
    reading.then(
      (loaded) => {
        if (request !== latest.current) return
        setLoadError(null)
        setInput(loaded)
      },
      (reason: unknown) => {
        console.error(reason)
        if (request === latest.current) setLoadError(failure)
      },
    )
  }, [])
  const openPreset = useCallback((preset: Preset) => load(readPreset(preset), strings.presetFailed), [load])

  useEffect(() => openPreset(presets[0]), [openPreset])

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

  function open(chosen: File | undefined) {
    if (chosen) load(readFile(chosen), strings.openFailed)
  }

  function choose(event: ChangeEvent<HTMLInputElement>) {
    open(event.target.files?.[0])
    event.target.value = '' // lets the same file be chosen again
  }

  function drop(event: DragEvent) {
    event.preventDefault()
    open(event.dataTransfer.files[0])
  }

  return (
    <div className="app" onDragOver={(event) => event.preventDefault()} onDrop={drop}>
      <header>
        <h1>pdf-xray</h1>
        <label className="open-file">
          <input type="file" accept="application/pdf,.pdf" onChange={choose} />
          {strings.openFile}
        </label>
        <PresetMenu current={input?.preset} onChoose={openPreset} />
        <p className="hint">{strings.dropHint} · {strings.privacy}</p>
        {file && (
          <p className="file-info">
            {file.name} · {file.info.version ? `PDF ${file.info.version}` : strings.noHeader} · {strings.fileSize(file.info.size)}
          </p>
        )}
      </header>
      {input?.preset && <PresetGuide key={input.preset.name} preset={input.preset} />}
      {input && input.bytes.length > DESIGN_LIMIT && (
        <p role="status" className="warning">{strings.largeFile(Math.round(input.bytes.length / 1024 / 1024))}</p>
      )}
      {error && <p role="alert">{error}</p>}
      {file ? <Viewer file={file} /> : !error && <p className="note">{strings.loading}</p>}
    </div>
  )
}
