import type { PdfDict } from '../syntax/objects.ts'
import type { Source, Span } from '../syntax/span.ts'
import type { XrefEntry } from './xref.ts'

/**
 * Reads the rows of an xref stream (PDF 1.5). `/W` gives the byte width of each row's three fields:
 * type, then offset or stream number, then generation or index. Row spans are in the decoded stream.
 */
export function readXrefStreamRows(
  { id, bytes }: Source,
  widths: number[],
  ranges: number[],
): Map<number, XrefEntry> {
  const entries = new Map<number, XrefEntry>()
  const rowBytes = widths[0] + widths[1] + widths[2]
  if (!(rowBytes > 0)) return entries
  let at = 0

  const field = (width: number, missing: number) => {
    if (width === 0) return missing
    let value = 0
    for (let i = 0; i < width; i++) value = value * 256 + bytes[at++]
    return value
  }

  for (let r = 0; r + 1 < ranges.length; r += 2) {
    for (let i = 0; i < ranges[r + 1] && at + rowBytes <= bytes.length; i++) {
      const num = ranges[r] + i
      const row: Span = { source: id, start: at, end: at + rowBytes }
      const type = field(widths[0], 1)
      const second = field(widths[1], 0)
      const third = field(widths[2], 0)
      if (type === 0) entries.set(num, { type: 'free', num, gen: third, row })
      else if (type === 1) entries.set(num, { type: 'offset', num, gen: third, offset: second, row })
      else if (type === 2) entries.set(num, { type: 'compressed', num, gen: 0, stream: second, index: third, row })
    }
  }
  return entries
}

/** `/Index` lists `first count` pairs, and defaults to every object. */
export function xrefStreamRanges(index: number[] | null, size: number): number[] {
  return index && index.length >= 2 ? index : [0, size]
}

export function isXrefStream(dict: PdfDict): boolean {
  const type = dict.entries.get('Type')?.value
  return type?.type === 'name' && type.value === 'XRef'
}
