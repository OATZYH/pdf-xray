import { Lexer } from '../syntax/lexer.ts'
import { parseValue, type PdfValue } from '../syntax/objects.ts'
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
        yield { op: token.value, opSpan, operands, spans: join([...operands.map((value) => value.span), opSpan]) }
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
