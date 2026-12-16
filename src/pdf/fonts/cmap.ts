import { Lexer, type Token } from '../syntax/lexer.ts'
import type { Source } from '../syntax/span.ts'

type CodeRange = { bytes: number; low: number; high: number }
type CidRange = CodeRange & { cid: number }

/** How a composite font splits string bytes into character codes, and maps them to glyph ids (CIDs). */
export type CMap = {
  isVertical: boolean
  codespaces: CodeRange[]
  /** Null means the code is the CID. */
  cids: CidRange[] | null
}

/** Stops a damaged range from filling memory. */
const MAX_MAPPINGS = 200_000

export function identityCMap(isVertical: boolean): CMap {
  return { isVertical, codespaces: [{ bytes: 2, low: 0, high: 0xffff }], cids: null }
}

/** Reads a CMap embedded in the PDF. `base` is the one it extends with `usecmap`, if any. */
export function parseCMap(source: Source, base: CMap | null): CMap {
  const codespaces = [...(base?.codespaces ?? [])]
  const cids = [...(base?.cids ?? [])]
  let isVertical = base?.isVertical ?? false

  for (const { name, tokens } of sections(source)) {
    if (name === 'wmode') isVertical = tokens[0].kind === 'number' && tokens[0].value === 1
    if (name === 'codespacerange') {
      for (let i = 0; i + 1 < tokens.length; i += 2) {
        const range = codeRange(tokens[i], tokens[i + 1])
        if (range) codespaces.push(range)
      }
    }
    if (name === 'cidrange') {
      for (let i = 0; i + 2 < tokens.length; i += 3) {
        const range = codeRange(tokens[i], tokens[i + 1])
        const cid = tokens[i + 2]
        if (range && cid.kind === 'number') cids.push({ ...range, cid: cid.value })
      }
    }
    if (name === 'cidchar') {
      for (let i = 0; i + 1 < tokens.length; i += 2) {
        const range = codeRange(tokens[i], tokens[i])
        const cid = tokens[i + 1]
        if (range && cid.kind === 'number') cids.push({ ...range, cid: cid.value })
      }
    }
  }
  const hasOwnCids = cids.length > 0
  return { isVertical, codespaces, cids: hasOwnCids || base?.cids ? cids : base ? null : [] }
}

/** Reads a `/ToUnicode` CMap: character code → text. */
export function parseToUnicode(source: Source): Map<number, string> {
  const map = new Map<number, string>()
  for (const { name, tokens } of sections(source)) {
    if (name === 'bfchar') {
      for (let i = 0; i + 1 < tokens.length; i += 2) {
        const code = codeOf(tokens[i])
        const text = utf16(tokens[i + 1])
        if (code !== null && text !== null) map.set(code, text)
      }
    }
    if (name !== 'bfrange') continue
    for (let i = 0; i + 2 < tokens.length; ) {
      const low = codeOf(tokens[i])
      const high = codeOf(tokens[i + 1])
      i += 2
      if (tokens[i].kind === '[') {
        // An array gives the text of each code in turn.
        i++
        for (let code = low; i < tokens.length && tokens[i].kind !== ']'; i++) {
          const text = utf16(tokens[i])
          if (code !== null && text !== null) map.set(code++, text)
        }
        i++
        continue
      }
      const text = utf16(tokens[i++])
      if (low === null || high === null || !text) continue
      // Each code adds one to the last UTF-16 unit.
      const head = text.slice(0, -1)
      const last = text.charCodeAt(text.length - 1)
      for (let code = low; code <= high && map.size < MAX_MAPPINGS; code++) {
        map.set(code, head + String.fromCharCode(last + code - low))
      }
    }
  }
  return map
}

/** Finds the next character code in a string: its value and length in bytes. */
export function nextCode({ codespaces }: CMap, bytes: Uint8Array, at: number): { code: number; length: number } {
  let code = 0
  for (let length = 1; length <= 4 && at + length <= bytes.length; length++) {
    code = code * 256 + bytes[at + length - 1]
    if (codespaces.some((range) => range.bytes === length && isInRange(code, range))) return { code, length }
  }
  // No match, so skip as many bytes as the shortest code has.
  const shortest = Math.min(...codespaces.map((range) => range.bytes), 4)
  const length = Math.max(1, Math.min(shortest, bytes.length - at))
  code = 0
  for (let i = 0; i < length; i++) code = code * 256 + bytes[at + i]
  return { code, length }
}

/** A code is inside a codespace only when every one of its bytes is. */
function isInRange(code: number, { bytes, low, high }: CodeRange): boolean {
  for (let i = 0; i < bytes; i++) {
    const byte = Math.floor(code / 256 ** i) & 0xff
    if (byte < (Math.floor(low / 256 ** i) & 0xff) || byte > (Math.floor(high / 256 ** i) & 0xff)) return false
  }
  return true
}

export function cidOf({ cids }: CMap, code: number, length: number): number {
  if (!cids) return code
  const range = cids.findLast(({ bytes, low, high }) => bytes === length && low <= code && code <= high)
  return range ? range.cid + code - range.low : 0
}

/** Yields the tokens between each `beginX` and `endX`, and the writing mode. */
function* sections(source: Source): Generator<{ name: string; tokens: Token[] }> {
  const lexer = new Lexer(source)
  let previous: Token | null = null
  for (let token = lexer.next(); token.kind !== 'eof'; token = lexer.next()) {
    if (previous?.kind === 'name' && previous.value === 'WMode') yield { name: 'wmode', tokens: [token] }
    previous = token
    if (token.kind !== 'keyword' || !token.value.startsWith('begin')) continue
    const name = token.value.slice('begin'.length)
    if (!/^(codespacerange|cidrange|cidchar|bfrange|bfchar)$/.test(name)) continue
    const tokens: Token[] = []
    for (token = lexer.next(); token.kind !== 'eof'; token = lexer.next()) {
      if (token.kind === 'keyword' && token.value === `end${name}`) break
      tokens.push(token)
    }
    yield { name, tokens }
  }
}

function codeOf(token: Token): number | null {
  if (token.kind !== 'string') return null
  return token.value.bytes.reduce((code, byte) => code * 256 + byte, 0)
}

function codeRange(low: Token, high: Token): CodeRange | null {
  const from = codeOf(low)
  const to = codeOf(high)
  if (from === null || to === null || low.kind !== 'string') return null
  return { bytes: low.value.bytes.length, low: from, high: to }
}

function utf16(token: Token): string | null {
  if (token.kind !== 'string') return null
  const { bytes } = token.value
  if (bytes.length === 1) return String.fromCharCode(bytes[0])
  let text = ''
  for (let i = 0; i + 1 < bytes.length; i += 2) text += String.fromCharCode(bytes[i] * 256 + bytes[i + 1])
  return text
}
