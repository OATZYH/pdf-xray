import glyphNames from './generated/glyph-names.json' with { type: 'json' }
import standard14 from './generated/standard-14.json' with { type: 'json' }

export type StandardFont = {
  ascent: number | null
  descent: number | null
  bbox: number[]
  widths: Record<string, number>
  codes: Record<string, string>
}

const fonts = standard14.fonts as Record<string, StandardFont>
const unicodeByName = glyphNames as Record<string, string>

/** Finds the metrics for a Standard-14 font, including common names for the same designs. */
export function standardFont(baseFont: string): StandardFont | null {
  const name = baseFont.replace(/^[A-Z]{6}\+/, '').replace(/\s/g, '')
  if (fonts[name]) return fonts[name]

  const isBold = /bold/i.test(name)
  const isItalic = /italic|oblique/i.test(name)
  const style = (bold: string, italic: string, both: string, regular: string) =>
    isBold && isItalic ? both : isBold ? bold : isItalic ? italic : regular
  if (/^(Arial|Helvetica)(MT|[-,]|$)/.test(name)) {
    return fonts[`Helvetica${style('-Bold', '-Oblique', '-BoldOblique', '')}`]
  }
  if (/^CourierNew/.test(name)) return fonts[`Courier${style('-Bold', '-Oblique', '-BoldOblique', '')}`]
  if (/^TimesNewRoman/.test(name)) return fonts[`Times${style('-Bold', '-Italic', '-BoldItalic', '-Roman')}`]
  return null
}

/** The Unicode text for a glyph name, following the Adobe Glyph List naming rules. */
export function unicodeForGlyphName(name: string): string | null {
  const base = name.split('.')[0]
  if (Object.hasOwn(unicodeByName, base)) return unicodeByName[base]
  const uni = /^uni((?:[0-9A-F]{4})+)$/.exec(base)
  if (uni) return uni[1].match(/.{4}/g)!.map((hex) => String.fromCharCode(parseInt(hex, 16))).join('')
  const u = /^u([0-9A-F]{4,6})$/.exec(base)
  if (u && parseInt(u[1], 16) <= 0x10ffff) return String.fromCodePoint(parseInt(u[1], 16))
  return null
}

/** Unicode → glyph name, for the glyphs in Adobe's Latin fonts. */
const latinNames = new Map<string, string>()
for (const name of Object.keys(fonts.Helvetica.widths)) {
  const text = unicodeByName[name]
  if (text !== undefined && !latinNames.has(text)) latinNames.set(text, name)
}

// The upper half of each encoding as Unicode text. U+FFFD marks an unused code.
const WIN_ANSI_80 =
  '€\uFFFD‚ƒ„…†‡ˆ‰Š‹Œ\uFFFDŽ\uFFFD\uFFFD‘’“”•–—˜™š›œ\uFFFDžŸ'
const MAC_ROMAN_80 =
  'ÄÅÇÉÑÖÜáàâäãåçéèêëíìîïñóòôöõúùûü†°¢£§•¶ß®©™´¨≠ÆØ∞±≤≥¥µ∂∑∏π∫ªºΩæø¿¡¬√ƒ≈∆«»… ÀÃÕŒœ–—“”‘’÷◊ÿŸ⁄¤‹›ﬁﬂ‡·‚„‰ÂÊÁËÈÍÎÏÌÓÔ\uFFFDÒÚÛÙıˆ˜¯˘˙˚¸˝˛ˇ'

function encoding(upperHalf: string, unused: string | null): (string | null)[] {
  const names: (string | null)[] = []
  for (let code = 0; code < 256; code++) {
    const text = code < 0x20 ? '\uFFFD' : code < 0x80 ? String.fromCharCode(code) : upperHalf[code - 0x80]
    names.push(text === '\uFFFD' ? (code > 0x7e ? unused : null) : (latinNames.get(text) ?? unicodeFallback(text)))
  }
  return names
}

/** Names glyphs that Helvetica doesn't have, such as the Greek letters in MacRoman. */
function unicodeFallback(text: string): string | null {
  return text === '\x7f' ? null : `uni${text.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`
}

const latin1Upper = Array.from({ length: 96 }, (_, i) => String.fromCharCode(0xa0 + i)).join('')
const winAnsi = encoding(WIN_ANSI_80 + latin1Upper, 'bullet')
winAnsi[0xa0] = 'space'
winAnsi[0xad] = 'hyphen'

const standard = Array.from({ length: 256 }, (_, code) => fonts.Helvetica.codes[code] ?? null)

/** Glyph names by character code for a named encoding. */
export function namedEncoding(name: string | null): (string | null)[] | null {
  switch (name) {
    case 'WinAnsiEncoding': return winAnsi
    case 'MacRomanEncoding': return encoding(MAC_ROMAN_80, null)
    case 'StandardEncoding': return standard
    default: return null
  }
}

export function builtInEncoding(font: StandardFont): (string | null)[] {
  return Array.from({ length: 256 }, (_, code) => font.codes[code] ?? null)
}
