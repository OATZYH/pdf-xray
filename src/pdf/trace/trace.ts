import type { Item, Via } from '../content/item.ts'
import type { IndirectObject, PdfStructure } from '../structure/document.ts'
import type { Page } from '../structure/pages.ts'
import { contains, type DecodedId, type SourceId, sourceKey, type Span } from '../syntax/span.ts'
import { findPath } from './references.ts'
import { valueAt } from './value-at.ts'

/** One hop between an item on the page and the bytes of the file. */
export type TraceStep = {
  kind:
    | 'glyph' | 'path' | 'image' | 'shading' | 'annotation' | 'operator' | 'form' | 'value' | 'object' | 'stream' | 'font' | 'page' | 'pages' | 'catalog'
    | 'object-stream' | 'xref' | 'xref-row' | 'rebuilt' | 'byte' | 'trailer' | 'startxref' | 'header'
  /** An object number, or a byte offset for `operator`, `byte` and `startxref`. */
  num?: number
  text?: string
  spans: Span[]
  /** The nearest layer gets the strong highlight. */
  isStrong?: boolean
}

/** What a byte belongs to, and the items on the current page that come from it. */
export type Located = { steps: TraceStep[]; items: number[] }

/** Follows an item down through every layer of the file. */
export function traceItem(doc: PdfStructure, page: Page, item: Item, strong = item.spans): TraceStep[] {
  if (item.kind === 'annotation') {
    // It has no operator: the annotation's dictionary is the nearest layer.
    return [
      { kind: 'annotation', text: item.description, spans: strong, isStrong: true },
      ...(item.obj === null ? [] : objectStep(doc, item.obj)),
      ...pagePath(doc, page),
      ...location(doc, item.obj ?? page.num),
      ...fileEnds(doc),
    ]
  }
  const text = item.kind === 'glyph' ? (item.glyph.text ?? undefined) : item.description
  return [{ kind: item.kind, text, spans: [] }, ...traceOperator(doc, page, item.op, strong, item.obj, item.via)]
}

/** Follows an operator out through the forms it is in, to the page and the file. */
function traceOperator(
  doc: PdfStructure,
  page: Page,
  op: string,
  strong: Span[],
  resource: number | null,
  via: Via[],
): TraceStep[] {
  const last = strong.at(-1)!
  const stream = last.source.kind === 'decoded' ? last.source.obj : null
  return [
    { kind: 'operator', text: op, num: last.start, spans: strong, isStrong: true },
    ...rawBytes(doc, strong),
    ...(stream === null ? [] : objectStep(doc, stream)),
    ...(resource === null ? [] : objectStep(doc, resource)),
    ...via.toReversed().flatMap(({ kind, op: caller, spans }): TraceStep[] => {
      if (kind === 'annotation') return [{ kind: 'annotation', text: caller, spans }]
      const { source, start } = spans.at(-1)!
      return [
        { kind: 'form', text: caller, num: start, spans },
        ...(source.kind === 'decoded' ? objectStep(doc, source.obj) : []),
      ]
    }),
    ...pagePath(doc, page),
    ...(stream === null ? [] : location(doc, stream)),
    ...fileEnds(doc),
  ]
}

/** Finds what the byte at `offset` belongs to. */
export function traceOffset(
  doc: PdfStructure,
  page: Page | null,
  items: Item[],
  source: SourceId,
  offset: number,
): Located | null {
  if (source.kind === 'decoded') return traceDecoded(doc, page, items, source, offset)

  const key = sourceKey(source)
  const { header, startXref } = doc
  const trailer = doc.sections.find(({ kind, trailer: { span } }) => kind === 'table' && contains(span, key, offset))?.trailer
  const ends = fileEnds(doc)
  const only = (kind: TraceStep['kind']): Located => ({
    steps: ends.filter((step) => step.kind === kind).map((step) => ({ ...step, isStrong: true })),
    items: [],
  })
  if (header && contains(header.span, key, offset)) return only('header')
  if (startXref && contains(startXref.span, key, offset)) return only('startxref')
  if (trailer) return { steps: [{ kind: 'trailer', spans: [trailer.span], isStrong: true }], items: [] }

  const row = traceRow(doc, page, items, key, offset)
  if (row) return row

  const object = doc.objectAt(offset)
  if (!object) {
    const section = [...doc.sections, ...doc.declaredSections].find(({ span }) => contains(span, key, offset))
    return section ? { steps: [{ kind: 'xref', spans: [section.span], isStrong: true }, ...ends], items: [] } : null
  }
  if (object.value.type === 'stream') {
    const { data } = object.value
    const decoded = doc.decodeObject(object)
    if (decoded?.isRaw && contains(data, key, offset)) {
      return traceDecoded(doc, page, items, decoded.source.id, offset - data.start)
    }
  }
  const value = valueAt(object.value, offset)
  const [first, ...rest] = traceObject(doc, page, object)
  return {
    steps: value
      ? [{ kind: 'value', text: value.key ?? undefined, spans: [value.span], isStrong: true }, first, ...rest]
      : [{ ...first, isStrong: true }, ...rest], // on `5 0 obj` or `endobj`, so it's the whole object
    items: itemsOf(doc, items, object),
  }
}

/** An xref row, in the file or in a decoded xref stream, and the object it points to. */
function traceRow(doc: PdfStructure, page: Page | null, items: Item[], key: string, offset: number): Located | null {
  const entry = doc.entryAtRow(key, offset)
  if (!entry) return null
  const step: TraceStep = { kind: 'xref-row', num: entry.num, spans: [entry.row!], isStrong: true }
  const object = doc.read(entry)
  if (!object) return { steps: [step], items: [] }
  // The row comes first here, so leave out its usual place in the chain.
  const rest = traceObject(doc, page, object).filter(({ kind, num }) => kind !== 'xref-row' || num !== entry.num)
  return { steps: [step, ...rest], items: itemsOf(doc, items, object) }
}

function traceDecoded(
  doc: PdfStructure,
  page: Page | null,
  items: Item[],
  source: DecodedId,
  offset: number,
): Located | null {
  const key = sourceKey(source)
  const touches = (spans: Span[]) => spans.some((span) => contains(span, key, offset))

  let found = items.filter((item) => touches(item.spans))
  let isWholeStatement = found.length > 1
  if (found.length === 0) {
    found = items.filter((item) => touches(item.statement))
    isWholeStatement = true
  }
  if (page && found.length > 0) {
    const [first] = found
    return {
      // Several items share the operator, so naming just one of them would mislead.
      steps: traceItem(doc, page, first, isWholeStatement ? first.statement : first.spans).slice(
        found.length > 1 ? 1 : 0,
      ),
      items: found.map((item) => item.id),
    }
  }
  if (page) {
    // A `Do` that runs a form has no item of its own, but everything in the form comes from it.
    const callers = items.filter((item) => item.via.some((via) => touches(via.spans)))
    if (callers.length > 0) {
      const { via } = callers[0]
      const depth = via.findIndex(({ spans }) => touches(spans))
      const { op, spans, obj } = via[depth]
      return {
        steps: traceOperator(doc, page, op, spans, obj, via.slice(0, depth)),
        items: callers.map((item) => item.id),
      }
    }
  }

  const row = traceRow(doc, page, items, key, offset)
  if (row) return row

  const stream = doc.object(source.obj, source.revision)
  if (!stream) return null
  const inside = doc.objectStreamIndex(stream).findLast((candidate) => candidate.start <= offset)
  const object = inside && doc.object(inside.num, source.revision)
  if (object?.container && contains(object.span, key, offset)) {
    const value = valueAt(object.value, offset)
    return {
      steps: [
        { kind: 'value', text: value?.key ?? undefined, spans: [value?.span ?? object.span], isStrong: true },
        ...traceObject(doc, page, object),
      ],
      items: itemsFrom(items, object.num),
    }
  }
  return { steps: traceObject(doc, page, stream), items: [] }
}

/** Like `itemsFrom`, but empty for an older version of an object, which no longer draws anything. */
function itemsOf(doc: PdfStructure, items: Item[], object: IndirectObject): number[] {
  return doc.object(object.num) === object ? itemsFrom(items, object.num) : []
}

/** Items drawn by an object's stream, with its font or image, or through it as a form. */
function itemsFrom(items: Item[], num: number): number[] {
  return items
    .filter(
      (item) =>
        item.obj === num ||
        item.spans.some(({ source }) => source.kind === 'decoded' && source.obj === num) ||
        item.via.some(({ obj, spans }) => obj === num || spans.some(({ source }) => source.kind === 'decoded' && source.obj === num)),
    )
    .map((item) => item.id)
}

/** An object, the objects that lead to it, and where the xref says it is. */
function traceObject(doc: PdfStructure, page: Page | null, object: IndirectObject): TraceStep[] {
  const fromPage = page && findPath(doc, page.num, object.num)
  const path = fromPage
    ? [...fromPage.flatMap((num) => objectStep(doc, num)), ...pagePath(doc, page).slice(1)]
    : (findPath(doc, null, object.num) ?? [object.num]).flatMap((num) => objectStep(doc, num))
  // The path uses current objects, but this one may be an older version.
  return [describe(doc, object), ...path.slice(1), ...location(doc, object.num, object.revision), ...fileEnds(doc)]
}

/** An unfiltered stream's decoded bytes are the file's bytes, so the exact bytes can be shown there too. */
function rawBytes(doc: PdfStructure, spans: Span[]): TraceStep[] {
  const raw = spans.flatMap((span) => {
    if (span.source.kind !== 'decoded' || !doc.decode(span.source.obj, span.source.revision)?.isRaw) return []
    const stream = doc.object(span.source.obj, span.source.revision)?.value
    if (stream?.type !== 'stream') return []
    const { source, start } = stream.data
    return [{ source, start: start + span.start, end: start + span.end }]
  })
  return raw.length > 0 ? [{ kind: 'byte', num: raw[0].start, spans: raw, isStrong: true }] : []
}

const KINDS: Record<string, TraceStep['kind']> = { Page: 'page', Pages: 'pages', Catalog: 'catalog', Font: 'font' }

function objectStep(doc: PdfStructure, num: number): TraceStep[] {
  const object = doc.object(num)
  return object ? [describe(doc, object)] : []
}

function describe(doc: PdfStructure, object: IndirectObject): TraceStep {
  const { num, value } = object
  const type = value.type === 'dict' ? doc.name(value, 'Type') : null
  const kind = value.type === 'stream' ? 'stream' : ((type && KINDS[type]) ?? 'object')
  return { kind: kind || 'object', num, text: type ?? undefined, spans: [object.span] }
}

function pagePath(doc: PdfStructure, page: Page | null): TraceStep[] {
  if (!page) return []
  return [page.num, ...page.ancestors].flatMap((num) => objectStep(doc, num))
}

/** The xref row that says where an object is, and the byte it points to. */
function location(doc: PdfStructure, num: number, revision = Infinity): TraceStep[] {
  const entry = doc.entry(num, revision)
  if (!entry || entry.type === 'free') return []
  // A rebuilt entry has no row when the file's own one was wrong.
  const row: TraceStep = { kind: entry.row ? 'xref-row' : 'rebuilt', num, spans: entry.row ? [entry.row] : [] }
  if (entry.type === 'offset') return [row, { kind: 'byte', num: entry.offset, spans: [] }]

  const stream = doc.object(entry.stream)
  const container: TraceStep = {
    kind: 'object-stream',
    num: entry.stream,
    text: String(entry.index),
    spans: stream ? [stream.span] : [],
  }
  // An object stream can't be inside another one, so this goes one level deep.
  return [row, container, ...(doc.entry(entry.stream)?.type === 'offset' ? location(doc, entry.stream) : [])]
}

function fileEnds(doc: PdfStructure): TraceStep[] {
  const steps: TraceStep[] = []
  if (doc.trailer) steps.push({ kind: 'trailer', spans: [doc.trailer.span] })
  if (doc.startXref) steps.push({ kind: 'startxref', num: doc.startXref.offset, spans: [doc.startXref.span] })
  if (doc.header) steps.push({ kind: 'header', spans: [doc.header.span] })
  return steps
}
