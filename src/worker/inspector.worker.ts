import { prettyRows } from '../pdf/content/pretty.ts'
import { excerpt } from '../pdf/trace/excerpt.ts'
import { parse, type PdfDocument } from '../pdf/index.ts'
import { fileRows, verbatimRows } from '../pdf/syntax/rows.ts'
import type { Source } from '../pdf/syntax/span.ts'
import type { InspectorApi, Request, Response, SourceView } from '../protocol.ts'

let current: PdfDocument | null = null

function opened(): PdfDocument {
  if (!current) throw new Error('No file is open')
  return current
}

/** Copies the bytes, so a view of the whole file isn't sent along with a small stream. */
function view({ id, bytes }: Source): SourceView {
  return { id, bytes: bytes.slice(), rows: verbatimRows(bytes) }
}

const api: InspectorApi = {
  open(bytes) {
    current = parse(bytes)
    return {
      size: bytes.length,
      version: current.structure.header?.version ?? null,
      pageCount: current.pages.length,
      isEncrypted: current.structure.isEncrypted,
      problems: current.structure.problems,
      rows: fileRows(bytes),
    }
  },
  getPage(index) {
    const { items, sources } = opened().page(index)
    return {
      items,
      sources: sources.map((source) => ({
        ...view(source),
        pretty: prettyRows(source),
        origin: source.id.kind === 'decoded' ? opened().origin(index, source.id) : undefined,
      })),
      problems: opened().structure.problems,
    }
  },
  getSource(page, id) {
    const decoded = opened().structure.decode(id.obj, id.revision)
    return decoded && { ...view(decoded.source), origin: opened().origin(page, id) }
  },
  xref: () =>
    [...opened().structure.entries()].flatMap((entry) => {
      if (entry.type === 'free') return []
      const text = entry.type === 'offset' ? String(entry.offset) : `ObjStm ${entry.stream} [${entry.index}]`
      return [{ num: entry.num, gen: entry.gen, text }]
    }),
  excerpts: (requests) => requests.map((request) => excerpt(opened().structure, request)),
  treeChildren: (id) => opened().treeChildren(id),
  trace: (page, item) => opened().trace(page, item),
  traceAt: (page, source, offset) => opened().traceAt(page, source, offset),
}

self.onmessage = ({ data }: MessageEvent<Request>) => {
  let response: Response
  try {
    const method = api[data.method] as (...args: unknown[]) => unknown
    response = { id: data.id, ok: true, result: method(...data.args) }
  } catch (error) {
    response = { id: data.id, ok: false, error: error instanceof Error ? (error.stack ?? error.message) : String(error) }
  }
  self.postMessage(response)
}
