import { sourceKey } from '../pdf/syntax/span.ts'
import type { ByteSection } from './ByteList.tsx'

export type ByteRow =
  | { kind: 'title'; text: string }
  | { kind: 'bytes'; section: ByteSection; start: number; end: number; indent: number }

/** Numbers the rows of several sections as one list. A title takes a row of its own. */
export class RowIndex {
  readonly count: number
  #sections: { section: ByteSection; key: string; first: number; titleRows: number }[] = []

  constructor(sections: ByteSection[]) {
    let first = 0
    for (const section of sections) {
      const titleRows = section.title ? 1 : 0
      this.#sections.push({ section, key: sourceKey(section.id), first, titleRows })
      first += titleRows + section.rows.starts.length
    }
    this.count = first
  }

  row(index: number): ByteRow {
    const { section, first, titleRows } = this.#sections.findLast((candidate) => candidate.first <= index)!
    const row = index - first - titleRows
    if (row < 0) return { kind: 'title', text: section.title! }
    const { starts, ends, indents } = section.rows
    return { kind: 'bytes', section, start: starts[row], end: ends[row], indent: indents[row] }
  }

  /** The row that shows a byte, or null if its source isn't in the list. */
  find(key: string, offset: number): number | null {
    const found = this.#sections.find((candidate) => candidate.key === key)
    if (!found) return null
    const { starts } = found.section.rows
    let low = 0
    let high = starts.length
    while (low < high) {
      const middle = (low + high) >> 1
      if (starts[middle] <= offset) low = middle + 1
      else high = middle
    }
    return found.first + found.titleRows + Math.max(0, low - 1)
  }
}
