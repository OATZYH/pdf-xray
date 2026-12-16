import { indexOf, isWhitespace } from './lexer.ts'

/** How a source is cut into display rows. Row `i` shows bytes `[starts[i], ends[i])`. */
export type Rows = {
  starts: Uint32Array<ArrayBuffer>
  ends: Uint32Array<ArrayBuffer>
  /** Indent level of each row. */
  indents: Uint8Array<ArrayBuffer>
  /** 1 for a run of binary data, shown as one collapsed row. */
  binary: Uint8Array<ArrayBuffer>
}

/** Longer lines are split, so a binary stream can't produce one enormous row. */
export const MAX_ROW_BYTES = 128

export class RowBuilder {
  #starts: number[] = []
  #ends: number[] = []
  #indents: number[] = []
  #binary: number[] = []

  /** Adds a row, split if it is too long. */
  add(start: number, end: number, indent = 0) {
    for (let from = start; from < end; from += MAX_ROW_BYTES) {
      this.#push(from, Math.min(from + MAX_ROW_BYTES, end), indent, 0)
    }
  }

  /** Adds binary data as a single row, however long it is. */
  addBinary(start: number, end: number) {
    if (end > start) this.#push(start, end, 0, 1)
  }

  #push(start: number, end: number, indent: number, binary: number) {
    this.#starts.push(start)
    this.#ends.push(end)
    this.#indents.push(indent)
    this.#binary.push(binary)
  }

  build(): Rows {
    return {
      starts: Uint32Array.from(this.#starts),
      ends: Uint32Array.from(this.#ends),
      indents: Uint8Array.from(this.#indents),
      binary: Uint8Array.from(this.#binary),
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

/** Rows for a whole file. Binary stream data is collapsed, and everything else is one row per line. */
export function fileRows(bytes: Uint8Array): Rows {
  const rows = new RowBuilder()
  let start = 0
  while (start < bytes.length) {
    const end = lineEnd(bytes, start)
    if (isBinary(bytes, start, end)) rows.addBinary(start, end)
    else rows.add(start, end)
    start = end

    if (!endsWithStreamKeyword(bytes, end)) continue
    const dataEnd = indexOf(bytes, 'endstream', start)
    if (dataEnd > start && isBinary(bytes, start, dataEnd)) {
      rows.addBinary(start, dataEnd)
      start = dataEnd
    }
  }
  return rows.build()
}

/** True when a line is `stream`, or ends with it, but not `endstream`. */
function endsWithStreamKeyword(bytes: Uint8Array, lineEnd: number): boolean {
  const end = trimEnd(bytes, Math.max(0, lineEnd - 20), lineEnd)
  const start = end - 'stream'.length
  return start >= 0 && indexOf(bytes, 'stream', start, end) === start && bytes[start - 1] !== 0x64
}

/** Judges from the first bytes whether a range is binary: more than one in ten isn't plain text. */
function isBinary(bytes: Uint8Array, start: number, end: number): boolean {
  const sampleEnd = Math.min(end, start + 1024)
  let odd = 0
  for (let i = start; i < sampleEnd; i++) {
    if (!isWhitespace(bytes[i]) && (bytes[i] < 0x20 || bytes[i] > 0x7e)) odd++
  }
  return odd * 10 > sampleEnd - start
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
