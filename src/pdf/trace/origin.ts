import type { Item } from '../content/item.ts'
import type { PdfStructure } from '../structure/document.ts'
import type { Page } from '../structure/pages.ts'
import type { DecodedId } from '../syntax/span.ts'

/** Where a decoded stream comes from in the file. */
export type Origin = {
  kind: 'contents' | 'form' | 'annotation' | 'object-stream' | 'xref-stream' | 'other'
  /** The page object whose `/Contents` lists the stream. */
  page?: number
  filters: string[]
  rawSize: number
}

export function originOf(doc: PdfStructure, id: DecodedId, page: Page | null, items: Item[]): Origin {
  const value = doc.object(id.obj, id.revision)?.value
  if (value?.type !== 'stream') return { kind: 'other', filters: [], rawSize: 0 }
  const stream = {
    filters: doc.filters(value.dict).map((filter) => filter.name),
    rawSize: value.data.end - value.data.start,
  }
  if (page?.contents.includes(id.obj)) return { kind: 'contents', page: page.num, ...stream }

  const type = doc.name(value.dict, 'Type')
  if (type === 'ObjStm') return { kind: 'object-stream', ...stream }
  if (type === 'XRef') return { kind: 'xref-stream', ...stream }
  const via = items.flatMap((item) => item.via).find(({ obj }) => obj === id.obj)
  return { kind: via?.kind ?? 'other', ...stream }
}
