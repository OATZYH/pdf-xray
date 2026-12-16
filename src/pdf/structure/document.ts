import { decode, type FilterSpec } from '../filters/decode.ts'
import { indexOf, isWhitespace, Lexer } from '../syntax/lexer.ts'
import { parseValue, type PdfDict, type PdfStream, type PdfValue } from '../syntax/objects.ts'
import { contains, type DecodedId, type Source, sourceKey, type Span } from '../syntax/span.ts'
import { readHeader, type Header } from './header.ts'
import { scanObjects, scanTrailer } from './rebuild.ts'
import { isXrefStream, readXrefStreamRows, xrefStreamRanges } from './xref-stream.ts'
import { findLastXrefTable, readStartXref, readXrefTable, type XrefEntry, type XrefSection } from './xref.ts'

export type IndirectObject = {
  num: number
  gen: number
  /** The revision that defined this version of the object. 1 is the original file. */
  revision: number
  /** From `5 0 obj` to `endobj`, or just the value for an object inside an object stream. */
  span: Span
  value: PdfValue
  /** Set when the object lives inside an object stream. */
  container: { stream: number; index: number } | null
}

export type DecodedStream = {
  source: Source & { id: DecodedId }
  /** True when there is no filter, so decoded bytes are the raw bytes. */
  isRaw: boolean
  /** The image filter that decoding stopped at, if any. */
  stoppedAt?: string
}

/** Something wrong with the file that the user should know about. */
export type Problem = {
  code: 'no-xref' | 'bad-startxref' | 'wrong-row' | 'reconstructed' | 'stream-length' | 'stream-damaged' | 'stream-too-large'
  num?: number
}

/** The file's structure: where every object is, read on demand. */
export class PdfStructure {
  readonly file: Source
  readonly header: Header | null
  readonly problems: Problem[] = []
  readonly startXref: { offset: number; span: Span } | null
  /** Newest first. */
  readonly sections: XrefSection[] = []
  /** The file's own xref, kept for display when it was wrong and had to be rebuilt. */
  readonly declaredSections: XrefSection[] = []
  readonly isLinearized: boolean

  #entries = new Map<number, XrefEntry>()
  #objects = new Map<XrefEntry, IndirectObject | null>()
  #streams = new Map<IndirectObject, DecodedStream>()
  #objectStreams = new Map<IndirectObject, { num: number; start: number }[]>()
  #byOffset: (XrefEntry & { type: 'offset' })[] | null = null

  constructor(bytes: Uint8Array) {
    this.file = { id: { kind: 'file' }, bytes }
    this.header = readHeader(bytes)
    this.startXref = readStartXref(this.file)
    this.isLinearized = this.#hasLinearizationDict()

    if (this.startXref) this.#readSections(this.startXref.offset)
    this.#numberRevisions()
    this.#indexEntries()
    if (!this.#isXrefUsable()) this.#rebuild()
  }

  get trailer(): PdfDict | null {
    return this.sections[0]?.trailer ?? null
  }

  get isEncrypted(): boolean {
    return this.sections.some((section) => section.trailer.entries.has('Encrypt'))
  }

  // ── Finding objects ──────────────────────────────────────────────────────

  /** The entry in force for an object: the newest, or the one that applied at `revision`. */
  entry(num: number, revision = Infinity): XrefEntry | null {
    if (revision === Infinity) return this.#entries.get(num) ?? null
    for (const section of this.sections) {
      const entry = section.revision <= revision && section.entries.get(num)
      if (entry) return entry
    }
    return null
  }

  /** The entry in force for every object. */
  entries(): Iterable<XrefEntry> {
    return this.#entries.values()
  }

  /** The xref row at a position in the file or in a decoded xref stream. */
  entryAtRow(key: string, offset: number): XrefEntry | null {
    for (const { span, object, entries } of [...this.sections, ...this.declaredSections]) {
      // Checked first because a large file has hundreds of thousands of rows.
      const source = object && this.decodeObject(object)?.source.id
      const mayContain = source ? sourceKey(source) === key : contains(span, key, offset)
      if (!mayContain) continue
      for (const entry of entries.values()) if (entry.row && contains(entry.row, key, offset)) return entry
    }
    return null
  }

  /** The object whose bytes include a file offset, in whichever revision wrote it. */
  objectAt(offset: number): IndirectObject | null {
    this.#byOffset ??= this.sections
      .flatMap((section) => [...section.entries.values()].filter((entry) => entry.type === 'offset'))
      .sort((a, b) => a.offset - b.offset)
    let low = 0
    let high = this.#byOffset.length
    while (low < high) {
      const middle = (low + high) >> 1
      if (this.#byOffset[middle].offset <= offset) low = middle + 1
      else high = middle
    }
    const object = low > 0 ? this.read(this.#byOffset[low - 1]) : null
    return object && offset < object.span.end ? object : null
  }

  object(num: number, revision = Infinity): IndirectObject | null {
    const entry = this.entry(num, revision)
    return entry && this.read(entry)
  }

  /** Reads the object an xref entry points to. */
  read(entry: XrefEntry): IndirectObject | null {
    const cached = this.#objects.get(entry)
    if (cached !== undefined) return cached
    this.#objects.set(entry, null) // stops an object that needs itself, such as a looping /Length
    const object =
      entry.type === 'offset'
        ? this.#readObjectAt(entry.offset, entry.num, this.#revisionOf(entry))
        : entry.type === 'compressed'
          ? this.#readCompressed(entry)
          : null
    this.#objects.set(entry, object)
    return object
  }

  #revisionOf(entry: XrefEntry): number {
    return this.sections.find((section) => section.entries.get(entry.num) === entry)?.revision ?? 1
  }

  #readObjectAt(offset: number, num: number | null, revision: number): IndirectObject | null {
    const lexer = new Lexer(this.file, offset)
    const first = lexer.next()
    const gen = lexer.next()
    const keyword = lexer.next()
    if (first.kind !== 'number' || (num !== null && first.value !== num)) return null
    if (gen.kind !== 'number' || keyword.kind !== 'keyword' || !keyword.value.startsWith('obj')) return null
    lexer.pos = keyword.start + 3 // allows `1 0 obj` to run straight into the value

    let value: PdfValue = parseValue(lexer) ?? {
      type: 'null',
      span: { source: this.file.id, start: lexer.pos, end: lexer.pos },
    }
    const next = lexer.peek()
    if (value.type === 'dict' && next.kind === 'keyword' && next.value.startsWith('stream')) {
      lexer.pos = next.start + 'stream'.length
      value = this.#readStream(lexer, value, first.value)
    }
    const end = lexer.peek()
    if (end.kind === 'keyword' && end.value.startsWith('endobj')) lexer.pos = end.start + 'endobj'.length
    const span: Span = { source: this.file.id, start: first.start, end: lexer.pos }
    return { num: first.value, gen: gen.value, revision, span, value, container: null }
  }

  #readStream(lexer: Lexer, dict: PdfDict, num: number): PdfStream {
    const { bytes } = this.file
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

  /** Reads an object stored inside an object stream (PDF 1.5). */
  #readCompressed(entry: XrefEntry & { type: 'compressed' }): IndirectObject | null {
    const revision = this.#revisionOf(entry)
    const stream = this.object(entry.stream, revision)
    const decoded = stream && this.decodeObject(stream)
    if (!decoded) return null
    const contents = this.objectStreamIndex(stream)
    // The index in the xref is a hint. The stream's own list of numbers decides.
    const index = contents[entry.index]?.num === entry.num
      ? entry.index
      : contents.findIndex((candidate) => candidate.num === entry.num)
    if (index < 0) return null

    const value = parseValue(new Lexer(decoded.source, contents[index].start))
    if (!value) return null
    return { num: entry.num, gen: 0, revision, span: value.span, value, container: { stream: entry.stream, index } }
  }

  /** The objects in an object stream: pairs of `number offset`, then the values from `/First`. */
  objectStreamIndex(stream: IndirectObject): { num: number; start: number }[] {
    const cached = this.#objectStreams.get(stream)
    if (cached) return cached
    const contents: { num: number; start: number }[] = []
    const decoded = this.decodeObject(stream)
    if (decoded && stream.value.type === 'stream') {
      const first = this.number(stream.value.dict, 'First') ?? 0
      const count = this.number(stream.value.dict, 'N') ?? 0
      const lexer = new Lexer(decoded.source, 0, first)
      for (let i = 0; i < count; i++) {
        const num = lexer.next()
        const offset = lexer.next()
        if (num.kind !== 'number' || offset.kind !== 'number') break
        contents.push({ num: num.value, start: first + offset.value })
      }
    }
    this.#objectStreams.set(stream, contents)
    return contents
  }

  // ── Reading values ───────────────────────────────────────────────────────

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

  // ── Decoding streams ─────────────────────────────────────────────────────

  /** The decoded bytes of a stream object. */
  decode(num: number, revision = Infinity): DecodedStream | null {
    const object = this.object(num, revision)
    return object && this.decodeObject(object)
  }

  decodeObject(object: IndirectObject): DecodedStream | null {
    if (object.value.type !== 'stream') return null
    const cached = this.#streams.get(object)
    if (cached) return cached

    const { data, dict } = object.value
    const filters = this.filters(dict)
    const result = decode(this.file.bytes.subarray(data.start, data.end), filters)
    if (result.error) {
      this.problems.push({
        code: result.error === 'too-large' ? 'stream-too-large' : 'stream-damaged',
        num: object.num,
      })
    }
    const id: DecodedId = { kind: 'decoded', obj: object.num, gen: object.gen, revision: object.revision }
    const decoded: DecodedStream = {
      source: { id, bytes: result.bytes },
      isRaw: filters.length === 0,
      stoppedAt: result.stoppedAt,
    }
    this.#streams.set(object, decoded)
    return decoded
  }

  /** A stream's filters with their parameters. Inline images use the short keys. */
  filters(dict: PdfDict): FilterSpec[] {
    const list = (key: string, short: string) => {
      const value = this.get(dict, key) ?? this.get(dict, short)
      return value?.type === 'array' ? value.items.map((item) => this.resolve(item)) : [value]
    }
    const params = list('DecodeParms', 'DP')
    return list('Filter', 'F').flatMap((filter, i) => {
      if (filter?.type !== 'name') return []
      const own = params[i]?.type === 'dict' ? params[i] : null
      const param = (key: string, missing: number) => (own && this.number(own, key)) ?? missing
      return [{
        name: filter.value,
        earlyChange: param('EarlyChange', 1),
        predictor: param('Predictor', 1),
        colors: param('Colors', 1),
        bitsPerComponent: param('BitsPerComponent', 8),
        columns: param('Columns', 1),
      }]
    })
  }

  // ── Xref sections and revisions ──────────────────────────────────────────

  /** Follows `/Prev` from the newest section to the oldest. */
  #readSections(start: number) {
    const seen = new Set<number>()
    let offset: number | null = start
    while (offset !== null && !seen.has(offset)) {
      seen.add(offset)
      const section: XrefSection | null = readXrefTable(this.file, offset) ?? this.#readXrefStream(offset)
      if (!section) {
        if (this.sections.length === 0) this.problems.push({ code: 'bad-startxref' })
        else this.problems.push({ code: 'no-xref' })
        return
      }
      this.sections.push(section)

      // A hybrid file lists its compressed objects in an extra xref stream, for newer readers.
      const hybrid = this.number(section.trailer, 'XRefStm')
      if (section.kind === 'table' && hybrid !== null && !seen.has(hybrid)) {
        seen.add(hybrid)
        const extra = this.#readXrefStream(hybrid)
        if (extra) {
          for (const num of extra.entries.keys()) {
            if (section.entries.get(num)?.type === 'free') section.entries.delete(num)
          }
          this.sections.push({ ...extra, isHybrid: true })
        }
      }
      offset = this.number(section.trailer, 'Prev')
    }
  }

  #readXrefStream(offset: number): XrefSection | null {
    const object = this.#readObjectAt(offset, null, 1)
    if (object?.value.type !== 'stream' || !isXrefStream(object.value.dict)) return null
    const { dict } = object.value
    const decoded = this.decodeObject(object)
    const widths = this.numbers(dict, 'W')
    if (!decoded || widths?.length !== 3) return null
    const ranges = xrefStreamRanges(this.numbers(dict, 'Index'), this.number(dict, 'Size') ?? 0)
    return {
      kind: 'stream',
      revision: 1,
      span: object.span,
      entries: readXrefStreamRows(decoded.source, widths, ranges),
      trailer: dict,
      object,
    }
  }

  /** Each `/Prev` step is an older revision, except for the two halves of a linearized file. */
  #numberRevisions() {
    let revision = 0
    for (let i = this.sections.length - 1; i >= 0; i--) {
      const section = this.sections[i]
      const older = this.sections[i + 1]
      const isSecondHalf = this.isLinearized && revision === 1 && i === this.sections.findLastIndex((s) => !s.isHybrid) - 1
      if (!older || !(older.isHybrid || isSecondHalf) || revision === 0) revision++
      section.revision = revision
      if (section.object) {
        // The section was decoded before its revision was known, and its rows share this id.
        section.object.revision = revision
        this.#streams.get(section.object)!.source.id.revision = revision
      }
    }
  }

  #indexEntries() {
    for (const { entries } of this.sections) {
      for (const [num, entry] of entries) {
        if (!this.#entries.has(num)) this.#entries.set(num, entry)
      }
    }
  }

  // ── Rebuilding a broken xref ─────────────────────────────────────────────

  /** Checks that the catalog can be read and that every row points at the object it names. */
  #isXrefUsable(): boolean {
    const root = this.trailer?.entries.get('Root')?.value
    if (root?.type !== 'ref' || this.resolve(root)?.type !== 'dict') return false
    let isUsable = true
    for (const entry of this.#entries.values()) {
      if (entry.type !== 'offset' || this.#isObjectAt(entry)) continue
      // Some writers mark unused objects with offset 0 instead of `f`.
      if (entry.offset === 0) continue
      this.problems.push({ code: 'wrong-row', num: entry.num })
      isUsable = false
    }
    return isUsable
  }

  #isObjectAt({ num, offset }: XrefEntry & { type: 'offset' }): boolean {
    const lexer = new Lexer(this.file, offset, offset + 64)
    const first = lexer.next()
    const gen = lexer.next()
    const keyword = lexer.next()
    return (
      first.kind === 'number' && first.value === num && gen.kind === 'number' &&
      keyword.kind === 'keyword' && keyword.value.startsWith('obj')
    )
  }

  /** Finds every object by scanning the file, and replaces the xref with what was found. */
  #rebuild() {
    const found = scanObjects(this.file)
    if (found.size === 0) {
      this.problems.push({ code: 'no-xref' })
      return
    }
    const declared = this.sections.splice(0)
    if (declared.length === 0) {
      const table = findLastXrefTable(this.file)
      if (table) {
        declared.push(table)
        for (const entry of table.entries.values()) {
          if (entry.type === 'offset' && !this.#isObjectAt(entry)) this.problems.push({ code: 'wrong-row', num: entry.num })
        }
      }
    }
    this.declaredSections.push(...declared)

    // Rows that were right are still part of the chain from an object to the file.
    for (const { entries } of declared.toReversed()) {
      for (const [num, entry] of entries) {
        const actual = found.get(num)
        if (actual?.type === 'offset' && entry.type === 'offset' && entry.offset === actual.offset) actual.row = entry.row
      }
    }

    this.#entries.clear()
    this.#objects.clear()
    for (const [num, entry] of found) this.#entries.set(num, entry)
    this.#addCompressedObjects(found)
    const trailer = scanTrailer(this.file) ?? declared.find(({ trailer }) => trailer.entries.has('Root'))?.trailer ?? this.#findTrailer()
    const span: Span = { source: this.file.id, start: 0, end: 0 }
    this.sections.push({
      kind: 'reconstructed',
      revision: 1,
      span,
      entries: this.#entries,
      trailer: trailer ?? { type: 'dict', entries: new Map(), span },
    })
    this.problems.push({ code: 'reconstructed' })
  }

  /** Adds the contents of object streams, unless a newer version stands on its own. */
  #addCompressedObjects(found: Map<number, XrefEntry>) {
    if (indexOf(this.file.bytes, '/ObjStm') < 0) return
    for (const { num: stream } of found.values()) {
      const object = this.object(stream)
      if (object?.value.type !== 'stream' || this.name(object.value.dict, 'Type') !== 'ObjStm') continue
      this.objectStreamIndex(object).forEach(({ num }, index) => {
        if (!found.has(num)) this.#entries.set(num, { type: 'compressed', num, gen: 0, stream, index, row: null })
      })
    }
  }

  /** Without a trailer, uses an xref stream's dictionary, or makes one that points at the catalog. */
  #findTrailer(): PdfDict | null {
    let catalog: IndirectObject | null = null
    for (const num of this.#entries.keys()) {
      const object = this.object(num)
      if (object?.value.type === 'stream' && isXrefStream(object.value.dict) && object.value.dict.entries.has('Root')) {
        return object.value.dict
      }
      if (object?.value.type === 'dict' && this.name(object.value, 'Type') === 'Catalog') catalog = object
    }
    if (!catalog) return null
    const { span } = catalog
    const root: PdfValue = { type: 'ref', num: catalog.num, gen: catalog.gen, span }
    return { type: 'dict', entries: new Map([['Root', { key: { type: 'name', value: 'Root', span }, value: root }]]), span }
  }

  /** A linearized file says so in its first object. */
  #hasLinearizationDict(): boolean {
    const first = indexOf(this.file.bytes, ' obj', 0, 1024)
    if (first < 0) return false
    const value = parseValue(new Lexer(this.file, first + 4, first + 1024))
    return value?.type === 'dict' && value.entries.has('Linearized')
  }
}
