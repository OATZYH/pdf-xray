import { type Interpreted, interpretPage } from './content/interpreter.ts'
import { PdfStructure } from './structure/document.ts'
import { readPages, type Page } from './structure/pages.ts'
import { FileTree, type TreeNode } from './structure/tree.ts'
import type { DecodedId, SourceId } from './syntax/span.ts'
import { type Origin, originOf } from './trace/origin.ts'
import { type Located, traceItem, traceOffset, type TraceStep } from './trace/trace.ts'

export type PdfDocument = {
  structure: PdfStructure
  pages: Page[]
  /** One level of the object tree: the children of a node, or the top level for null. */
  treeChildren(id: number | null): TreeNode[]
  /** Interprets a page. Recent pages are kept. */
  page(index: number): Interpreted
  /** The chain from an item on a page down to the file. */
  trace(pageIndex: number, itemId: number): TraceStep[]
  /** Where a decoded stream comes from, as seen from a page. */
  origin(pageIndex: number, id: DecodedId): Origin
  /** The chain for one byte, and the page's items that come from it. */
  traceAt(pageIndex: number, source: SourceId, offset: number): Located | null
}

const CACHED_PAGES = 5

/**
 * The parser's single entry point (ADR-005). Another parser can replace this one
 * by returning the same PdfDocument. Objects and pages are read when asked for.
 */
export function parse(bytes: Uint8Array): PdfDocument {
  const structure = new PdfStructure(bytes)
  // Strings and streams in an encrypted file can't be read, so don't pretend otherwise.
  const pages = structure.isEncrypted ? [] : readPages(structure)
  const tree = new FileTree(structure, pages)
  const cache = new Map<number, Interpreted>()

  function page(index: number): Interpreted {
    if (!pages[index]) return { items: [], sources: [] }
    const cached = cache.get(index)
    if (cached) return cached
    const content = interpretPage(structure, pages[index])
    cache.set(index, content)
    if (cache.size > CACHED_PAGES) cache.delete(cache.keys().next().value!)
    return content
  }

  return {
    structure,
    pages,
    treeChildren: (id) => tree.children(id),
    page,
    trace: (index, itemId) => traceItem(structure, pages[index], page(index).items[itemId]),
    origin: (index, id) => originOf(structure, id, pages[index] ?? null, page(index).items),
    traceAt: (index, source, offset) => traceOffset(structure, pages[index] ?? null, page(index).items, source, offset),
  }
}
