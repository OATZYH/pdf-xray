import type { PdfDict } from '../syntax/objects.ts'
import type { PdfStructure } from '../structure/document.ts'
import { parseToUnicode } from './cmap.ts'
import { loadCompositeFont } from './composite.ts'
import { builtInEncoding, namedEncoding, standardFont, unicodeForGlyphName } from './standard.ts'

/** One character code found in a string. Sizes are in text space, where 1 is the font size. */
export type CharCode = {
  code: number
  /** Which bytes of the decoded string hold the code: `[start, end)`. */
  start: number
  end: number
  width: number
  /** How far the glyph moves the text position: across, or down in vertical writing. */
  advance: number
  /** Where the glyph's own origin is, relative to the text position. Vertical writing only. */
  offset?: [number, number]
  text: string | null
  name: string | null
  /** The glyph id, for a composite font. */
  cid?: number
}

export type Font = {
  name: string
  decode(bytes: Uint8Array): CharCode[]
  /** Height of every glyph box, above and below the baseline. */
  ascent: number
  descent: number
  /** False when the font's CMap isn't supported, so strings can't be split into glyphs (ADR-007). */
  isSplit: boolean
  isVertical: boolean
  /** False when a width or height had to be guessed. */
  isExact: boolean
}

const GUESSED_WIDTH = 0.5
const GUESSED_ASCENT = 0.75
const GUESSED_DESCENT = -0.25

export function loadFont(doc: PdfStructure, dict: PdfDict): Font {
  switch (doc.name(dict, 'Subtype')) {
    case 'Type0': return loadCompositeFont(doc, dict)
    case 'Type3': return loadType3Font(doc, dict)
    default: return loadSimpleFont(doc, dict)
  }
}

export function readToUnicode(doc: PdfStructure, dict: PdfDict): Map<number, string> {
  const ref = dict.entries.get('ToUnicode')?.value
  const source = ref?.type === 'ref' ? doc.decode(ref.num)?.source : null
  return source ? parseToUnicode(source) : new Map()
}

/** Type 1 and TrueType fonts: every byte is one character code. */
function loadSimpleFont(doc: PdfStructure, dict: PdfDict): Font {
  const name = doc.name(dict, 'BaseFont') ?? ''
  const descriptor = doc.dict(dict, 'FontDescriptor')
  const standard = standardFont(name)
  const widths = doc.numbers(dict, 'Widths')
  const firstChar = doc.number(dict, 'FirstChar') ?? 0
  const missingWidth = descriptor && doc.number(descriptor, 'MissingWidth')
  const toUnicode = readToUnicode(doc, dict)
  const names = glyphNames(doc, dict, standard ? builtInEncoding(standard) : null)

  let isExact = true
  const codes = Array.from({ length: 256 }, (_, code) => {
    const glyph = names[code]
    const width = widths?.[code - firstChar] ?? (glyph && !widths ? standard?.widths[glyph] : null) ?? missingWidth
    if (width == null && !widths && !standard) isExact = false
    return {
      code,
      width: width == null ? (widths || standard ? 0 : GUESSED_WIDTH) : width / 1000,
      text: toUnicode.get(code) ?? (glyph ? unicodeForGlyphName(glyph) : null),
      name: glyph,
    }
  })
  const height = glyphHeight(doc, descriptor, standard)
  return {
    name,
    ascent: height.ascent,
    descent: height.descent,
    isSplit: true,
    isVertical: false,
    isExact: isExact && height.isExact,
    decode: (bytes) => oneBytePerGlyph(bytes, codes),
  }
}

type SimpleGlyph = Pick<CharCode, 'code' | 'width' | 'text' | 'name'>

function oneBytePerGlyph(bytes: Uint8Array, codes: SimpleGlyph[]): CharCode[] {
  return Array.from(bytes, (byte, i) => ({ ...codes[byte], advance: codes[byte].width, start: i, end: i + 1 }))
}

/** Type 3 fonts draw each glyph with a content stream, and set their own scale in `/FontMatrix`. */
function loadType3Font(doc: PdfStructure, dict: PdfDict): Font {
  const [scaleX, , , scaleY] = doc.numbers(dict, 'FontMatrix') ?? [0.001, 0, 0, 0.001, 0, 0]
  const widths = doc.numbers(dict, 'Widths') ?? []
  const firstChar = doc.number(dict, 'FirstChar') ?? 0
  const names = glyphNames(doc, dict, new Array<null>(256).fill(null))
  const toUnicode = readToUnicode(doc, dict)
  const codes = Array.from({ length: 256 }, (_, code) => {
    const name = names[code]
    return {
      code,
      width: (widths[code - firstChar] ?? 0) * scaleX,
      text: toUnicode.get(code) ?? (name ? unicodeForGlyphName(name) : null),
      name,
    }
  })
  // An all-zero box means the producer didn't say.
  const bbox = doc.numbers(dict, 'FontBBox')
  const isExact = bbox?.length === 4 && bbox[3] > bbox[1]
  return {
    name: doc.name(dict, 'Name') ?? 'Type 3',
    ascent: isExact ? bbox[3] * scaleY : GUESSED_ASCENT,
    descent: isExact ? bbox[1] * scaleY : GUESSED_DESCENT,
    isSplit: true,
    isVertical: false,
    isExact,
    decode: (bytes) => oneBytePerGlyph(bytes, codes),
  }
}

/** Glyph names by code: a base encoding, then the font's own `/Differences`. */
function glyphNames(doc: PdfStructure, dict: PdfDict, builtIn: (string | null)[] | null): (string | null)[] {
  const encoding = doc.get(dict, 'Encoding')
  const fallback = builtIn ?? namedEncoding('StandardEncoding')!
  if (encoding?.type === 'name') return namedEncoding(encoding.value) ?? fallback
  if (encoding?.type !== 'dict') return fallback

  const names = [...(namedEncoding(doc.name(encoding, 'BaseEncoding')) ?? fallback)]
  const differences = doc.get(encoding, 'Differences')
  let code = 0
  for (const item of differences?.type === 'array' ? differences.items : []) {
    const value = doc.resolve(item)
    if (value?.type === 'number') code = value.value
    else if (value?.type === 'name') names[code++] = value.value
  }
  return names
}

/** Ascent and descent from the descriptor, then its bounding box, then Adobe's metrics. */
export function glyphHeight(doc: PdfStructure, descriptor: PdfDict | null, standard: ReturnType<typeof standardFont>) {
  const ascent = descriptor && doc.number(descriptor, 'Ascent')
  const descent = descriptor && doc.number(descriptor, 'Descent')
  // Some producers write 0 for both, and some give the descent as a positive number.
  if (ascent && descent != null) {
    return { ascent: ascent / 1000, descent: -Math.abs(descent) / 1000, isExact: true }
  }
  const bbox = descriptor && doc.numbers(descriptor, 'FontBBox')
  if (bbox?.length === 4 && bbox[3] > bbox[1]) {
    return { ascent: bbox[3] / 1000, descent: bbox[1] / 1000, isExact: true }
  }
  if (standard) {
    return {
      ascent: (standard.ascent ?? standard.bbox[3]) / 1000,
      descent: (standard.descent ?? standard.bbox[1]) / 1000,
      isExact: true,
    }
  }
  return { ascent: GUESSED_ASCENT, descent: GUESSED_DESCENT, isExact: false }
}
