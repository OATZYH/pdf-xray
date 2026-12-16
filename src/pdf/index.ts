import { readHeader, type Header } from './structure/header.ts'
import { rowStarts } from './syntax/rows.ts'

export type PdfDocument = {
  size: number
  header: Header | null
  /** Byte offset of each row in the raw bytes pane. */
  rowStarts(): Uint32Array<ArrayBuffer>
}

/**
 * The parser's single entry point (ADR-005). Another parser can replace this one
 * by returning the same PdfDocument.
 *
 * STUB: only the header is read. FEAT-001 adds objects, xref, pages and tracing.
 */
export function parse(bytes: Uint8Array): PdfDocument {
  return {
    size: bytes.length,
    header: readHeader(bytes),
    rowStarts: () => rowStarts(bytes),
  }
}
