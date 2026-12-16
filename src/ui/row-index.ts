import { sourceKey } from '../pdf/syntax/span.ts'
import type { ByteSection } from './ByteList.tsx'

export type ByteRow =
  | { kind: 'title'; text: string }
  | { kind: 'text' | 'binary' | 'hex'; section: ByteSection; start: number; end: number; indent: number }

export const HEX_COLUMNS = 16

type Entry = { section: ByteSection; key: string; first: number; titleRows: number }

/** Numbers the rows of several sections as one list. A title takes a row of its own. */
export class RowIndex {
  readonly count: number
  #entries: Entry[] = []
  #isHex: boolean

  constructor(sections: ByteSection[], isHex: boolean) {
    this.#isHex = isHex
    let first = 0
    for (const section of sections) {
      const titleRows = section.title ? 1 : 0
      this.#entries.push({ section, key: sourceKey(section.id), first, titleRows })
      first += titleRows + (isHex ? Math.ceil(section.bytes.length / HEX_COLUMNS) : section.rows.starts.length)
    }
    this.count = first
  }

  row(index: number): ByteRow {
    const { section, first, titleRows } = this.#entries.findLast((entry) => entry.first <= index)!
    const row = index - first - titleRows
    if (row < 0) return { kind: 'title', text: section.title! }
    if (this.#isHex) {
      const start = row * HEX_COLUMNS
      return { kind: 'hex', section, start, end: Math.min(start + HEX_COLUMNS, section.bytes.length), indent: 0 }
    }
    const { starts, ends, indents, binary } = section.rows
    return { kind: binary[row] ? 'binary' : 'text', section, start: starts[row], end: ends[row], indent: indents[row] }
  }

  /** The row that shows a byte, or null if its source isn't in the list. */
  find(key: string, offset: number): number | null {
    const found = this.#entries.find((entry) => entry.key === key)
    if (!found) return null
    const first = found.first + found.titleRows
    if (this.#isHex) return first + Math.floor(offset / HEX_COLUMNS)
    const { starts } = found.section.rows
    let low = 0
    let high = starts.length
    while (low < high) {
      const middle = (low + high) >> 1
      if (starts[middle] <= offset) low = middle + 1
      else high = middle
    }
    return first + Math.max(0, low - 1)
  }
}
