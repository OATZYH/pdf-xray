import { loadFont, type Font } from '../fonts/font.ts'
import type { PdfStructure } from '../structure/document.ts'
import type { Page } from '../structure/pages.ts'
import type { PdfDict, PdfString, PdfValue } from '../syntax/objects.ts'
import type { Source, Span } from '../syntax/span.ts'
import { apply, IDENTITY, multiply, rectangle, type Matrix } from './geometry.ts'
import type { Item } from './item.ts'
import { readStatements, type Statement } from './statements.ts'

type LoadedFont = { font: Font; obj: number | null }

/** The graphics state that `q` saves and `Q` restores. */
type State = {
  ctm: Matrix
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

/** Runs a page's content streams without drawing, and records where each glyph lands. */
export function interpretPage(doc: PdfStructure, page: Page): Item[] {
  const interpreter = new Interpreter(doc)
  const sources = page.contents.flatMap((num) => doc.decode(num)?.source ?? [])
  interpreter.run(sources, page.resources)
  return interpreter.items
}

class Interpreter {
  readonly items: Item[] = []
  #doc: PdfStructure
  #fonts = new Map<PdfDict, Font>()
  #state: State = {
    ctm: IDENTITY, font: null, fontSize: 0, charSpacing: 0, wordSpacing: 0,
    scale: 1, leading: 0, rise: 0, renderMode: 0,
  }
  #stack: State[] = []
  #textMatrix: Matrix = IDENTITY
  #lineMatrix: Matrix = IDENTITY

  constructor(doc: PdfStructure) {
    this.#doc = doc
  }

  run(sources: Source[], resources: PdfDict | null) {
    for (const statement of readStatements(sources)) this.#execute(statement, resources)
  }

  #execute(statement: Statement, resources: PdfDict | null) {
    const state = this.#state
    const { operands } = statement
    const n = operands.map((value) => (value.type === 'number' ? value.value : 0))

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

      case 'BT':
        this.#textMatrix = this.#lineMatrix = IDENTITY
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

  #moveLine(x: number, y: number) {
    this.#textMatrix = this.#lineMatrix = multiply([1, 0, 0, 1, x, y], this.#lineMatrix)
  }

  #loadFont(name: string, resources: PdfDict | null): LoadedFont | null {
    const fonts = resources && this.#doc.dict(resources, 'Font')
    const value = fonts?.entries.get(name)?.value
    const dict = this.#doc.resolve(value)
    if (dict?.type !== 'dict') return null
    let font = this.#fonts.get(dict)
    if (!font) this.#fonts.set(dict, (font = loadFont(this.#doc, dict)))
    return { font, obj: value?.type === 'ref' ? value.num : null }
  }

  /** Shows strings, and applies the position adjustments found between them in a `TJ` array. */
  #show(values: PdfValue[], statement: Statement) {
    for (const value of values) {
      if (value.type === 'string') this.#showString(value, statement)
      else if (value.type === 'number') {
        this.#advance((-value.value / 1000) * this.#state.fontSize * this.#state.scale)
      }
    }
  }

  #advance(x: number) {
    this.#textMatrix = multiply([1, 0, 0, 1, x, 0], this.#textMatrix)
  }

  #showString(string: PdfString, statement: Statement) {
    const state = this.#state
    if (!state.font) return
    const { font, obj } = state.font

    for (const char of font.decode(string.value.bytes)) {
      // Font size, scaling and rise, then the text matrix, then the page's matrix.
      const toPage = multiply(
        multiply([state.fontSize * state.scale, 0, 0, state.fontSize, 0, state.rise], this.#textMatrix),
        state.ctm,
      )
      const bytes: Span = {
        source: string.span.source,
        start: string.value.starts[char.start],
        end: string.value.ends[char.end - 1],
      }
      this.items.push({
        id: this.items.length,
        kind: 'glyph',
        op: statement.op,
        quad: rectangle(toPage, 0, font.descent, char.advance, font.ascent),
        spans: [bytes, statement.opSpan],
        statement: statement.spans,
        confidence: font.isExact ? 'exact' : 'approximate',
        obj,
        glyph: {
          text: char.text,
          code: char.code,
          codeBytes: char.end - char.start,
          name: char.name,
          font: font.name,
          origin: apply(toPage, 0, 0),
          end: apply(toPage, char.advance, 0),
        },
      })
      // Word spacing applies to the one-byte code 32 only.
      const isSpace = char.code === 32 && char.end - char.start === 1
      const spacing = state.charSpacing + (isSpace ? state.wordSpacing : 0)
      this.#advance((char.advance * state.fontSize + spacing) * state.scale)
    }
  }
}
