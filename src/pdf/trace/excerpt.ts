import type { PdfStructure } from '../structure/document.ts'
import { indexOf } from '../syntax/lexer.ts'
import { fileRows, type Rows, verbatimRows } from '../syntax/rows.ts'
import type { SourceId } from '../syntax/span.ts'

/** A few rows of a source, for showing next to an explanation. */
export type Excerpt = {
  id: SourceId
  /** Where `bytes` starts in its source. Row offsets are relative to `bytes`. */
  base: number
  bytes: Uint8Array
  rows: Rows
  /** Rows the excerpt left out after its last row. */
  more: number
}

export type ExcerptRequest = {
  obj: number
  /** `decoded` shows the stream after its filters; `raw` shows the object as written in the file. */
  view: 'decoded' | 'raw'
  /** Starts at the row that contains this text. */
  find?: string
  rows?: number
}

const DEFAULT_ROWS = 12

export function excerpt(doc: PdfStructure, { obj, view, find, rows = DEFAULT_ROWS }: ExcerptRequest): Excerpt | null {
  if (view === 'raw') {
    const object = doc.object(obj)
    if (!object || object.span.source.kind !== 'file') return null
    const { start, end } = object.span
    return cut({ kind: 'file' }, start, fileRows(doc.file.bytes.subarray(start, end)), doc.file.bytes.subarray(start, end), 0, rows)
  }
  const decoded = doc.decode(obj)
  if (!decoded) return null
  const { bytes, id } = decoded.source
  const all = verbatimRows(bytes)
  const at = find ? indexOf(bytes, find) : 0
  if (at < 0) return null
  let first = 0
  while (first + 1 < all.starts.length && all.starts[first + 1] <= at) first++
  return cut(id, 0, all, bytes, first, rows)
}

/** Takes `count` rows from `first`, and makes their offsets relative to the first one. */
function cut(id: SourceId, base: number, all: Rows, bytes: Uint8Array, first: number, count: number): Excerpt {
  const last = Math.min(first + count, all.starts.length)
  const start = all.starts[first] ?? 0
  const end = all.ends[last - 1] ?? start
  const shift = (values: Uint32Array) => Uint32Array.from(values.subarray(first, last), (value) => value - start)
  return {
    id,
    base: base + start,
    bytes: bytes.slice(start, end),
    rows: {
      starts: shift(all.starts),
      ends: shift(all.ends),
      indents: all.indents.slice(first, last),
      binary: all.binary.slice(first, last),
    },
    more: all.starts.length - last,
  }
}
