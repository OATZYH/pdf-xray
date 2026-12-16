import { isWhitespace } from './lexer.ts'

/** How a source is cut into display rows. Row `i` shows bytes `[starts[i], ends[i])`. */
export type Rows = {
  starts: Uint32Array<ArrayBuffer>
  ends: Uint32Array<ArrayBuffer>
  /** Indent level of each row. */
  indents: Uint8Array<ArrayBuffer>
}

/** Longer lines are split, so a binary stream can't produce one enormous row. */
export const MAX_ROW_BYTES = 128

export class RowBuilder {
  #starts: number[] = []
  #ends: number[] = []
  #indents: number[] = []

  /** Adds a row, split if it is too long. */
  add(start: number, end: number, indent = 0) {
    for (let from = start; from < end; from += MAX_ROW_BYTES) {
      this.#push(from, Math.min(from + MAX_ROW_BYTES, end), indent)
    }
  }

  #push(start: number, end: number, indent: number) {
    this.#starts.push(start)
    this.#ends.push(end)
    this.#indents.push(indent)
  }

  build(): Rows {
    return {
      starts: Uint32Array.from(this.#starts),
      ends: Uint32Array.from(this.#ends),
      indents: Uint8Array.from(this.#indents),
    }
  }
}

/**
 * One row per line, exactly as the bytes are written.
 * PDF allows LF, CR or CRLF as a line ending, and a file may mix them.
 */
export function verbatimRows(bytes: Uint8Array): Rows {
  const rows = new RowBuilder()
  let start = 0
  while (start < bytes.length) {
    const end = lineEnd(bytes, start)
    rows.add(start, end)
    start = end
  }
  return rows.build()
}

/** The offset just after the line that contains `from`. */
export function lineEnd(bytes: Uint8Array, from: number): number {
  for (let i = from; i < bytes.length; i++) {
    if (bytes[i] === 0x0a) return i + 1
    if (bytes[i] === 0x0d) return bytes[i + 1] === 0x0a ? i + 2 : i + 1
  }
  return bytes.length
}

/** Drops the whitespace at the end of a range. */
export function trimEnd(bytes: Uint8Array, start: number, end: number): number {
  while (end > start && isWhitespace(bytes[end - 1])) end--
  return end
}
