// Prepares files the app needs but the repo doesn't store. Runs before dev, build, typecheck and test.
//   1. Compact Standard-14 font metrics, generated from Adobe's unmodified AFM files.
//   2. Glyph name → Unicode, generated from the Adobe Glyph List.
//   3. The data files pdf.js fetches while drawing (CMaps, fonts, WebAssembly, ICC profiles).
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const afmDir = join(root, 'third_party/adobe-core14-afm')

type FontMetrics = {
  notice: string
  ascent: number | null
  descent: number | null
  bbox: number[]
  /** Glyph name → advance width, in 1/1000 of the font size. */
  widths: Record<string, number>
  /** The font's built-in encoding: character code → glyph name. */
  codes: Record<number, string>
}

function readAfm(text: string): FontMetrics {
  const field = (name: string) => text.match(new RegExp(`^${name} (.+?)\\s*$`, 'm'))?.[1]
  const numberField = (name: string) => {
    const value = field(name)
    return value === undefined ? null : Number(value)
  }

  const widths: Record<string, number> = {}
  const codes: Record<number, string> = {}
  for (const [, code, width, glyph] of text.matchAll(/^C (-?\d+) ; WX (\d+) ; N (\S+) ;/gm)) {
    widths[glyph] = Number(width)
    if (Number(code) >= 0) codes[Number(code)] = glyph
  }

  const expected = numberField('StartCharMetrics')
  const found = Object.keys(widths).length
  if (found === 0 || found !== expected) {
    throw new Error(`Expected ${expected} glyphs but read ${found}`)
  }

  return {
    notice: field('Notice') ?? field('Comment') ?? '',
    ascent: numberField('Ascender'),
    descent: numberField('Descender'),
    bbox: (field('FontBBox') ?? '').split(/\s+/).map(Number),
    widths,
    codes,
  }
}

const fonts: Record<string, FontMetrics> = {}
for (const file of readdirSync(afmDir).filter((name) => name.endsWith('.afm')).sort()) {
  fonts[file.replace('.afm', '')] = readAfm(readFileSync(join(afmDir, file), 'latin1'))
}
if (Object.keys(fonts).length !== 14) throw new Error('Expected 14 AFM files')

const metricsDir = join(root, 'src/pdf/fonts/generated')
mkdirSync(metricsDir, { recursive: true })
writeFileSync(
  join(metricsDir, 'standard-14.json'),
  JSON.stringify({
    modified: "Modified from Adobe's Core 14 AFM files: widths and vertical metrics only. Licence: licenses/adobe-core14-afm.html",
    fonts,
  }),
)

const glyphDir = join(root, 'third_party/adobe-glyph-list')
function readGlyphList(file: string): Record<string, string> {
  const names: Record<string, string> = {}
  for (const line of readFileSync(join(glyphDir, file), 'latin1').split(/\r?\n/)) {
    if (!line || line.startsWith('#')) continue
    const [name, codePoints] = line.split(';')
    names[name] = codePoints.split(' ').map((hex) => String.fromCodePoint(parseInt(hex, 16))).join('')
  }
  return names
}
writeFileSync(
  join(metricsDir, 'glyph-names.json'),
  JSON.stringify({ ...readGlyphList('zapfdingbats.txt'), ...readGlyphList('glyphlist.txt') }),
)

const licenceDir = join(root, 'public/licenses')
mkdirSync(licenceDir, { recursive: true })
cpSync(join(glyphDir, 'LICENSE.md'), join(licenceDir, 'adobe-glyph-list.txt'))
cpSync(join(afmDir, 'MustRead.html'), join(licenceDir, 'adobe-core14-afm.html'))

const pdfjsDir = join(root, 'public/pdfjs')
rmSync(pdfjsDir, { recursive: true, force: true })
for (const folder of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  cpSync(join(root, 'node_modules/pdfjs-dist', folder), join(pdfjsDir, folder), { recursive: true })
}
