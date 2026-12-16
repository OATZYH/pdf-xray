import type { Item } from '../pdf/content/item.ts'
import type { TextRun } from '../render/pdf-page.ts'

export type Comparison = {
  /** How many visible characters were compared. */
  total: number
  /** Our glyphs that pdf.js places or reads differently, or doesn't have. */
  mismatched: Set<number>
  /** Characters pdf.js found that we have no glyph for. */
  missing: number
}

/** How far apart two positions may be, in points, and still count as the same. */
const TOLERANCE = 0.75

type Glyph = { id: number; text: string; origin: [number, number]; end: [number, number] }

/**
 * Compares our glyphs with pdf.js's text runs. pdf.js reports whole runs, so each run collects
 * the glyphs on its baseline, then its text, start and end are checked.
 */
export function compareText(items: Item[], runs: TextRun[]): Comparison {
  const glyphs: Glyph[] = items.flatMap(({ id, glyph }) => {
    const text = normalise(glyph.text ?? '')
    return text || glyph.text === null ? [{ id, text, origin: glyph.origin, end: glyph.end }] : []
  })
  const unclaimed = new Set(glyphs)
  const mismatched = new Set<number>()
  let missing = 0

  for (const run of runs) {
    const expected = normalise(run.text)
    if (!expected) continue
    const claimed: Glyph[] = []
    let length = 0
    for (const glyph of unclaimed) {
      if (length >= expected.length) break
      if (!isOnBaseline(run, glyph.origin)) continue
      claimed.push(glyph)
      unclaimed.delete(glyph)
      length += Math.max(1, glyph.text.length)
    }
    if (claimed.length === 0) {
      missing += expected.length
      continue
    }
    const isSame =
      claimed.map((glyph) => glyph.text).join('') === expected &&
      claimed.every((glyph) => isOnBaseline(run, glyph.end)) &&
      (startsWithSpace(run.text) || distance(claimed[0].origin, run.origin) <= TOLERANCE)
    if (!isSame) for (const glyph of claimed) mismatched.add(glyph.id)
  }
  for (const glyph of unclaimed) mismatched.add(glyph.id)
  return { total: glyphs.length, mismatched, missing }
}

/** pdf.js normalises ligatures and adds spaces, so compare text without either. */
function normalise(text: string): string {
  return text.normalize('NFKC').replace(/\s/g, '')
}

function startsWithSpace(text: string): boolean {
  return /^\s/.test(text)
}

function distance([x0, y0]: [number, number], [x1, y1]: [number, number]): number {
  return Math.hypot(x1 - x0, y1 - y0)
}

function isOnBaseline({ origin, end }: TextRun, [x, y]: [number, number]): boolean {
  const length = distance(origin, end)
  if (length === 0) return distance(origin, [x, y]) <= TOLERANCE
  const dx = (end[0] - origin[0]) / length
  const dy = (end[1] - origin[1]) / length
  const along = (x - origin[0]) * dx + (y - origin[1]) * dy
  const across = (y - origin[1]) * dx - (x - origin[0]) * dy
  return along >= -TOLERANCE && along <= length + TOLERANCE && Math.abs(across) <= TOLERANCE
}
