/** Names the buffer an offset refers to. An offset alone is ambiguous (ADR-004). */
export type SourceId = { kind: 'file' } | DecodedId

/** The decoded stream of an object. */
export type DecodedId = { kind: 'decoded'; obj: number; gen: number; revision: number }

/** A byte range `[start, end)` in one source. */
export type Span = { source: SourceId; start: number; end: number }

/** A buffer together with its name. */
export type Source = { id: SourceId; bytes: Uint8Array }

/** A string form of a SourceId, for use as a map key. */
export function sourceKey(id: SourceId): string {
  return id.kind === 'file' ? 'file' : `${id.obj}.${id.gen}.${id.revision}`
}

export function contains(span: Span, key: string, offset: number): boolean {
  return span.start <= offset && offset < span.end && sourceKey(span.source) === key
}
