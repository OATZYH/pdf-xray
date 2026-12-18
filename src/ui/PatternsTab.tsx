import { useEffect, useMemo, useState } from 'react'
import type { Excerpt as ExcerptData, ExcerptRequest } from '../pdf/trace/excerpt.ts'
import { Excerpt } from './Excerpt.tsx'
import { Inspector } from './inspector.ts'
import { type Pattern, patternGroups } from './patterns.ts'
import type { Preset } from './presets.ts'
import { strings } from './strings.ts'

export type Focus = {
  page: number
  source: ExcerptData['id']
  /** Tried in order: the first byte that belongs to an item is pinned. */
  offsets: number[]
}

/** Stops a long excerpt with nothing drawn in it from sending too many requests. */
const MAX_TRIES = 600

type Loaded = Map<ExcerptRequest, ExcerptData | null>

/** How each component of the showcase file looks in its content stream and in the raw file. */
export function PatternsTab({ preset, onShow }: { preset: Preset; onShow(focus: Focus): void }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [failed, setFailed] = useState(false)
  const requests = useMemo(
    () => patternGroups.flatMap((group) => group.patterns.flatMap((pattern) => [...pattern.decoded, ...pattern.raw])),
    [],
  )

  // The showcase file is opened in a worker of its own, so whatever is open in the inspector stays open.
  useEffect(() => {
    let active = true
    const inspector = new Inspector()
    fetch(preset.url)
      .then((response) => response.arrayBuffer())
      .then((buffer) => inspector.call('open', new Uint8Array(buffer)))
      .then(() => inspector.call('excerpts', requests))
      .then(
        (excerpts) => active && setLoaded(new Map(requests.map((request, i) => [request, excerpts[i]]))),
        (reason: unknown) => {
          console.error(reason)
          if (active) setFailed(true)
        },
      )
    return () => {
      active = false
      inspector.dispose()
    }
  }, [preset, requests])

  return (
    <div className="patterns">
      <nav className="patterns-nav" aria-label={strings.patterns}>
        {patternGroups.map((group) => (
          <section key={group.title}>
            <h2>{group.title}</h2>
            <ul>
              {group.patterns.map((pattern) => (
                <li key={pattern.id}><a href={`#pattern-${pattern.id}`}>{pattern.title}</a></li>
              ))}
            </ul>
          </section>
        ))}
      </nav>
      <div className="patterns-body">
        <header className="patterns-intro">
          <h1>{strings.patterns}</h1>
          <p>{strings.patternsIntro(preset.name)}</p>
        </header>
        {failed && <p role="alert">{strings.presetFailed}</p>}
        {patternGroups.map((group) => (
          <section key={group.title} aria-label={group.title}>
            <h2 className="patterns-group">{group.title}</h2>
            {group.patterns.map((pattern) => (
              <Card key={pattern.id} pattern={pattern} loaded={loaded} onShow={onShow} />
            ))}
          </section>
        ))}
      </div>
    </div>
  )
}

function Card({ pattern, loaded, onShow }: { pattern: Pattern; loaded: Loaded | null; onShow(focus: Focus): void }) {
  const first = loaded?.get(pattern.decoded[0] ?? pattern.raw[0])
  const show = () => {
    if (!first) return
    // Every byte of the excerpt, in order: the first that belongs to something on the page wins.
    const offsets = Array.from({ length: Math.min(first.bytes.length, MAX_TRIES) }, (_, i) => first.base + i)
    onShow({ page: pattern.page - 1, source: first.id, offsets })
  }
  const excerpts = (requests: ExcerptRequest[], title: (request: ExcerptRequest) => string) =>
    requests.map((request, i) => {
      const excerpt = loaded?.get(request)
      if (excerpt === undefined) return <p key={i} className="note">{strings.loading}</p>
      return excerpt && <Excerpt key={i} excerpt={excerpt} title={title(request)} />
    })

  return (
    <article id={`pattern-${pattern.id}`} className="pattern">
      <header>
        <h3>{pattern.title}</h3>
        <button type="button" disabled={!first} onClick={show}>{strings.showInInspector(pattern.page)}</button>
      </header>
      <p>{pattern.about}</p>
      <h4>{strings.notice}</h4>
      <ul>{pattern.notice.map((line) => <li key={line}>{line}</li>)}</ul>
      <div className="pattern-columns">
        <div>
          <h4>{strings.inContentStream}</h4>
          {pattern.decoded.length > 0 ? excerpts(pattern.decoded, ({ obj }) => strings.decodedOf(obj)) : <p className="note">{strings.noContentStream}</p>}
        </div>
        <div>
          <h4>{strings.inRawFile}</h4>
          {pattern.raw.length > 0 ? excerpts(pattern.raw, ({ obj }) => `obj ${obj}`) : <p className="note">{strings.sameAsAbove}</p>}
        </div>
      </div>
    </article>
  )
}
