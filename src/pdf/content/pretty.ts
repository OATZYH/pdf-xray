import { RowBuilder, type Rows, trimEnd } from '../syntax/rows.ts'
import type { Source } from '../syntax/span.ts'
import { isWhitespace } from '../syntax/lexer.ts'
import { readStatements } from './statements.ts'

const OPENS = new Set(['q', 'BT', 'BMC', 'BDC'])
const CLOSES = new Set(['Q', 'ET', 'EMC'])
const MAX_INDENT = 20

/**
 * One row per operation, indented inside `q … Q`, `BT … ET` and marked content.
 * Rows still cover the original bytes, so highlights and offsets work as in the verbatim view.
 */
export function prettyRows(source: Source): Rows {
  const { bytes } = source
  const rows = new RowBuilder()
  let depth = 0
  let end = 0

  /** Comments and stray operands belong to no operation, but hiding them would hide bytes. */
  const addGap = (from: number, to: number) => {
    while (from < to && isWhitespace(bytes[from])) from++
    const last = trimEnd(bytes, from, to)
    if (last > from) rows.add(from, last, Math.min(depth, MAX_INDENT))
  }

  for (const { op, spans } of readStatements([source])) {
    const [{ start, end: statementEnd }] = spans
    addGap(end, start)
    if (CLOSES.has(op)) depth = Math.max(0, depth - 1)
    rows.add(start, statementEnd, Math.min(depth, MAX_INDENT))
    if (OPENS.has(op)) depth++
    end = statementEnd
  }
  addGap(end, bytes.length)
  return rows.build()
}
