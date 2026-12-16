import type { Span } from '../syntax/span.ts'
import type { Quad } from './geometry.ts'

/** How sure we are about an item's bytes and box. */
export type Confidence = 'exact' | 'approximate' | 'operator-only'

/** `code` and `codeBytes` are missing when an operator couldn't be split into glyphs. */
export type GlyphInfo = {
  text: string | null
  /** The character code, and how many bytes it takes. */
  code?: number
  codeBytes?: number
  cid?: number
  name: string | null
  font: string
  /** Baseline positions before and after the glyph, in page space. */
  origin: [number, number]
  end: [number, number]
}

/** One thing painted on the page. Coordinates are in the page's PDF user space. */
export type Item = {
  /** Paint order on the page, and the item's index. */
  id: number
  kind: 'glyph'
  op: string
  quad: Quad
  /** The nearest layer: the bytes of this item alone, and its operator. */
  spans: Span[]
  /** The whole operation, operands included. Glyphs from one operator share it. */
  statement: Span[]
  confidence: Confidence
  /** The object number of the font. */
  obj: number | null
  glyph: GlyphInfo
}
