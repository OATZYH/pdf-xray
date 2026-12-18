import { type ChangeEvent, type DragEvent, useCallback, useEffect, useRef, useState } from 'react'
import { PdfRenderer } from '../render/pdf-page.ts'
import { Inspector } from './inspector.ts'
import { type Focus, PatternsTab } from './PatternsTab.tsx'
import { PresetGuide, PresetMenu } from './PresetMenu.tsx'
import { type Preset, presets } from './presets.ts'
import { strings } from './strings.ts'
import { type OpenFile, Viewer } from './Viewer.tsx'

/** Larger files still open, after a warning (architecture §2). */
const DESIGN_LIMIT = 30 * 1024 * 1024

type Input = { name: string; bytes: Uint8Array; preset?: Preset }
type Result = { input: Input; file?: OpenFile; error?: string }

const SHOWCASE = presets.find((preset) => preset.name === 'showcase.pdf')!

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
  const [tab, setTab] = useState<'inspect' | 'patterns'>('inspect')
  const [hasOpenedPatterns, setOpenedPatterns] = useState(false)
  /** Where to go once the showcase file is open, after choosing a pattern. Each one gets a new key. */
  const [focus, setFocus] = useState<(Focus & { key: number }) | null>(null)
  // A result for an earlier file is ignored.
  const current = result?.input === input ? result : null
  const file = current?.file
  const error = loadError ?? current?.error
  // A focus applies to the showcase file only, so it waits while another file is still open.
  const showsFocus = focus !== null && input?.preset === SHOWCASE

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

  function show(target: Focus) {
    setTab('inspect')
    if (input?.preset !== SHOWCASE) openPreset(SHOWCASE)
    setFocus({ ...target, key: (focus?.key ?? 0) + 1 })
  }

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
        <div className="tabs" role="tablist">
          {(['inspect', 'patterns'] as const).map((name) => (
            <button
              key={name}
              type="button"
              role="tab"
              id={`tab-${name}`}
              aria-controls={`panel-${name}`}
              aria-selected={tab === name}
              onClick={() => {
                setTab(name)
                if (name === 'patterns') setOpenedPatterns(true)
              }}
            >
              {name === 'inspect' ? strings.inspectTab : strings.patterns}
            </button>
          ))}
        </div>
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
      <div className="tab-panel" role="tabpanel" id="panel-inspect" aria-labelledby="tab-inspect" hidden={tab !== 'inspect'}>
        {input?.preset && <PresetGuide key={input.preset.name} preset={input.preset} />}
        {input && input.bytes.length > DESIGN_LIMIT && (
          <p role="status" className="warning">{strings.largeFile(Math.round(input.bytes.length / 1024 / 1024))}</p>
        )}
        {error && <p role="alert">{error}</p>}
        {file ? <Viewer
            key={showsFocus ? focus.key : 0}
            file={file}
            focus={showsFocus ? focus : null}
          /> : !error && <p className="note">{strings.loading}</p>}
      </div>
      {/* Kept once opened, so its excerpts and scroll position survive switching tabs. */}
      {hasOpenedPatterns && (
        <div className="tab-panel" role="tabpanel" id="panel-patterns" aria-labelledby="tab-patterns" hidden={tab !== 'patterns'}>
          <PatternsTab preset={SHOWCASE} onShow={show} />
        </div>
      )}
    </div>
  )
}
