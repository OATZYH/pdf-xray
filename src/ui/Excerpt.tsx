import type { Excerpt as ExcerptData } from '../pdf/trace/excerpt.ts'
import type { ByteSection } from './ByteList.tsx'
import { rowContent } from './row-text.tsx'
import { strings } from './strings.ts'

/** A few rows of a source, laid out like the inspector's panes, with real offsets. */
export function Excerpt({ excerpt, title }: { excerpt: ExcerptData; title: string }) {
  const { bytes, rows, base, more, id } = excerpt
  const section: ByteSection = { id, bytes, rows }
  return (
    <figure className="excerpt">
      <figcaption>{title}</figcaption>
      <div className="excerpt-rows">
        {Array.from(rows.starts, (start, i) => {
          const row = { kind: rows.binary[i] ? 'binary' : 'text', section, start, end: rows.ends[i], indent: 0 } as const
          return (
            <div key={start} className="excerpt-row">
              <span className="offset">{base + start}</span>
              <code>{rowContent(row, undefined)}</code>
            </div>
          )
        })}
        {more > 0 && <div className="excerpt-more">{strings.moreRows(more)}</div>}
      </div>
    </figure>
  )
}
