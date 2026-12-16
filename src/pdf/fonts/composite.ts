import type { PdfStructure } from '../structure/document.ts'
import type { PdfDict } from '../syntax/objects.ts'
import { cidOf, type CMap, identityCMap, nextCode, parseCMap } from './cmap.ts'
import { type Font, glyphHeight, readToUnicode } from './font.ts'

type VerticalMetrics = { advance: number; x: number; y: number }

/** Type 0 fonts: codes of one to four bytes, split by a CMap. Used for Thai, CJK and most modern files. */
export function loadCompositeFont(doc: PdfStructure, dict: PdfDict): Font {
  const name = doc.name(dict, 'BaseFont') ?? ''
  const descendants = doc.get(dict, 'DescendantFonts')
  const descendant = descendants?.type === 'array' ? doc.resolve(descendants.items[0]) : null
  const cidFont = descendant?.type === 'dict' ? descendant : null
  const height = glyphHeight(doc, cidFont && doc.dict(cidFont, 'FontDescriptor'), null)
  const cmap = loadCMap(doc, dict)

  // Without the CMap we can't tell which bytes belong to which glyph (ADR-007).
  if (!cmap) return { name, ...height, isSplit: false, isVertical: false, decode: () => [] }

  const widths = cidFont ? readWidths(doc, cidFont) : new Map<number, number>()
  const defaultWidth = (cidFont && doc.number(cidFont, 'DW')) ?? 1000
  const vertical = cmap.isVertical && cidFont ? readVerticalMetrics(doc, cidFont) : null
  const toUnicode = readToUnicode(doc, dict)

  return {
    name,
    ...height,
    isSplit: true,
    isVertical: cmap.isVertical,
    decode(bytes) {
      const chars = []
      for (let at = 0; at < bytes.length; ) {
        const { code, length } = nextCode(cmap, bytes, at)
        const cid = cidOf(cmap, code, length)
        const width = (widths.get(cid) ?? defaultWidth) / 1000
        const metrics = vertical?.metrics.get(cid)
        chars.push({
          code,
          start: at,
          end: at + length,
          width,
          advance: vertical ? (metrics?.advance ?? vertical.advance) : width,
          // In vertical writing the glyph hangs from a point above its centre.
          offset: vertical
            ? ([-(metrics?.x ?? width / 2), -(metrics?.y ?? vertical.y)] as [number, number])
            : undefined,
          text: toUnicode.get(code) ?? null,
          name: null,
          cid,
        })
        at += length
      }
      return chars
    },
  }
}

function loadCMap(doc: PdfStructure, dict: PdfDict): CMap | null {
  const value = dict.entries.get('Encoding')?.value
  const encoding = doc.resolve(value)
  if (encoding?.type === 'name') return namedCMap(encoding.value)
  if (encoding?.type !== 'stream' || value?.type !== 'ref') return null

  const source = doc.decode(value.num)?.source
  if (!source) return null
  const baseName = doc.name(encoding.dict, 'UseCMap')
  const base = baseName ? namedCMap(baseName) : null
  if (baseName && !base) return null
  const cmap = parseCMap(source, base)
  return cmap.codespaces.length > 0 ? cmap : null
}

function namedCMap(name: string): CMap | null {
  return name === 'Identity-H' || name === 'Identity-V' ? identityCMap(name === 'Identity-V') : null
}

/** `/W` mixes two forms: `first [w w w]` and `first last w`. */
function readWidths(doc: PdfStructure, cidFont: PdfDict): Map<number, number> {
  const widths = new Map<number, number>()
  forEachCid(doc, cidFont, 'W', 1, (cid, [width]) => widths.set(cid, width))
  return widths
}

function readVerticalMetrics(doc: PdfStructure, cidFont: PdfDict) {
  const [y, advance] = doc.numbers(cidFont, 'DW2') ?? [880, -1000]
  const metrics = new Map<number, VerticalMetrics>()
  forEachCid(doc, cidFont, 'W2', 3, (cid, [w, vx, vy]) => {
    metrics.set(cid, { advance: w / 1000, x: vx / 1000, y: vy / 1000 })
  })
  return { y: y / 1000, advance: advance / 1000, metrics }
}

/** Walks `/W` or `/W2`, calling `set` with `size` numbers for each CID. */
function forEachCid(
  doc: PdfStructure,
  cidFont: PdfDict,
  key: string,
  size: number,
  set: (cid: number, values: number[]) => void,
) {
  const list = doc.get(cidFont, key)
  const items = list?.type === 'array' ? list.items.map((item) => doc.resolve(item)) : []
  const number = (index: number) => {
    const value = items[index]
    return value?.type === 'number' ? value.value : 0
  }
  for (let i = 0; i + 1 < items.length; ) {
    const first = number(i)
    const second = items[i + 1]
    if (second?.type === 'array') {
      const values = second.items.map((item) => {
        const value = doc.resolve(item)
        return value?.type === 'number' ? value.value : 0
      })
      for (let j = 0; j + size <= values.length; j += size) set(first + j / size, values.slice(j, j + size))
      i += 2
    } else {
      const values = Array.from({ length: size }, (_, j) => number(i + 2 + j))
      const last = Math.min(number(i + 1), 0xffff)
      for (let cid = first; cid <= last; cid++) set(cid, values)
      i += 2 + size
    }
  }
}
