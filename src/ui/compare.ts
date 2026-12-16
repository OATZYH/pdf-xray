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
  const glyphs: Glyph[] = items.flatMap((item) => {
    // pdf.js's page text leaves annotations out.
    if (item.kind !== 'glyph' || item.via.some(({ kind }) => kind === 'annotation')) return []
    const { id, glyph } = item
    const text = normalise(glyph.text ?? '')
    return text || glyph.text === null ? [{ id, text, origin: glyph.origin, end: glyph.end }] : []
  })
  const unclaimed = new Set(glyphs)
  const groups = runs
    .map((run) => ({ run, expected: normalise(run.text), glyphs: [] as Glyph[], length: 0 }))
    .filter((group) => group.expected)
  const claim = (across: (run: TextRun) => number) => {
    for (const group of groups) {
      for (const glyph of unclaimed) {
        if (group.length >= group.expected.length) break
        if (!isOnBaseline(group.run, glyph.origin, across(group.run))) continue
        group.glyphs.push(glyph)
        group.length += Math.max(1, glyph.text.length)
        unclaimed.delete(glyph)
      }
    }
  }
  claim(() => TOLERANCE)
  // Glyphs raised or lowered a little, such as Thai marks, belong to the line they sit on.
  claim((run) => run.height * 0.6)

  const mismatched = new Set<number>()
  let missing = 0
  for (const { run, expected, glyphs: claimed } of groups) {
    if (claimed.length === 0) {
      missing += expected.length
      continue
    }
    claimed.sort((a, b) => a.id - b.id)
    const isSame =
      isSameText(claimed.map((glyph) => glyph.text).join(''), expected) &&
      claimed.every((glyph) => isOnBaseline(run, glyph.end, run.height)) &&
      (startsWithSpace(run.text) || claimed.some((glyph) => distance(glyph.origin, run.origin) <= TOLERANCE))
    if (!isSame) for (const glyph of claimed) mismatched.add(glyph.id)
  }
  for (const glyph of unclaimed) mismatched.add(glyph.id)
  return { total: glyphs.length, mismatched, missing }
}

/** pdf.js normalises ligatures and adds spaces, so compare text without either. */
function normalise(text: string): string {
  return text.normalize('NFKC').replace(/\s/g, '')
}

const RIGHT_TO_LEFT = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/

/**
 * pdf.js gives right-to-left text in reading order, with brackets mirrored. The file has it in the
 * order it is drawn. So for those runs, check only that the characters are the same.
 */
function isSameText(ours: string, theirs: string): boolean {
  if (!RIGHT_TO_LEFT.test(theirs)) return ours === theirs
  const sorted = (text: string) => Array.from(text.replace(/[()[\]{}<>«»]/g, '|')).sort().join('')
  return sorted(ours) === sorted(theirs)
}

function startsWithSpace(text: string): boolean {
  return /^\s/.test(text)
}

function distance([x0, y0]: [number, number], [x1, y1]: [number, number]): number {
  return Math.hypot(x1 - x0, y1 - y0)
}

function isOnBaseline({ origin, end }: TextRun, [x, y]: [number, number], maxAcross: number): boolean {
  const length = distance(origin, end)
  if (length === 0) return distance(origin, [x, y]) <= maxAcross
  const dx = (end[0] - origin[0]) / length
  const dy = (end[1] - origin[1]) / length
  const along = (x - origin[0]) * dx + (y - origin[1]) * dy
  const across = (y - origin[1]) * dx - (x - origin[0]) * dy
  return along >= -TOLERANCE && along <= length + TOLERANCE && Math.abs(across) <= maxAcross
}
