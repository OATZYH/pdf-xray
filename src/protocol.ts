// What the UI can ask the inspector worker, and what it gets back.
import type { Item } from './pdf/content/item.ts'
import type { Problem } from './pdf/structure/document.ts'
import type { TreeNode } from './pdf/structure/tree.ts'
import type { Rows } from './pdf/syntax/rows.ts'
import type { DecodedId, Source, SourceId } from './pdf/syntax/span.ts'
import type { Excerpt, ExcerptRequest } from './pdf/trace/excerpt.ts'
import type { Origin } from './pdf/trace/origin.ts'
import type { Located, TraceStep } from './pdf/trace/trace.ts'

export type DocumentInfo = {
  size: number
  version: string | null
  pageCount: number
  isEncrypted: boolean
  problems: Problem[]
  rows: Rows
}

/** A decoded source, ready to show in a pane. */
export type SourceView = Source & {
  rows: Rows
  /** One row per operation. Only for content streams. */
  pretty?: Rows
  /** Only for decoded streams. */
  origin?: Origin
}

export type PageInfo = {
  items: Item[]
  sources: SourceView[]
  /** Everything found wrong with the file so far. Reading more of it can find more. */
  problems: Problem[]
}

/** Where the current version of an object is, as text. */
export type XrefLocation = { num: number; gen: number; text: string }

export type InspectorApi = {
  open(bytes: Uint8Array<ArrayBuffer>): DocumentInfo
  getPage(index: number): PageInfo
  /** A decoded stream that isn't part of the page, such as an object stream. */
  getSource(page: number, id: DecodedId): SourceView | null
  xref(): XrefLocation[]
  /** Short pieces of the file, for the patterns tab. A missing piece comes back as null. */
  excerpts(requests: ExcerptRequest[]): (Excerpt | null)[]
  treeChildren(id: number | null): TreeNode[]
  trace(page: number, item: number): TraceStep[]
  traceAt(page: number, source: SourceId, offset: number): Located | null
}

export type Method = keyof InspectorApi

export type Request = { [M in Method]: { id: number; method: M; args: Parameters<InspectorApi[M]> } }[Method]

export type Response = { id: number; ok: true; result: unknown } | { id: number; ok: false; error: string }
