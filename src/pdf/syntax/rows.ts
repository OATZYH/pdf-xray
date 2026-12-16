const LF = 0x0a
const CR = 0x0d

/** Longer lines are split, so a binary stream can't produce one enormous row. */
export const MAX_ROW_BYTES = 128

/**
 * Returns the byte offset where each display row starts.
 * PDF allows LF, CR or CRLF as a line ending, and a file may mix them.
 */
export function rowStarts(bytes: Uint8Array): Uint32Array<ArrayBuffer> {
  const starts: number[] = []
  let start = 0
  for (let i = 0; i < bytes.length; i++) {
    const endsLine = bytes[i] === LF || (bytes[i] === CR && bytes[i + 1] !== LF)
    const isFull = i + 1 - start >= MAX_ROW_BYTES
    if (endsLine || isFull) {
      starts.push(start)
      start = i + 1
    }
  }
  if (start < bytes.length) starts.push(start)
  return Uint32Array.from(starts)
}
