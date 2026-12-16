import type { Source } from './span.ts'

export type Token =
  | { kind: 'number'; value: number; isInteger: boolean; start: number; end: number }
  | { kind: 'name'; value: string; start: number; end: number }
  | { kind: 'string'; value: StringBytes; start: number; end: number }
  | { kind: 'keyword'; value: string; start: number; end: number }
  | { kind: '[' | ']' | '<<' | '>>' | 'eof'; start: number; end: number }

/**
 * A decoded string. Byte `i` was written at `[starts[i], ends[i])` in the source,
 * so an escape such as `\101` is one decoded byte covering four source bytes.
 */
export type StringBytes = { bytes: Uint8Array; starts: number[]; ends: number[] }

const LF = 0x0a
const CR = 0x0d
const BACKSLASH = 0x5c

export function isWhitespace(byte: number): boolean {
  return byte === 0x20 || byte === LF || byte === CR || byte === 0x09 || byte === 0x0c || byte === 0x00
}

function isDelimiter(byte: number): boolean {
  // ( ) < > [ ] { } / %
  return (
    byte === 0x28 || byte === 0x29 || byte === 0x3c || byte === 0x3e || byte === 0x5b ||
    byte === 0x5d || byte === 0x7b || byte === 0x7d || byte === 0x2f || byte === 0x25
  )
}

function isRegular(byte: number): boolean {
  return !isWhitespace(byte) && !isDelimiter(byte)
}

/** The value of a hex digit, or -1. */
export function hexValue(byte: number): number {
  if (byte >= 0x30 && byte <= 0x39) return byte - 0x30
  if (byte >= 0x41 && byte <= 0x46) return byte - 0x41 + 10
  if (byte >= 0x61 && byte <= 0x66) return byte - 0x61 + 10
  return -1
}

const NUMBER = /^[+-]*(\d+\.?\d*|\.\d+)/

/** Splits one source into tokens. `pos` can be moved freely between calls. */
export class Lexer {
  readonly source: Source
  readonly end: number
  pos: number

  constructor(source: Source, pos = 0, end = source.bytes.length) {
    this.source = source
    this.pos = pos
    this.end = Math.min(end, source.bytes.length)
  }

  skipWhitespace() {
    const { bytes } = this.source
    while (this.pos < this.end) {
      const byte = bytes[this.pos]
      if (byte === 0x25) {
        while (this.pos < this.end && bytes[this.pos] !== LF && bytes[this.pos] !== CR) this.pos++
      } else if (isWhitespace(byte)) {
        this.pos++
      } else {
        return
      }
    }
  }

  peek(): Token {
    const before = this.pos
    const token = this.next()
    this.pos = before
    return token
  }

  next(): Token {
    this.skipWhitespace()
    const { bytes } = this.source
    const start = this.pos
    if (start >= this.end) return { kind: 'eof', start, end: start }

    switch (bytes[start]) {
      case 0x2f:
        return this.#name(start)
      case 0x28:
        return this.#literalString(start)
      case 0x5b:
        return { kind: '[', start, end: (this.pos = start + 1) }
      case 0x5d:
        return { kind: ']', start, end: (this.pos = start + 1) }
      case 0x3c:
        if (bytes[start + 1] === 0x3c) return { kind: '<<', start, end: (this.pos = start + 2) }
        return this.#hexString(start)
      case 0x3e:
        if (bytes[start + 1] === 0x3e) return { kind: '>>', start, end: (this.pos = start + 2) }
    }

    while (this.pos < this.end && isRegular(bytes[this.pos])) this.pos++
    // A stray delimiter such as `)` or `{` becomes a one-byte keyword, so the lexer always advances.
    if (this.pos === start) this.pos++
    const end = this.pos
    const text = latin1(bytes, start, end)

    if (NUMBER.test(text)) {
      // Readers accept sloppy numbers such as `--5` and `12-3`, so take the leading numeric part.
      const digits = NUMBER.exec(text)![0].replace(/^[+-]*(?=[+-])/, '')
      return { kind: 'number', value: Number(digits), isInteger: !digits.includes('.'), start, end }
    }
    return { kind: 'keyword', value: text, start, end }
  }

  #name(start: number): Token {
    const { bytes } = this.source
    let value = ''
    this.pos = start + 1
    while (this.pos < this.end && isRegular(bytes[this.pos])) {
      const high = hexValue(bytes[this.pos + 1])
      const low = hexValue(bytes[this.pos + 2])
      if (bytes[this.pos] === 0x23 && high >= 0 && low >= 0) {
        value += String.fromCharCode(high * 16 + low)
        this.pos += 3
      } else {
        value += String.fromCharCode(bytes[this.pos++])
      }
    }
    return { kind: 'name', value, start, end: this.pos }
  }

  #literalString(start: number): Token {
    const { bytes } = this.source
    const out: number[] = []
    const starts: number[] = []
    const ends: number[] = []
    let depth = 1
    this.pos = start + 1

    while (this.pos < this.end) {
      const from = this.pos
      let byte = bytes[this.pos++]

      if (byte === BACKSLASH) {
        const escaped = this.#escape()
        if (escaped === null) continue
        byte = escaped
      } else if (byte === 0x28) {
        depth++
      } else if (byte === 0x29) {
        if (--depth === 0) break
      } else if (byte === CR) {
        // Any line ending inside a string counts as a single LF.
        if (bytes[this.pos] === LF) this.pos++
        byte = LF
      }
      out.push(byte)
      starts.push(from)
      ends.push(this.pos)
    }
    return { kind: 'string', value: { bytes: Uint8Array.from(out), starts, ends }, start, end: this.pos }
  }

  /** Reads the rest of an escape. Returns null for a line continuation, which adds no byte. */
  #escape(): number | null {
    const { bytes } = this.source
    const byte = bytes[this.pos++]
    switch (byte) {
      case 0x6e: return LF
      case 0x72: return CR
      case 0x74: return 0x09
      case 0x62: return 0x08
      case 0x66: return 0x0c
      case LF: return null
      case CR:
        if (bytes[this.pos] === LF) this.pos++
        return null
    }
    if (byte < 0x30 || byte > 0x37) return byte
    let octal = byte - 0x30
    for (let i = 0; i < 2 && bytes[this.pos] >= 0x30 && bytes[this.pos] <= 0x37; i++) {
      octal = octal * 8 + bytes[this.pos++] - 0x30
    }
    return octal & 0xff
  }

  #hexString(start: number): Token {
    const { bytes } = this.source
    const out: number[] = []
    const starts: number[] = []
    const ends: number[] = []
    let high = -1
    let from = 0
    this.pos = start + 1

    while (this.pos < this.end && bytes[this.pos] !== 0x3e) {
      const digit = hexValue(bytes[this.pos++])
      if (digit < 0) continue
      if (high < 0) {
        high = digit
        from = this.pos - 1
      } else {
        out.push(high * 16 + digit)
        starts.push(from)
        ends.push(this.pos)
        high = -1
      }
    }
    if (high >= 0) {
      // A missing last digit counts as 0.
      out.push(high * 16)
      starts.push(from)
      ends.push(this.pos)
    }
    this.pos = Math.min(this.pos + 1, this.end)
    return { kind: 'string', value: { bytes: Uint8Array.from(out), starts, ends }, start, end: this.pos }
  }
}

/** Reads bytes as text, one character per byte. */
export function latin1(bytes: Uint8Array, start = 0, end = bytes.length): string {
  let text = ''
  for (let i = start; i < end; i++) text += String.fromCharCode(bytes[i])
  return text
}

/** Finds `text` in `bytes`, searching `[from, to)`. Returns -1 if it isn't there. */
export function indexOf(bytes: Uint8Array, text: string, from = 0, to = bytes.length): number {
  // Searching a view keeps the fast built-in search from running on past `to`.
  const range = bytes.subarray(from, to)
  const first = text.charCodeAt(0)
  for (let i = range.indexOf(first); i >= 0; i = range.indexOf(first, i + 1)) {
    let n = 1
    while (n < text.length && range[i + n] === text.charCodeAt(n)) n++
    if (n === text.length) return from + i
  }
  return -1
}

export function lastIndexOf(bytes: Uint8Array, text: string, from = bytes.length): number {
  const first = text.charCodeAt(0)
  for (let i = bytes.lastIndexOf(first, from); i >= 0; i = i > 0 ? bytes.lastIndexOf(first, i - 1) : -1) {
    let n = 1
    while (n < text.length && bytes[i + n] === text.charCodeAt(n)) n++
    if (n === text.length) return i
  }
  return -1
}
