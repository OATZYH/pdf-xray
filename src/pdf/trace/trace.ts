import type { Item } from '../content/item.ts'
import type { PdfStructure } from '../structure/document.ts'
import type { Page } from '../structure/pages.ts'
import type { Span } from '../syntax/span.ts'

/** One hop between an item on the page and the bytes of the file. */
export type TraceStep = {
  kind:
    | 'glyph' | 'operator' | 'stream' | 'font' | 'page' | 'pages' | 'catalog'
    | 'xref-row' | 'byte' | 'trailer' | 'startxref' | 'header'
  /** An object number, or a byte offset for `byte`. */
  num?: number
  text?: string
  spans: Span[]
  /** The nearest layer gets the strong highlight. */
  isStrong?: boolean
}

/** Follows an item down through every layer of the file. */
export function traceItem(doc: PdfStructure, page: Page, item: Item): TraceStep[] {
  const steps: TraceStep[] = [
    { kind: 'glyph', text: item.glyph.text ?? undefined, spans: [] },
    { kind: 'operator', text: item.op, num: item.spans.at(-1)!.start, spans: item.spans, isStrong: true },
    ...rawBytes(doc, item.spans),
  ]

  const { source } = item.spans.at(-1)!
  const stream = source.kind === 'decoded' ? source.obj : null
  if (stream !== null) steps.push(...objectStep(doc, 'stream', stream))
  if (item.obj !== null) steps.push(...objectStep(doc, 'font', item.obj))
  steps.push(...pagePath(doc, page))
  if (stream !== null) steps.push(...location(doc, stream))
  steps.push(...fileEnds(doc))
  return steps
}

/** An unfiltered stream's decoded bytes are the file's bytes, so the exact bytes can be shown there too. */
function rawBytes(doc: PdfStructure, spans: Span[]): TraceStep[] {
  const raw = spans.flatMap((span) => {
    if (span.source.kind !== 'decoded' || !doc.decode(span.source.obj)?.isRaw) return []
    const stream = doc.object(span.source.obj)?.value
    if (stream?.type !== 'stream') return []
    const { source, start } = stream.data
    return [{ source, start: start + span.start, end: start + span.end }]
  })
  return raw.length > 0 ? [{ kind: 'byte', num: raw[0].start, spans: raw, isStrong: true }] : []
}

function objectStep(doc: PdfStructure, kind: TraceStep['kind'], num: number): TraceStep[] {
  const object = doc.object(num)
  return object ? [{ kind, num, spans: [object.span] }] : []
}

function pagePath(doc: PdfStructure, page: Page): TraceStep[] {
  return [
    ...objectStep(doc, 'page', page.num),
    ...page.ancestors.flatMap((num, i) =>
      objectStep(doc, i === page.ancestors.length - 1 ? 'catalog' : 'pages', num),
    ),
  ]
}

/** The xref row that says where an object is, and the byte it points to. */
function location(doc: PdfStructure, num: number): TraceStep[] {
  const entry = doc.entry(num)
  if (entry?.type !== 'offset') return []
  return [
    { kind: 'xref-row', num, spans: entry.row ? [entry.row] : [] },
    { kind: 'byte', num: entry.offset, spans: [] },
  ]
}

function fileEnds(doc: PdfStructure): TraceStep[] {
  const steps: TraceStep[] = []
  if (doc.trailer) steps.push({ kind: 'trailer', spans: [doc.trailer.span] })
  if (doc.startXref) steps.push({ kind: 'startxref', num: doc.startXref.offset, spans: [doc.startXref.span] })
  if (doc.header) steps.push({ kind: 'header', spans: [doc.header.span] })
  return steps
}
