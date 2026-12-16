// What the UI can ask the inspector worker, and what it gets back.
import type { Item } from './pdf/content/item.ts'
import type { Rows } from './pdf/syntax/rows.ts'
import type { Source, SourceId } from './pdf/syntax/span.ts'
import type { Located, TraceStep } from './pdf/trace/trace.ts'

export type DocumentInfo = {
  size: number
  version: string | null
  pageCount: number
  rows: Rows
}

/** A decoded source, ready to show in a pane. */
export type SourceView = Source & { rows: Rows }

export type PageInfo = {
  items: Item[]
  sources: SourceView[]
}

export type InspectorApi = {
  open(bytes: Uint8Array<ArrayBuffer>): DocumentInfo
  getPage(index: number): PageInfo
  trace(page: number, item: number): TraceStep[]
  traceAt(page: number, source: SourceId, offset: number): Located | null
}

export type Method = keyof InspectorApi

export type Request = { [M in Method]: { id: number; method: M; args: Parameters<InspectorApi[M]> } }[Method]

export type Response = { id: number; ok: true; result: unknown } | { id: number; ok: false; error: string }
