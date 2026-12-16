import { indexOf, isWhitespace, Lexer } from '../syntax/lexer.ts'
import { parseValue, type PdfDict, type PdfStream, type PdfValue } from '../syntax/objects.ts'
import type { DecodedId, Source, Span } from '../syntax/span.ts'
import { readHeader, type Header } from './header.ts'
import { readStartXref, readXrefTable, type XrefEntry, type XrefSection } from './xref.ts'

export type IndirectObject = {
  num: number
  gen: number
  revision: number
  /** From `5 0 obj` to `endobj`. */
  span: Span
  value: PdfValue
}

export type DecodedStream = {
  source: Source & { id: DecodedId }
  /** True when there is no filter, so decoded bytes are the raw bytes. */
  isRaw: boolean
}

/** Something wrong with the file that the user should know about. */
export type Problem = { code: 'no-xref' | 'stream-length'; num?: number }

/** The file's structure: where every object is, read on demand. */
export class PdfStructure {
  readonly file: Source
  readonly header: Header | null
  readonly problems: Problem[] = []
  readonly startXref: { offset: number; span: Span } | null
  /** Newest first. */
  readonly sections: XrefSection[] = []

  #entries = new Map<number, XrefEntry>()
  #objects = new Map<number, IndirectObject | null>()
  #byOffset: (XrefEntry & { type: 'offset' })[] | null = null
  #streams = new Map<number, DecodedStream | null>()

  constructor(bytes: Uint8Array) {
    this.file = { id: { kind: 'file' }, bytes }
    this.header = readHeader(bytes)
    this.startXref = readStartXref(this.file)

    const section = this.startXref && readXrefTable(this.file, this.startXref.offset)
    if (section) this.sections.push(section)
    else this.problems.push({ code: 'no-xref' })

    for (const { entries } of this.sections) {
      for (const [num, entry] of entries) {
        if (!this.#entries.has(num)) this.#entries.set(num, entry)
      }
    }
  }

  get trailer(): PdfDict | null {
    return this.sections[0]?.trailer ?? null
  }

  entry(num: number): XrefEntry | null {
    return this.#entries.get(num) ?? null
  }

  /** The xref row at a file offset. */
  entryAtRow(offset: number): XrefEntry | null {
    for (const section of this.sections) {
      if (offset < section.span.start || offset >= section.span.end) continue
      for (const entry of section.entries.values()) {
        if (entry.row && entry.row.start <= offset && offset < entry.row.end) return entry
      }
    }
    return null
  }

  /** The object whose bytes include a file offset. */
  objectAt(offset: number): IndirectObject | null {
    this.#byOffset ??= [...this.#entries.values()]
      .filter((entry) => entry.type === 'offset')
      .sort((a, b) => a.offset - b.offset)
    let low = 0
    let high = this.#byOffset.length
    while (low < high) {
      const middle = (low + high) >> 1
      if (this.#byOffset[middle].offset <= offset) low = middle + 1
      else high = middle
    }
    const entry = this.#byOffset[low - 1]
    const object = entry && this.object(entry.num)
    return object && offset < object.span.end ? object : null
  }

  object(num: number): IndirectObject | null {
    const cached = this.#objects.get(num)
    if (cached !== undefined) return cached
    this.#objects.set(num, null) // stops a self-referencing /Length from looping
    const entry = this.entry(num)
    const object = entry?.type === 'offset' ? this.#readObjectAt(entry.offset, num) : null
    this.#objects.set(num, object)
    return object
  }

  #readObjectAt(offset: number, num: number): IndirectObject | null {
    const lexer = new Lexer(this.file, offset)
    const first = lexer.next()
    const gen = lexer.next()
    const keyword = lexer.next()
    if (first.kind !== 'number' || first.value !== num) return null
    if (gen.kind !== 'number' || keyword.kind !== 'keyword' || keyword.value !== 'obj') return null

    let value: PdfValue = parseValue(lexer) ?? {
      type: 'null',
      span: { source: this.file.id, start: lexer.pos, end: lexer.pos },
    }
    const next = lexer.peek()
    if (value.type === 'dict' && next.kind === 'keyword' && next.value === 'stream') {
      value = this.#readStream(lexer, value, num)
    }
    const end = lexer.peek()
    if (end.kind === 'keyword' && end.value === 'endobj') lexer.next()
    return { num, gen: gen.value, revision: 0, span: { source: this.file.id, start: first.start, end: lexer.pos }, value }
  }

  #readStream(lexer: Lexer, dict: PdfDict, num: number): PdfStream {
    const { bytes } = this.file
    lexer.next()
    let start = lexer.pos
    if (bytes[start] === 0x0d) start++
    if (bytes[start] === 0x0a) start++

    const length = this.number(dict, 'Length')
    let end = length === null ? -1 : start + length
    const isEndAt = (at: number) => {
      const token = new Lexer(this.file, at).next()
      return token.kind === 'keyword' && token.value.startsWith('endstream')
    }
    if (end < start || end > bytes.length || !isEndAt(end)) {
      // /Length is wrong, so look for the keyword. The line ending before it isn't data.
      this.problems.push({ code: 'stream-length', num })
      end = indexOf(bytes, 'endstream', start)
      if (end < 0) end = bytes.length
      if (bytes[end - 1] === 0x0a) end--
      if (bytes[end - 1] === 0x0d) end--
      end = Math.max(end, start)
    }
    lexer.pos = end
    while (lexer.pos < bytes.length && isWhitespace(bytes[lexer.pos])) lexer.pos++
    if (indexOf(bytes, 'endstream', lexer.pos, lexer.pos + 9) === lexer.pos) lexer.pos += 9
    return {
      type: 'stream',
      dict,
      data: { source: this.file.id, start, end },
      span: { source: this.file.id, start: dict.span.start, end: lexer.pos },
    }
  }

  /** Follows references until it reaches a value. */
  resolve(value: PdfValue | null | undefined): PdfValue | null {
    for (let hops = 0; value?.type === 'ref' && hops < 32; hops++) value = this.object(value.num)?.value
    return !value || value.type === 'ref' || value.type === 'null' ? null : value
  }

  get(dict: PdfDict, key: string): PdfValue | null {
    return this.resolve(dict.entries.get(key)?.value)
  }

  dict(dict: PdfDict, key: string): PdfDict | null {
    const value = this.get(dict, key)
    return value?.type === 'dict' ? value : value?.type === 'stream' ? value.dict : null
  }

  number(dict: PdfDict, key: string): number | null {
    const value = this.get(dict, key)
    return value?.type === 'number' ? value.value : null
  }

  name(dict: PdfDict, key: string): string | null {
    const value = this.get(dict, key)
    return value?.type === 'name' ? value.value : null
  }

  numbers(dict: PdfDict, key: string): number[] | null {
    const value = this.get(dict, key)
    if (value?.type !== 'array') return null
    return value.items.map((item) => {
      const number = this.resolve(item)
      return number?.type === 'number' ? number.value : 0
    })
  }

  /** The decoded bytes of a stream object. */
  decode(num: number): DecodedStream | null {
    const cached = this.#streams.get(num)
    if (cached !== undefined) return cached
    const object = this.object(num)
    let decoded: DecodedStream | null = null
    if (object?.value.type === 'stream') {
      const { data } = object.value
      const id: DecodedId = { kind: 'decoded', obj: num, gen: object.gen, revision: object.revision }
      decoded = { source: { id, bytes: this.file.bytes.subarray(data.start, data.end) }, isRaw: true }
    }
    this.#streams.set(num, decoded)
    return decoded
  }
}
