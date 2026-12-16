import { indexOf, isWhitespace, lastIndexOf, Lexer } from '../syntax/lexer.ts'
import { parseValue, type PdfDict } from '../syntax/objects.ts'
import type { Source, Span } from '../syntax/span.ts'
import type { IndirectObject } from './document.ts'

/** Where an xref says an object is. `row` is the xref row itself, if there is one. */
export type XrefEntry =
  | { type: 'free'; num: number; gen: number; row: Span | null }
  | { type: 'offset'; num: number; gen: number; offset: number; row: Span | null }
  | { type: 'compressed'; num: number; gen: 0; stream: number; index: number; row: Span | null }

export type XrefSection = {
  kind: 'table' | 'stream' | 'reconstructed'
  /** 1 is the original file, and each incremental update adds one. */
  revision: number
  /** The whole section: `xref` up to the trailer, or the xref stream object. */
  span: Span
  entries: Map<number, XrefEntry>
  trailer: PdfDict
  /** The stream object, for an xref stream. */
  object?: IndirectObject
  /** True for the extra xref stream of a hybrid file. */
  isHybrid?: boolean
}

/** Finds the last `startxref` and the offset it gives. */
export function readStartXref(file: Source): { offset: number; span: Span } | null {
  const start = lastIndexOf(file.bytes, 'startxref')
  if (start < 0) return null
  const lexer = new Lexer(file, start + 'startxref'.length)
  const token = lexer.next()
  if (token.kind !== 'number') return null
  return { offset: token.value, span: { source: file.id, start, end: token.end } }
}

/** Reads a classic table starting at `xref`. Returns null if there isn't a usable one at `offset`. */
export function readXrefTable(file: Source, offset: number): XrefSection | null {
  const lexer = new Lexer(file, offset)
  const keyword = lexer.next()
  if (keyword.kind !== 'keyword' || keyword.value !== 'xref') return null

  const entries = new Map<number, XrefEntry>()
  for (;;) {
    const first = lexer.next()
    if (first.kind === 'keyword' && first.value === 'trailer') break
    const count = lexer.next()
    if (first.kind !== 'number' || count.kind !== 'number') return null

    for (let i = 0; i < count.value; i++) {
      const next = lexer.peek()
      if (next.kind !== 'number') break // the subsection is shorter than it claims
      const position = lexer.next()
      const gen = lexer.next()
      const type = lexer.next()
      if (position.kind !== 'number' || gen.kind !== 'number' || type.kind !== 'keyword') return null

      const num = first.value + i
      // A correct row is exactly 20 bytes, including its two-byte line ending.
      const isFullRow = type.end === position.start + 18 && isWhitespace(file.bytes[type.end]) && isWhitespace(file.bytes[type.end + 1])
      const row: Span = { source: file.id, start: position.start, end: isFullRow ? type.end + 2 : type.end }
      entries.set(
        num,
        type.value === 'n'
          ? { type: 'offset', num, gen: gen.value, offset: position.value, row }
          : { type: 'free', num, gen: gen.value, row },
      )
    }
  }

  const trailer = parseValue(lexer)
  if (trailer?.type !== 'dict') return null
  return { kind: 'table', revision: 1, span: { source: file.id, start: keyword.start, end: trailer.span.end }, entries, trailer }
}

/** Finds the last classic table without trusting `startxref`. */
export function findLastXrefTable(file: Source): XrefSection | null {
  for (let at = lastIndexOf(file.bytes, 'xref'); at >= 0; at = at > 0 ? lastIndexOf(file.bytes, 'xref', at - 1) : -1) {
    if (at >= 5 && indexOf(file.bytes, 'startxref', at - 5, at + 4) >= 0) continue
    const section = readXrefTable(file, at)
    if (section) return section
  }
  return null
}
