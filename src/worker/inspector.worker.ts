import { parse, type PdfDocument } from '../pdf/index.ts'
import { verbatimRows } from '../pdf/syntax/rows.ts'
import type { InspectorApi, Request, Response } from '../protocol.ts'

let current: PdfDocument | null = null

function opened(): PdfDocument {
  if (!current) throw new Error('No file is open')
  return current
}

const api: InspectorApi = {
  open(bytes) {
    current = parse(bytes)
    return {
      size: bytes.length,
      version: current.structure.header?.version ?? null,
      pageCount: current.pages.length,
      rows: verbatimRows(bytes),
    }
  },
  getPage(index) {
    const { items, sources } = opened().page(index)
    return {
      items,
      // Copies, so a view of the whole file isn't sent along with a small stream.
      sources: sources.map(({ id, bytes }) => ({ id, bytes: bytes.slice(), rows: verbatimRows(bytes) })),
    }
  },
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
