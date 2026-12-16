import type { PdfDict } from '../syntax/objects.ts'
import type { PdfStructure } from './document.ts'

export type Box = [x0: number, y0: number, x1: number, y1: number]

export type Page = {
  num: number
  /** Object numbers from the page's parent up to the catalog. */
  ancestors: number[]
  dict: PdfDict
  resources: PdfDict | null
  cropBox: Box
  /** Object numbers of the content streams, in order. */
  contents: number[]
}

const LETTER: Box = [0, 0, 612, 792]

/** Walks the page tree and returns every page in order. */
export function readPages(doc: PdfStructure): Page[] {
  const root = doc.trailer?.entries.get('Root')?.value
  const catalog = doc.resolve(root)
  const pages: Page[] = []
  const seen = new Set<number>()

  function visit(num: number, parents: { num: number; dict: PdfDict }[]) {
    if (seen.has(num)) return // a loop in the page tree
    seen.add(num)
    const dict = doc.object(num)?.value
    if (dict?.type !== 'dict') return

    const kids = doc.get(dict, 'Kids')
    if (kids?.type === 'array') {
      for (const kid of kids.items) {
        if (kid.type === 'ref') visit(kid.num, [{ num, dict }, ...parents])
      }
      return
    }

    // Resources and boxes can be inherited from any ancestor.
    const inherited = [dict, ...parents.map((parent) => parent.dict)]
    const box = (key: string) => {
      for (const owner of inherited) {
        const numbers = doc.numbers(owner, key)
        if (numbers?.length === 4) return normalise(numbers)
      }
      return null
    }
    const mediaBox = box('MediaBox') ?? LETTER
    pages.push({
      num,
      ancestors: [...parents.map((parent) => parent.num), ...(root?.type === 'ref' ? [root.num] : [])],
      dict,
      resources: inherited.map((owner) => doc.dict(owner, 'Resources')).find((found) => found !== null) ?? null,
      cropBox: intersect(box('CropBox') ?? mediaBox, mediaBox) ?? mediaBox,
      contents: contentStreams(doc, dict),
    })
  }

  const pagesRef = catalog?.type === 'dict' ? catalog.entries.get('Pages')?.value : null
  if (pagesRef?.type === 'ref') visit(pagesRef.num, [])

  // A file cut short can lose its catalog. Its pages can still be read, in object order.
  if (pages.length === 0 && doc.declaredSections.length + doc.problems.length > 0) {
    for (const { num } of doc.entries()) {
      const value = doc.object(num)?.value
      if (value?.type === 'dict' && doc.name(value, 'Type') === 'Page') visit(num, [])
    }
  }
  return pages
}

/** `/Contents` is one stream or an array of them. */
function contentStreams(doc: PdfStructure, page: PdfDict): number[] {
  const contents = page.entries.get('Contents')?.value
  if (contents?.type === 'ref' && doc.resolve(contents)?.type === 'stream') return [contents.num]
  const list = doc.resolve(contents)
  if (list?.type !== 'array') return []
  return list.items.flatMap((item) => (item.type === 'ref' ? [item.num] : []))
}

function normalise([a, b, c, d]: number[]): Box {
  return [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)]
}

export function intersect(a: Box, b: Box): Box | null {
  const box: Box = [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])]
  return box[0] <= box[2] && box[1] <= box[3] ? box : null
}
