import { loadFont, type Font } from '../fonts/font.ts'
import type { PdfStructure } from '../structure/document.ts'
import { type Box, intersect, type Page } from '../structure/pages.ts'
import type { PdfDict, PdfString, PdfValue } from '../syntax/objects.ts'
import type { Source, Span } from '../syntax/span.ts'
import { apply, boundingBox, IDENTITY, multiply, rectangle, type Matrix, type Quad } from './geometry.ts'
import type { Item, NewItem, Via } from './item.ts'
import { PathBuilder } from './path.ts'
import { join, readStatements, type Statement } from './statements.ts'

type LoadedFont = { font: Font; obj: number | null }

/** The graphics state that `q` saves and `Q` restores. */
type State = {
  ctm: Matrix
  clip: Box
  lineWidth: number
  font: LoadedFont | null
  fontSize: number
  charSpacing: number
  wordSpacing: number
  /** Horizontal scaling as a factor: `100 Tz` is 1. */
  scale: number
  leading: number
  rise: number
  renderMode: number
}

/** Stops a form that multiplies itself, or a damaged page, from filling memory. */
const MAX_ITEMS = 300_000
const MAX_FORM_DEPTH = 24

export type Interpreted = {
  items: Item[]
  /** Every stream that was run: the page's own, then the forms it uses. */
  sources: Source[]
}

/** Runs a page's content streams without drawing, and records where each item lands. */
export function interpretPage(doc: PdfStructure, page: Page): Interpreted {
  const interpreter = new Interpreter(doc, page.cropBox)
  const sources = page.contents.flatMap((num) => doc.decode(num)?.source ?? [])
  interpreter.run(sources, page.resources)
  return { items: interpreter.items, sources: [...interpreter.sources] }
}

class Interpreter {
  readonly items: Item[] = []
  readonly sources = new Set<Source>()
  #doc: PdfStructure
  #fonts = new Map<PdfDict, Font>()
  #state: State
  #initialState: Omit<State, 'clip'> = {
    ctm: IDENTITY, lineWidth: 1, font: null, fontSize: 0, charSpacing: 0, wordSpacing: 0,
    scale: 1, leading: 0, rise: 0, renderMode: 0,
  }
  #stack: State[] = []
  #textMatrix: Matrix = IDENTITY
  #lineMatrix: Matrix = IDENTITY
  #isPositionGuessed = false
  #path = new PathBuilder()
  #clipsNext = false
  #via: Via[] = []

  constructor(doc: PdfStructure, pageBox: Box) {
    this.#doc = doc
    this.#state = { ...this.#initialState, clip: pageBox }
  }

  run(sources: Source[], resources: PdfDict | null) {
    for (const source of sources) this.sources.add(source)
    for (const statement of readStatements(sources)) {
      if (this.items.length >= MAX_ITEMS) return
      this.#execute(statement, resources)
    }
  }

  #execute(statement: Statement, resources: PdfDict | null) {
    const state = this.#state
    const { operands } = statement
    const n = operands.map((value) => (value.type === 'number' ? value.value : 0))

    if (this.#path.build(statement.op, n)) {
      this.#path.spans.push(...statement.spans)
      return
    }

    switch (statement.op) {
      case 'q':
        this.#stack.push({ ...state })
        break
      case 'Q':
        this.#state = this.#stack.pop() ?? state
        break
      case 'cm':
        if (n.length === 6) state.ctm = multiply(n as Matrix, state.ctm)
        break
      case 'w':
        state.lineWidth = n[0] ?? 1
        break
      case 'gs':
        this.#applyGraphicsState(operands[0], resources)
        break

      case 'W': case 'W*':
        // Clipping takes effect after the next painting operator.
        this.#clipsNext = true
        this.#path.spans.push(...statement.spans)
        break
      case 'S': case 's': case 'f': case 'F': case 'f*':
      case 'B': case 'B*': case 'b': case 'b*': case 'n':
        this.#paintPath(statement)
        break
      case 'sh':
        this.#paintShading(statement, resources)
        break
      case 'Do':
        this.#paintXObject(statement, resources)
        break
      case 'BI':
        if (operands[0].type === 'dict') this.#paintInlineImage(operands[0], statement)
        break

      case 'BT':
        this.#textMatrix = this.#lineMatrix = IDENTITY
        this.#isPositionGuessed = false
        break
      case 'Tc': state.charSpacing = n[0] ?? 0; break
      case 'Tw': state.wordSpacing = n[0] ?? 0; break
      case 'Tz': state.scale = (n[0] ?? 100) / 100; break
      case 'TL': state.leading = n[0] ?? 0; break
      case 'Ts': state.rise = n[0] ?? 0; break
      case 'Tr': state.renderMode = n[0] ?? 0; break
      case 'Tf':
        if (operands[0]?.type === 'name') state.font = this.#loadFont(operands[0].value, resources)
        state.fontSize = n[1] ?? 0
        break

      case 'Td':
        this.#moveLine(n[0] ?? 0, n[1] ?? 0)
        break
      case 'TD':
        state.leading = -(n[1] ?? 0)
        this.#moveLine(n[0] ?? 0, n[1] ?? 0)
        break
      case 'Tm':
        if (n.length === 6) this.#textMatrix = this.#lineMatrix = n as Matrix
        this.#isPositionGuessed = false
        break
      case 'T*':
        this.#moveLine(0, -state.leading)
        break

      case 'Tj':
        this.#show(operands.slice(-1), statement)
        break
      case 'TJ':
        this.#show(operands[0]?.type === 'array' ? operands[0].items : [], statement)
        break
      case "'":
        this.#moveLine(0, -state.leading)
        this.#show(operands.slice(-1), statement)
        break
      case '"':
        state.wordSpacing = n[0] ?? 0
        state.charSpacing = n[1] ?? 0
        this.#moveLine(0, -state.leading)
        this.#show(operands.slice(-1), statement)
        break
    }
  }

  #add(item: NewItem) {
    if (this.items.length >= MAX_ITEMS) return
    this.items.push({ ...item, id: this.items.length, clip: this.#state.clip, via: this.#via })
  }

  #applyGraphicsState(name: PdfValue | undefined, resources: PdfDict | null) {
    const states = resources && this.#doc.dict(resources, 'ExtGState')
    const dict = states && name?.type === 'name' ? this.#doc.dict(states, name.value) : null
    if (!dict) return
    this.#state.lineWidth = this.#doc.number(dict, 'LW') ?? this.#state.lineWidth
    const font = this.#doc.get(dict, 'Font')
    if (font?.type === 'array' && font.items[0]?.type === 'ref') {
      const size = this.#doc.resolve(font.items[1])
      this.#state.font = this.#fontFrom(font.items[0])
      this.#state.fontSize = size?.type === 'number' ? size.value : this.#state.fontSize
    }
  }

  // ── Paths, images and forms ──────────────────────────────────────────────

  /** Ends the current path. One item per painting operator, however many subpaths it has. */
  #paintPath(statement: Statement) {
    const { box, spans } = this.#path
    const { ctm, lineWidth } = this.#state
    const { op } = statement
    const isStroked = 'SsBb'.includes(op[0])

    if (box && op !== 'n') {
      const margin = isStroked ? lineWidth / 2 : 0
      const all = join([...spans, ...statement.spans])
      this.#add({
        kind: 'path',
        op,
        quad: rectangle(ctm, box[0] - margin, box[1] - margin, box[2] + margin, box[3] + margin),
        spans: all,
        statement: all,
        confidence: 'exact',
        obj: null,
        description: pathDescription(op),
      })
    }
    if (this.#clipsNext && box) this.#clipTo(rectangle(ctm, ...box))
    this.#clipsNext = false
    this.#path = new PathBuilder()
  }

  #clipTo(quad: Quad) {
    const [x, y] = this.#state.clip
    this.#state.clip = intersect(this.#state.clip, boundingBox(quad)) ?? [x, y, x, y]
  }

  /** `sh` paints everything inside the clip. */
  #paintShading(statement: Statement, resources: PdfDict | null) {
    const { value, obj } = this.#resource(resources, 'Shading', statement.operands[0])
    const dict = value?.type === 'dict' ? value : value?.type === 'stream' ? value.dict : null
    const [x0, y0, x1, y1] = this.#state.clip
    this.#add({
      kind: 'shading',
      op: 'sh',
      quad: rectangle(IDENTITY, x0, y0, x1, y1),
      spans: statement.spans,
      statement: statement.spans,
      confidence: 'exact',
      obj,
      description: `ShadingType ${(dict && this.#doc.number(dict, 'ShadingType')) ?? '?'}`,
    })
  }

  #paintXObject(statement: Statement, resources: PdfDict | null) {
    const { value, obj } = this.#resource(resources, 'XObject', statement.operands[0])
    if (value?.type !== 'stream' || obj === null) return
    const subtype = this.#doc.name(value.dict, 'Subtype')
    if (subtype === 'Form') {
      this.#runForm(obj, value.dict, resources, { kind: 'form', obj, op: 'Do', spans: statement.spans })
    } else if (subtype === 'Image') this.#paintImage(value.dict, statement, obj)
  }

  #paintInlineImage(dict: PdfDict, statement: Statement) {
    this.#paintImage(dict, statement, null)
  }

  /** An image always fills the unit square, which the matrix places on the page. */
  #paintImage(dict: PdfDict, statement: Statement, obj: number | null) {
    const size = (key: string, short: string) => this.#doc.number(dict, key) ?? this.#doc.number(dict, short) ?? '?'
    const filters = this.#doc.filters(dict).map((filter) => filter.name)
    this.#add({
      kind: 'image',
      op: statement.op,
      quad: rectangle(this.#state.ctm, 0, 0, 1, 1),
      spans: statement.spans,
      statement: statement.spans,
      confidence: 'exact',
      obj,
      description: [`${size('Width', 'W')} × ${size('Height', 'H')} px`, ...filters].join(' · '),
    })
  }

  /** Runs a form XObject's own content stream, then puts everything back as it was. */
  #runForm(obj: number, dict: PdfDict, resources: PdfDict | null, via: Via) {
    const isRunning = this.#via.some((running) => running.obj === obj)
    if (isRunning || this.#via.length >= MAX_FORM_DEPTH) return
    const source = this.#doc.decode(obj)?.source
    if (!source) return

    const saved = {
      state: this.#state, stack: this.#stack, via: this.#via, path: this.#path,
      textMatrix: this.#textMatrix, lineMatrix: this.#lineMatrix,
    }
    const matrix = this.#doc.numbers(dict, 'Matrix')
    this.#state = { ...saved.state }
    this.#stack = []
    this.#via = [...saved.via, via]
    this.#path = new PathBuilder()
    if (matrix?.length === 6) this.#state.ctm = multiply(matrix as Matrix, this.#state.ctm)
    const bbox = this.#doc.numbers(dict, 'BBox')
    if (bbox?.length === 4) this.#clipTo(rectangle(this.#state.ctm, bbox[0], bbox[1], bbox[2], bbox[3]))

    this.run([source], this.#doc.dict(dict, 'Resources') ?? resources)

    this.#state = saved.state
    this.#stack = saved.stack
    this.#via = saved.via
    this.#path = saved.path
    this.#textMatrix = saved.textMatrix
    this.#lineMatrix = saved.lineMatrix
  }

  /** Looks up a named resource, and the object number it has if it is indirect. */
  #resource(resources: PdfDict | null, category: string, name: PdfValue | undefined) {
    const dict = resources && this.#doc.dict(resources, category)
    const value = name?.type === 'name' ? dict?.entries.get(name.value)?.value : undefined
    return { value: this.#doc.resolve(value), obj: value?.type === 'ref' ? value.num : null }
  }

  // ── Text ─────────────────────────────────────────────────────────────────

  #moveLine(x: number, y: number) {
    this.#textMatrix = this.#lineMatrix = multiply([1, 0, 0, 1, x, y], this.#lineMatrix)
    this.#isPositionGuessed = false
  }

  #loadFont(name: string, resources: PdfDict | null): LoadedFont | null {
    const fonts = resources && this.#doc.dict(resources, 'Font')
    const value = fonts?.entries.get(name)?.value
    return value ? this.#fontFrom(value) : null
  }

  #fontFrom(value: PdfValue): LoadedFont | null {
    const dict = this.#doc.resolve(value)
    if (dict?.type !== 'dict') return null
    let font = this.#fonts.get(dict)
    if (!font) this.#fonts.set(dict, (font = loadFont(this.#doc, dict)))
    return { font, obj: value.type === 'ref' ? value.num : null }
  }

  /** Shows strings, and applies the position adjustments found between them in a `TJ` array. */
  #show(values: PdfValue[], statement: Statement) {
    if (this.#state.font?.font.isSplit === false) return this.#showUnsplit(values, statement)
    for (const value of values) {
      if (value.type === 'string') this.#showString(value, statement)
      else if (value.type === 'number') {
        const { fontSize, scale, font } = this.#state
        const distance = (-value.value / 1000) * fontSize
        if (font?.font.isVertical) this.#advance(0, distance)
        else this.#advance(distance * scale, 0)
      }
    }
  }

  #advance(x: number, y: number) {
    this.#textMatrix = multiply([1, 0, 0, 1, x, y], this.#textMatrix)
  }

  #showString(string: PdfString, statement: Statement) {
    const state = this.#state
    if (!state.font) return
    const { font, obj } = state.font

    for (const char of font.decode(string.value.bytes)) {
      const toPage = this.#glyphToPage()
      const [left, bottom] = char.offset ?? [0, 0]
      const bytes: Span = {
        source: string.span.source,
        start: string.value.starts[char.start],
        end: string.value.ends[char.end - 1],
      }
      this.#add({
        kind: 'glyph',
        op: statement.op,
        quad: rectangle(toPage, left, bottom + font.descent, left + char.width, bottom + font.ascent),
        spans: [bytes, statement.opSpan],
        statement: statement.spans,
        confidence: font.isExact && !this.#isPositionGuessed ? 'exact' : 'approximate',
        obj,
        glyph: {
          text: char.text,
          code: char.code,
          codeBytes: char.end - char.start,
          cid: char.cid,
          name: char.name,
          font: font.name,
          origin: apply(toPage, 0, 0),
          end: font.isVertical ? apply(toPage, 0, char.advance) : apply(toPage, char.advance, 0),
        },
      })
      // Word spacing applies to the one-byte code 32 only.
      const isSpace = char.code === 32 && char.end - char.start === 1
      const spacing = state.charSpacing + (isSpace ? state.wordSpacing : 0)
      if (font.isVertical) this.#advance(0, char.advance * state.fontSize + spacing)
      else this.#advance((char.advance * state.fontSize + spacing) * state.scale, 0)
    }
  }

  /** Font size, scaling and rise, then the text matrix, then the page's matrix. */
  #glyphToPage(): Matrix {
    const { fontSize, scale, rise, ctm } = this.#state
    return multiply(multiply([fontSize * scale, 0, 0, fontSize, 0, rise], this.#textMatrix), ctm)
  }

  /**
   * One item for the whole operator, because the font's CMap isn't supported (ADR-007).
   * Its width is a guess, so what follows is approximate until the position is set again.
   */
  #showUnsplit(values: PdfValue[], statement: Statement) {
    const { font, obj } = this.#state.font!
    const strings = values.filter((value) => value.type === 'string')
    // These CMaps are nearly all for CJK text: two bytes and one em per glyph.
    const width = strings.reduce((total, string) => total + string.value.bytes.length, 0) / 2
    const toPage = this.#glyphToPage()
    this.#add({
      kind: 'glyph',
      op: statement.op,
      quad: rectangle(toPage, 0, font.descent, width, font.ascent),
      spans: statement.spans,
      statement: statement.spans,
      confidence: 'operator-only',
      obj,
      glyph: { text: null, name: null, font: font.name, origin: apply(toPage, 0, 0), end: apply(toPage, width, 0) },
    })
    this.#advance(width * this.#state.fontSize * this.#state.scale, 0)
    this.#isPositionGuessed = true
  }
}

function pathDescription(op: string): string {
  const rule = op.endsWith('*') ? ' (even-odd)' : ''
  switch (op[0]) {
    case 'S': case 's': return 'stroke'
    case 'B': case 'b': return `fill and stroke${rule}`
    default: return `fill${rule}`
  }
}
