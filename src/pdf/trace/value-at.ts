import type { PdfValue } from '../syntax/objects.ts'
import type { Span } from '../syntax/span.ts'

/** The smallest value containing `offset`. For a dictionary entry, the span covers the key too. */
export function valueAt(value: PdfValue, offset: number): { span: Span; key: string | null } | null {
  const isInside = ({ start, end }: Span) => start <= offset && offset < end
  if (value.type === 'stream') {
    if (isInside(value.dict.span)) return valueAt(value.dict, offset)
    return isInside(value.data) ? { span: value.data, key: null } : null
  }
  if (!isInside(value.span)) return null

  if (value.type === 'dict') {
    for (const { key, value: child } of value.entries.values()) {
      const span = { ...key.span, end: child.span.end }
      if (!isInside(span)) continue
      const inner = child.type === 'dict' || child.type === 'array' ? valueAt(child, offset) : null
      return inner?.key ? inner : { span: inner?.span ?? span, key: key.value }
    }
  }
  if (value.type === 'array') {
    for (const item of value.items) {
      const found = valueAt(item, offset)
      if (found) return found
    }
  }
  return { span: value.span, key: null }
}
