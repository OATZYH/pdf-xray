import type { PdfDict } from '../syntax/objects.ts'
import type { PdfStructure } from '../structure/document.ts'
import { builtInEncoding, namedEncoding, standardFont, unicodeForGlyphName } from './standard.ts'

/** One character code found in a string. Sizes are in text space, where 1 is the font size. */
export type CharCode = {
  code: number
  /** Which bytes of the decoded string hold the code: `[start, end)`. */
  start: number
  end: number
  /** How far the glyph moves the text position. */
  advance: number
  text: string | null
  name: string | null
}

export type Font = {
  name: string
  decode(bytes: Uint8Array): CharCode[]
  /** Height of every glyph box, above and below the baseline. */
  ascent: number
  descent: number
  /** False when a width or height had to be guessed. */
  isExact: boolean
}

const GUESSED_WIDTH = 0.5
const GUESSED_ASCENT = 0.75
const GUESSED_DESCENT = -0.25

export function loadFont(doc: PdfStructure, dict: PdfDict): Font {
  return loadSimpleFont(doc, dict)
}

/** Type 1 and TrueType fonts: every byte is one character code. */
function loadSimpleFont(doc: PdfStructure, dict: PdfDict): Font {
  const name = doc.name(dict, 'BaseFont') ?? ''
  const descriptor = doc.dict(dict, 'FontDescriptor')
  const standard = standardFont(name)
  const widths = doc.numbers(dict, 'Widths')
  const firstChar = doc.number(dict, 'FirstChar') ?? 0
  const missingWidth = descriptor && doc.number(descriptor, 'MissingWidth')
  const names = glyphNames(doc, dict, standard ? builtInEncoding(standard) : null)

  let isExact = true
  const codes = Array.from({ length: 256 }, (_, code) => {
    const glyph = names[code]
    const width = widths?.[code - firstChar] ?? (glyph && !widths ? standard?.widths[glyph] : null) ?? missingWidth
    if (width == null && !widths && !standard) isExact = false
    return {
      code,
      advance: width == null ? (widths || standard ? 0 : GUESSED_WIDTH) : width / 1000,
      text: glyph ? unicodeForGlyphName(glyph) : null,
      name: glyph,
    }
  })
  const height = glyphHeight(doc, descriptor, standard)
  return {
    name,
    ascent: height.ascent,
    descent: height.descent,
    isExact: isExact && height.isExact,
    decode: (bytes) => Array.from(bytes, (byte, i) => ({ ...codes[byte], start: i, end: i + 1 })),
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
function glyphHeight(doc: PdfStructure, descriptor: PdfDict | null, standard: ReturnType<typeof standardFont>) {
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
