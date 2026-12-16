import type { Item } from '../pdf/content/item.ts'
import { confidenceLabel, invisibleLabel, strings } from './strings.ts'

/** What an item is: for a glyph, its bytes, glyph id and Unicode value. */
export function ItemDetails({ item }: { item: Item }) {
  return (
    <p className="details">
      <span lang="en">{describe(item)}</span>
      <span className={`confidence ${item.confidence}`}>{confidenceLabel(item.confidence)}</span>
      {item.invisible && <span className="confidence approximate">{invisibleLabel(item.invisible)}</span>}
    </p>
  )
}

function describe(item: Item): string {
  if (item.kind !== 'glyph') return `${item.kind} · ${item.description}`
  const { code, codeBytes = 1, cid, name, text, font } = item.glyph
  if (code === undefined) return `font ${font} · ${strings.unsupportedCMap}`
  return [
    `<${code.toString(16).toUpperCase().padStart(codeBytes * 2, '0')}>`,
    cid === undefined ? null : `CID ${cid}`,
    name && `/${name}`,
    text ? `${codePoints(text)} "${text}"` : strings.noUnicode,
    `font ${font}`,
  ].filter(Boolean).join(' · ')
}

function codePoints(text: string): string {
  return Array.from(text, (char) => `U+${char.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`).join(' ')
}
