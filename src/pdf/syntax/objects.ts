import type { Lexer, StringBytes, Token } from './lexer.ts'
import type { Span } from './span.ts'

export type PdfNull = { type: 'null'; span: Span }
export type PdfBoolean = { type: 'boolean'; value: boolean; span: Span }
export type PdfNumber = { type: 'number'; value: number; span: Span }
export type PdfName = { type: 'name'; value: string; span: Span }
export type PdfString = { type: 'string'; value: StringBytes; span: Span }
export type PdfRef = { type: 'ref'; num: number; gen: number; span: Span }
export type PdfArray = { type: 'array'; items: PdfValue[]; span: Span }
export type PdfDict = { type: 'dict'; entries: Map<string, DictEntry>; span: Span }
export type PdfStream = { type: 'stream'; dict: PdfDict; data: Span; span: Span }
export type DictEntry = { key: PdfName; value: PdfValue }

export type PdfValue =
  | PdfNull | PdfBoolean | PdfNumber | PdfName | PdfString | PdfRef | PdfArray | PdfDict | PdfStream

/** Nesting deeper than this is treated as damage rather than followed. */
const MAX_DEPTH = 200

/** Reads one value. Returns null at the end of the input or at a token that can't start a value. */
export function parseValue(lexer: Lexer, depth = 0): PdfValue | null {
  const token = lexer.next()
  const span = (end = lexer.pos): Span => ({ source: lexer.source.id, start: token.start, end })

  switch (token.kind) {
    case 'number': {
      const ref = token.isInteger ? tryReference(lexer, token) : null
      return ref ?? { type: 'number', value: token.value, span: span() }
    }
    case 'name':
      return { type: 'name', value: token.value, span: span() }
    case 'string':
      return { type: 'string', value: token.value, span: span() }
    case 'keyword':
      if (token.value === 'true' || token.value === 'false') {
        return { type: 'boolean', value: token.value === 'true', span: span() }
      }
      if (token.value === 'null') return { type: 'null', span: span() }
      return null
    case '[': {
      const items: PdfValue[] = []
      while (depth < MAX_DEPTH) {
        const next = lexer.peek()
        if (next.kind === ']') {
          lexer.next()
          break
        }
        if (next.kind === 'eof' || next.kind === '>>' || isObjectEnd(next)) break
        const item = parseValue(lexer, depth + 1)
        if (item) items.push(item)
      }
      return { type: 'array', items, span: span() }
    }
    case '<<': {
      const entries = new Map<string, DictEntry>()
      while (depth < MAX_DEPTH) {
        const next = lexer.peek()
        if (next.kind === '>>') {
          lexer.next()
          break
        }
        if (next.kind === 'eof' || isObjectEnd(next)) break
        lexer.next()
        if (next.kind !== 'name') continue // skip damage until the next key
        const key: PdfName = {
          type: 'name',
          value: next.value,
          span: { source: lexer.source.id, start: next.start, end: next.end },
        }
        if (lexer.peek().kind === '>>') continue
        const value = parseValue(lexer, depth + 1)
        if (value) entries.set(key.value, { key, value })
      }
      return { type: 'dict', entries, span: span() }
    }
    default:
      return null
  }
}

function isObjectEnd(token: Token): boolean {
  return token.kind === 'keyword' && (token.value === 'endobj' || token.value === 'stream')
}

/** After an integer, checks for the `gen R` that would make it a reference such as `5 0 R`. */
function tryReference(lexer: Lexer, first: Token & { kind: 'number' }): PdfRef | null {
  const before = lexer.pos
  const gen = lexer.next()
  if (gen.kind === 'number' && gen.isInteger) {
    const keyword = lexer.next()
    if (keyword.kind === 'keyword' && keyword.value === 'R') {
      return {
        type: 'ref',
        num: first.value,
        gen: gen.value,
        span: { source: lexer.source.id, start: first.start, end: keyword.end },
      }
    }
  }
  lexer.pos = before
  return null
}
