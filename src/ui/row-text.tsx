import type { ReactNode } from 'react'
import type { Span } from '../pdf/syntax/span.ts'
import { type ByteRow, HEX_COLUMNS } from './row-index.ts'
import { strings } from './strings.ts'

export type Ranges = { strong: Span[]; light: Span[] }

const INDENT = 2
const PREVIEW_BYTES = 12
/** Where the ASCII column starts in a hex row: three characters per byte, then a gap. */
const ASCII_COLUMN = HEX_COLUMNS * 3 + 1

type Row = Exclude<ByteRow, { kind: 'title' }>

/** A row's text with highlights. */
export function rowContent({ kind, section: { bytes }, start, end, indent }: Row, ranges: Ranges | undefined): ReactNode {
  if (kind === 'binary') {
    const preview = Array.from(bytes.subarray(start, Math.min(start + PREVIEW_BYTES, end)), hex).join(' ')
    const className = classAt(ranges, start, end)
    return <span className={`binary ${className ?? ''}`}>‹{preview} … {strings.fileSize(end - start)}›</span>
  }
  if (kind === 'hex') {
    return (
      <>
        {segments(start, end, ranges, (from, to) => Array.from(bytes.subarray(from, to), (byte) => `${hex(byte)} `).join(''))}
        {' '.repeat((HEX_COLUMNS - (end - start)) * 3 + 1)}
        {segments(start, end, ranges, (from, to) => toText(bytes, from, to))}
      </>
    )
  }
  return (
    <>
      {' '.repeat(indent * INDENT)}
      {segments(start, end, ranges, (from, to) => toText(bytes, from, to))}
    </>
  )
}

/** The byte shown at a character column of a row. */
export function byteAtColumn({ kind, start, end, indent }: Row, column: number): number {
  let byte = 0
  if (kind === 'hex') byte = column < ASCII_COLUMN ? Math.floor(column / 3) : column - ASCII_COLUMN
  if (kind === 'text') byte = column - indent * INDENT
  return start + Math.max(0, Math.min(byte, end - start - 1))
}

/** Cuts a range of bytes wherever a highlight starts or ends. */
function segments(
  start: number,
  end: number,
  ranges: Ranges | undefined,
  toString: (from: number, to: number) => string,
): ReactNode {
  const overlapping = [...(ranges?.strong ?? []), ...(ranges?.light ?? [])].filter(
    (span) => span.start < end && span.end > start,
  )
  if (overlapping.length === 0) return toString(start, end)

  const cuts = new Set([start, end])
  for (const span of overlapping) {
    cuts.add(Math.max(span.start, start))
    cuts.add(Math.min(span.end, end))
  }
  const positions = [...cuts].sort((a, b) => a - b)
  return positions.slice(0, -1).map((from, i) => (
    <span key={from} className={classAt(ranges, from, from + 1)}>{toString(from, positions[i + 1])}</span>
  ))
}

function classAt(ranges: Ranges | undefined, start: number, end: number): string | undefined {
  const overlaps = (span: Span) => span.start < end && span.end > start
  if (ranges?.strong.some(overlaps)) return 'strong'
  return ranges?.light.some(overlaps) ? 'light' : undefined
}

function hex(byte: number): string {
  return byte.toString(16).toUpperCase().padStart(2, '0')
}

/** One character per byte, so a column is always one byte. Line endings show as a space. */
function toText(bytes: Uint8Array, start: number, end: number): string {
  let text = ''
  for (let i = start; i < end; i++) {
    const byte = bytes[i]
    if (byte === 0x0a || byte === 0x0d || byte === 0x09) text += ' '
    else text += byte >= 0x20 && byte < 0x7f ? String.fromCharCode(byte) : '·'
  }
  return text
}
