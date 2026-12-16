import { isWhitespace, Lexer } from '../syntax/lexer.ts'
import { type DictEntry, parseValue, type PdfDict, type PdfValue } from '../syntax/objects.ts'
import type { Source, Span } from '../syntax/span.ts'

/** One operation in a content stream: operands, then the operator. */
export type Statement = {
  op: string
  opSpan: Span
  operands: PdfValue[]
  /** The bytes of the whole operation. There are several spans when it crosses streams. */
  spans: Span[]
}

/**
 * Reads the operations in a list of content streams.
 * A page's streams count as one, so operands may be in one stream and the operator in the next.
 * An inline image is one operation named `BI`, with its dictionary as the operand.
 */
export function* readStatements(sources: Source[]): Generator<Statement> {
  let operands: PdfValue[] = []

  for (const source of sources) {
    const lexer = new Lexer(source)
    for (;;) {
      const token = lexer.peek()
      if (token.kind === 'eof') break

      if (token.kind === 'keyword' && !['true', 'false', 'null'].includes(token.value)) {
        lexer.next()
        const opSpan: Span = { source: source.id, start: token.start, end: token.end }
        if (token.value === 'BI') {
          const dict = readInlineImage(lexer, token.start)
          yield { op: 'BI', opSpan, operands: [dict], spans: [{ ...opSpan, end: lexer.pos }] }
        } else {
          yield { op: token.value, opSpan, operands, spans: join([...operands.map((value) => value.span), opSpan]) }
        }
        operands = []
        continue
      }
      const before = lexer.pos
      const value = parseValue(lexer)
      if (value) operands.push(value)
      else if (lexer.pos === before) lexer.next()
    }
  }
}

/** Reads `BI <keys> ID <data> EI`, starting just after `BI`. */
function readInlineImage(lexer: Lexer, start: number): PdfDict {
  const { id, bytes } = lexer.source
  const entries = new Map<string, DictEntry>()
  for (;;) {
    const token = lexer.next()
    if (token.kind === 'eof' || (token.kind === 'keyword' && token.value === 'ID')) break
    if (token.kind !== 'name') continue
    const value = parseValue(lexer)
    const span: Span = { source: id, start: token.start, end: token.end }
    if (value) entries.set(token.value, { key: { type: 'name', value: token.value, span }, value })
  }
  const dict: PdfDict = { type: 'dict', entries, span: { source: id, start, end: lexer.pos } }

  // The data has no length, so look for an EI that stands alone and is followed by plain text.
  let at = lexer.pos + 1
  while (at < lexer.end && !isImageEnd(bytes, at, lexer.end)) at++
  lexer.pos = Math.min(at + 2, lexer.end)
  return dict
}

function isImageEnd(bytes: Uint8Array, at: number, end: number): boolean {
  if (bytes[at] !== 0x45 || bytes[at + 1] !== 0x49 || !isWhitespace(bytes[at - 1])) return false
  if (at + 2 < end && !isWhitespace(bytes[at + 2])) return false
  for (let i = at + 2; i < Math.min(at + 12, end); i++) {
    if (!isWhitespace(bytes[i]) && (bytes[i] < 0x20 || bytes[i] > 0x7e)) return false
  }
  return true
}

/** Merges spans into one per source, covering everything between the first and the last. */
export function join(spans: Span[]): Span[] {
  const joined: Span[] = []
  for (const span of spans) {
    const last = joined.at(-1)
    if (last && last.source === span.source) last.end = Math.max(last.end, span.end)
    else joined.push({ ...span })
  }
  return joined
}
