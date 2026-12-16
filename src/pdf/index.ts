import { interpretPage } from './content/interpreter.ts'
import type { Item } from './content/item.ts'
import { PdfStructure } from './structure/document.ts'
import { readPages, type Page } from './structure/pages.ts'
import type { Source } from './syntax/span.ts'
import { traceItem, type TraceStep } from './trace/trace.ts'

export type PageContent = {
  items: Item[]
  /** The decoded streams the items came from. */
  sources: Source[]
}

export type PdfDocument = {
  structure: PdfStructure
  pages: Page[]
  /** Interprets a page. Recent pages are kept. */
  page(index: number): PageContent
  trace(pageIndex: number, itemId: number): TraceStep[]
}

const CACHED_PAGES = 5

/**
 * The parser's single entry point (ADR-005). Another parser can replace this one
 * by returning the same PdfDocument. Objects and pages are read when asked for.
 */
export function parse(bytes: Uint8Array): PdfDocument {
  const structure = new PdfStructure(bytes)
  const pages = readPages(structure)
  const cache = new Map<number, PageContent>()

  function page(index: number): PageContent {
    const cached = cache.get(index)
    if (cached) return cached
    const content: PageContent = {
      items: interpretPage(structure, pages[index]),
      sources: pages[index].contents.flatMap((num) => structure.decode(num)?.source ?? []),
    }
    cache.set(index, content)
    if (cache.size > CACHED_PAGES) cache.delete(cache.keys().next().value!)
    return content
  }

  return {
    structure,
    pages,
    page,
    trace: (index, itemId) => traceItem(structure, pages[index], page(index).items[itemId]),
  }
}
