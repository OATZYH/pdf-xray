import { useRef } from 'react'
import { type Preset, presets } from './presets.ts'
import { strings } from './strings.ts'

/** A button that lists the PDFs that come with the app. */
export function PresetMenu({ current, onChoose }: { current: Preset | undefined; onChoose(preset: Preset): void }) {
  const menu = useRef<HTMLDivElement>(null)

  function choose(preset: Preset) {
    menu.current?.hidePopover()
    onChoose(preset)
  }

  return (
    <>
      <button type="button" popoverTarget="preset-menu">{strings.presets} ▾</button>
      <div id="preset-menu" className="preset-menu" popover="auto" ref={menu}>
        <h2>{strings.presets}</h2>
        <ul>
          {presets.map((preset) => (
            <li key={preset.name}>
              <button type="button" aria-current={preset === current ? 'true' : undefined} onClick={() => choose(preset)}>
                <strong>{preset.title}</strong> <span lang="en">{preset.name}</span>
                <span className="preset-about">{preset.about}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </>
  )
}

/** What the open preset shows, and what to try with it. */
export function PresetGuide({ preset }: { preset: Preset }) {
  return (
    <details className="preset-guide" open>
      <summary>{preset.title}</summary>
      <p>{preset.about}</p>
      <h3>{strings.tryThis}</h3>
      <ol>{preset.tryThis.map((step) => <li key={step}>{step}</li>)}</ol>
    </details>
  )
}
