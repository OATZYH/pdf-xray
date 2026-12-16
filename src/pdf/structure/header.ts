import type { Span } from '../syntax/span.ts'

export type Header = { version: string; span: Span }

/** Some files have junk before the header, and readers commonly accept it within the first 1024 bytes. */
const SEARCH_LIMIT = 1024

/** Finds the `%PDF-1.7` header, or returns null if there isn't one. */
export function readHeader(bytes: Uint8Array): Header | null {
  const text = String.fromCharCode(...bytes.subarray(0, SEARCH_LIMIT))
  const match = /%PDF-(\d\.\d)/.exec(text)
  if (!match) return null
  const start = match.index
  return {
    version: match[1],
    span: { source: { kind: 'file' }, start, end: start + match[0].length },
  }
}
