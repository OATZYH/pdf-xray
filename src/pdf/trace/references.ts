import type { PdfStructure } from '../structure/document.ts'
import type { PdfValue } from '../syntax/objects.ts'

/** Stops a search through a very large file from blocking hover. */
const MAX_VISITED = 20_000

/** Every object number a value refers to directly. */
export function* references(value: PdfValue, skip?: string): Generator<number> {
  if (value.type === 'ref') yield value.num
  else if (value.type === 'array') for (const item of value.items) yield* references(item)
  else if (value.type === 'stream') yield* references(value.dict, skip)
  else if (value.type === 'dict') {
    for (const [key, entry] of value.entries) if (key !== skip) yield* references(entry.value)
  }
}

/**
 * The shortest chain of objects from `target` back to `from`, both included.
 * With `from` null, the search starts at the trailer. A search from a page doesn't enter other pages.
 */
export function findPath(doc: PdfStructure, from: number | null, target: number): number[] | null {
  const parents = new Map<number, number | null>()
  const queue: number[] = []
  const visit = (num: number, parent: number | null) => {
    if (parents.has(num)) return
    parents.set(num, parent)
    queue.push(num)
  }
  if (from !== null) visit(from, null)
  else if (doc.trailer) for (const num of references(doc.trailer, 'Prev')) visit(num, null)

  for (let i = 0; i < queue.length && i < MAX_VISITED; i++) {
    const num = queue[i]
    if (num === target) {
      const path: number[] = []
      for (let at: number | null = num; at !== null; at = parents.get(at) ?? null) path.push(at)
      return path
    }
    const value = doc.object(num)?.value
    if (!value) continue
    const isOtherPage = value.type === 'dict' && num !== from && doc.name(value, 'Type') === 'Page'
    if (from !== null && isOtherPage) continue
    for (const child of references(value, 'Parent')) visit(child, num)
  }
  return null
}
