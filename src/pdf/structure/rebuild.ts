import { indexOf, isWhitespace, Lexer } from '../syntax/lexer.ts'
import { parseValue, type PdfDict } from '../syntax/objects.ts'
import type { Source } from '../syntax/span.ts'
import type { XrefEntry } from './xref.ts'

/** Finds every `n g obj` in the file. When a number appears twice, the later one is the newer version. */
export function scanObjects({ bytes }: Source): Map<number, XrefEntry> {
  const entries = new Map<number, XrefEntry>()
  let at = 0
  while ((at = indexOf(bytes, 'obj', at)) >= 0) {
    const found = numbersBefore(bytes, at)
    at += 3
    if (!found) continue
    entries.set(found.num, { type: 'offset', num: found.num, gen: found.gen, offset: found.start, row: null })

    // Skip stream data, which could contain something that looks like an object.
    const end = indexOf(bytes, 'endobj', at)
    const stream = streamKeyword(bytes, at, end < 0 ? bytes.length : end)
    if (stream < 0) continue
    const streamEnd = indexOf(bytes, 'endstream', stream + 6)
    if (streamEnd > 0) at = streamEnd
  }
  return entries
}

/** Finds a real `stream` keyword: after `>>` and before a line ending. Text can contain the word too. */
function streamKeyword(bytes: Uint8Array, from: number, to: number): number {
  for (let at = indexOf(bytes, 'stream', from, to); at >= 0; at = indexOf(bytes, 'stream', at + 6, to)) {
    let before = at
    while (before > from && isWhitespace(bytes[before - 1])) before--
    const isAfterDict = bytes[before - 1] === 0x3e && bytes[before - 2] === 0x3e
    const next = bytes[at + 6]
    if (isAfterDict && (next === 0x0a || next === 0x0d)) return at
  }
  return -1
}

/** Reads `num gen` backwards from the `obj` keyword. */
function numbersBefore(bytes: Uint8Array, keyword: number): { num: number; gen: number; start: number } | null {
  let at = keyword
  const skipSpace = () => {
    const before = at
    while (at > 0 && isWhitespace(bytes[at - 1])) at--
    return at < before
  }
  const readNumber = () => {
    const end = at
    while (at > 0 && bytes[at - 1] >= 0x30 && bytes[at - 1] <= 0x39) at--
    return at < end ? Number(String.fromCharCode(...bytes.subarray(at, end))) : null
  }
  if (!skipSpace()) return null
  const gen = readNumber()
  if (gen === null || !skipSpace()) return null
  const num = readNumber()
  return num === null ? null : { num, gen, start: at }
}

/** The last `trailer` dictionary that names a `/Root`. */
export function scanTrailer(file: Source): PdfDict | null {
  let found: PdfDict | null = null
  for (let at = indexOf(file.bytes, 'trailer'); at >= 0; at = indexOf(file.bytes, 'trailer', at + 7)) {
    const dict = parseValue(new Lexer(file, at + 7))
    if (dict?.type === 'dict' && dict.entries.has('Root')) found = dict
  }
  return found
}
