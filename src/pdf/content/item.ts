import type { Box } from '../structure/pages.ts'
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

/** Why an item can't be seen. `clipped` and `same-colour` are worked out from boxes, so they are approximate. */
export type Invisible = 'render-mode' | 'clipped' | 'same-colour' | 'hidden-layer' | 'hidden-annotation'

/** What led to an item: a `Do` operator that runs a form XObject, or an annotation's appearance. */
export type Via = {
  kind: 'form' | 'annotation'
  /** The object number of the form or appearance stream. */
  obj: number
  op: string
  spans: Span[]
}

type ItemBase = {
  /** Paint order on the page, and the item's index. */
  id: number
  op: string
  /** The item's box in the page's PDF user space. */
  quad: Quad
  /** The bounding box of the clip path in force. */
  clip: Box
  /** The nearest layer: the bytes of this item alone, and its operator. */
  spans: Span[]
  /** The whole operation, operands included. Glyphs from one operator share it. */
  statement: Span[]
  /** Outermost first. Tells apart the copies of a form that is drawn more than once. */
  via: Via[]
  confidence: Confidence
  invisible: Invisible | null
  /** The object number of the font, image, shading or annotation. */
  obj: number | null
}

/** One thing painted on the page. */
export type Item = ItemBase &
  ({ kind: 'glyph'; glyph: GlyphInfo } | { kind: 'path' | 'image' | 'shading' | 'annotation'; description: string })

/** An item before it is placed on the page. */
export type NewItem = Item extends infer I ? (I extends Item ? Omit<I, 'id' | 'clip' | 'via' | 'invisible'> : never) : never
