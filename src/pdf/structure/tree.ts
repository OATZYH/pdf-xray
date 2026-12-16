import { latin1 } from '../syntax/lexer.ts'
import type { PdfString, PdfValue } from '../syntax/objects.ts'
import type { Span } from '../syntax/span.ts'
import type { IndirectObject, PdfStructure } from './document.ts'
import type { Page } from './pages.ts'
import type { XrefEntry, XrefSection } from './xref.ts'

export type TreeNode = {
  id: number
  label: string
  detail?: string
  /** The bytes the node stands for. */
  span: Span | null
  hasChildren: boolean
  tag?: 'free' | 'added' | 'redefined' | 'superseded' | 'wrong' | 'linearized' | 'reconstructed'
}

type Draft = Omit<TreeNode, 'id' | 'hasChildren'> & { children?: () => Draft[] }

/** Long lists are split into groups of this size, so no level is too long to show. */
const GROUP = 100
const PREVIEW_LENGTH = 60

/** The file as a tree: revisions, xref sections, pages and objects. Levels are built when opened. */
export class FileTree {
  #doc: PdfStructure
  #pages: Page[]
  #children: (() => Draft[])[] = []

  constructor(doc: PdfStructure, pages: Page[]) {
    this.#doc = doc
    this.#pages = pages
  }

  /** The children of a node, or the top level for null. */
  children(id: number | null): TreeNode[] {
    const drafts = id === null ? this.#top() : (this.#children[id]?.() ?? [])
    return drafts.map(({ children, ...node }) => {
      this.#children.push(children ?? (() => []))
      return { ...node, id: this.#children.length - 1, hasChildren: children !== undefined }
    })
  }

  #top(): Draft[] {
    const { header, startXref, trailer } = this.#doc
    const root = trailer?.entries.get('Root')?.value
    return [
      ...(header ? [{ label: 'Header', detail: `%PDF-${header.version}`, span: header.span }] : []),
      ...(root ? [{ ...this.#value('Catalog', root), label: 'Catalog' }] : []),
      {
        label: 'Pages',
        detail: String(this.#pages.length),
        span: null,
        children: () =>
          grouped(this.#pages, (page, i) => this.#object(`Page ${i + 1}`, this.#doc.object(page.num))),
      },
      ...this.#revisions(),
      ...(startXref ? [{ label: 'startxref', detail: String(startXref.offset), span: startXref.span }] : []),
    ]
  }

  #revisions(): Draft[] {
    const { sections, declaredSections, isLinearized } = this.#doc
    const numbers = [...new Set(sections.map((section) => section.revision))]
    const isRebuilt = declaredSections.length > 0 || sections[0]?.kind === 'reconstructed'
    return [
      ...numbers.map((revision): Draft => {
        const own = sections.filter((section) => section.revision === revision)
        const count = own.reduce((total, section) => total + section.entries.size, 0)
        return {
          label: `Revision ${revision}`,
          detail: `${count} entries`,
          span: null,
          tag: isRebuilt ? 'reconstructed' : isLinearized && revision === 1 ? 'linearized' : undefined,
          children: () => own.map((section) => this.#section(section)),
        }
      }),
      // The file's own table, when it was too damaged to use.
      ...declaredSections.map((section) => this.#section(section)),
    ]
  }

  #section(section: XrefSection): Draft {
    const { kind, object, span, trailer } = section
    const entries = [...section.entries.values()].sort((a, b) => a.num - b.num)
    const label = { table: 'xref table', stream: `xref stream obj ${object?.num}`, reconstructed: 'rebuilt xref' }[kind]
    return {
      label: section.isHybrid ? `${label} (XRefStm)` : label,
      detail: kind === 'reconstructed' ? undefined : `byte ${span.start}`,
      span: kind === 'reconstructed' ? null : span,
      children: () => [
        this.#value('trailer', trailer),
        ...grouped(entries, (entry) => this.#entry(entry, section)),
      ],
    }
  }

  #entry(entry: XrefEntry, section: XrefSection): Draft {
    const label = `${entry.num} ${entry.gen}`
    if (entry.type === 'free') return { label, detail: 'free', span: entry.row, tag: 'free' }
    const object = this.#doc.read(entry)
    return {
      label,
      detail: entry.type === 'offset' ? `byte ${entry.offset}` : `ObjStm ${entry.stream} [${entry.index}]`,
      span: entry.row ?? object?.span ?? null,
      tag: this.#tag(entry, section, object),
      children: object ? () => [this.#object('object', object)] : undefined,
    }
  }

  /** How an entry relates to the same object in other revisions. */
  #tag(entry: XrefEntry, section: XrefSection, object: IndirectObject | null): TreeNode['tag'] {
    if (!object) return 'wrong'
    const { sections } = this.#doc
    const at = sections.indexOf(section)
    if (at < 0) return undefined
    const isIn = (other: XrefSection) => other.revision !== section.revision && other.entries.has(entry.num)
    if (sections.slice(0, at).some(isIn)) return 'superseded'
    if (sections.slice(at + 1).some((other) => isIn(other) && other.entries.get(entry.num)?.type !== 'free')) return 'redefined'
    return section.revision > 1 ? 'added' : undefined
  }

  #object(label: string, object: IndirectObject | null): Draft {
    if (!object) return { label, detail: 'missing', span: null, tag: 'wrong' }
    const { value } = object
    return { ...this.#value(label, value), detail: `obj ${object.num} · ${this.#summary(value)}`, span: object.span }
  }

  #value(label: string, value: PdfValue, keySpan?: Span): Draft {
    const span = keySpan ? { ...keySpan, end: value.span.end } : value.span
    const detail = this.#summary(value)
    switch (value.type) {
      case 'ref': {
        const object = this.#doc.object(value.num)
        return { label, detail, span, children: object ? () => this.#childrenOf(object.value) : undefined }
      }
      case 'dict': case 'array': case 'stream':
        return { label, detail, span, children: () => this.#childrenOf(value) }
      default:
        return { label, detail, span }
    }
  }

  #childrenOf(value: PdfValue): Draft[] {
    switch (value.type) {
      case 'dict':
        return [...value.entries.values()].map(({ key, value: child }) => this.#value(`/${key.value}`, child, key.span))
      case 'array':
        return grouped(value.items, (item, i) => this.#value(`[${i}]`, item))
      case 'stream':
        return [
          ...this.#childrenOf(value.dict),
          { label: 'stream', detail: `${value.data.end - value.data.start} bytes`, span: value.data },
        ]
      default:
        return [this.#value('value', value)]
    }
  }

  #summary(value: PdfValue): string {
    switch (value.type) {
      case 'null': return 'null'
      case 'boolean': case 'number': return String(value.value)
      case 'name': return `/${value.value}`
      case 'string': return `(${textOf(value)})`
      case 'ref': {
        const target = this.#doc.object(value.num)?.value
        return `${value.num} ${value.gen} R${target ? ` → ${this.#summaryOfTarget(target)}` : ''}`
      }
      case 'array': return `[${value.items.length}]`
      case 'dict': return this.#typeOf(value) ?? `<< ${value.entries.size} >>`
      case 'stream': return this.#typeOf(value.dict) ?? 'stream'
    }
  }

  #summaryOfTarget(value: PdfValue): string {
    return value.type === 'ref' ? `${value.num} ${value.gen} R` : this.#summary(value)
  }

  #typeOf(dict: PdfValue & { type: 'dict' }): string | null {
    const names = ['Type', 'Subtype'].flatMap((key) => this.#doc.name(dict, key) ?? [])
    return names.length > 0 ? names.map((name) => `/${name}`).join(' ') : null
  }
}

/** Splits a long list into groups labelled by position, such as `100 – 199`. */
function grouped<T>(items: T[], draft: (item: T, index: number) => Draft): Draft[] {
  if (items.length <= GROUP) return items.map(draft)
  // Groups of groups, so a list of any length stays short at every level.
  const size = GROUP ** Math.ceil(Math.log(items.length) / Math.log(GROUP) - 1)
  const build = (from: number, to: number, step: number): Draft[] => {
    if (step < GROUP) return items.slice(from, to).map((item, i) => draft(item, from + i))
    const groups: Draft[] = []
    for (let start = from; start < to; start += step) {
      const end = Math.min(start + step, to)
      groups.push({ label: `${start} – ${end - 1}`, span: null, children: () => build(start, end, step / GROUP) })
    }
    return groups
  }
  return build(0, items.length, size)
}

function textOf({ value: { bytes } }: PdfString): string {
  const isUtf16 = bytes[0] === 0xfe && bytes[1] === 0xff
  let text = ''
  if (isUtf16) {
    for (let i = 2; i + 1 < bytes.length; i += 2) text += String.fromCharCode(bytes[i] * 256 + bytes[i + 1])
  } else text = latin1(bytes, 0, Math.min(bytes.length, PREVIEW_LENGTH + 1))
  return text.length > PREVIEW_LENGTH ? `${text.slice(0, PREVIEW_LENGTH)}…` : text
}
