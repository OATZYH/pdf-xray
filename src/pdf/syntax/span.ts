/** Names the buffer an offset refers to. An offset alone is ambiguous (ADR-004). */
export type SourceId =
  | { kind: 'file' }
  | { kind: 'decoded'; obj: number; gen: number; revision: number }

/** A byte range `[start, end)` in one source. */
export type Span = { source: SourceId; start: number; end: number }
