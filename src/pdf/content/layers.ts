import type { PdfStructure } from '../structure/document.ts'
import type { PdfDict, PdfValue } from '../syntax/objects.ts'

/** Works out which optional content groups (layers) are switched off when the file opens. */
export class Layers {
  #doc: PdfStructure
  #off = new Set<number>()
  #on = new Set<number>()
  #isOffByDefault = false

  constructor(doc: PdfStructure) {
    this.#doc = doc
    const root = doc.resolve(doc.trailer?.entries.get('Root')?.value)
    const properties = root?.type === 'dict' ? doc.dict(root, 'OCProperties') : null
    const config = properties && doc.dict(properties, 'D')
    if (!config) return
    this.#isOffByDefault = doc.name(config, 'BaseState') === 'OFF'
    for (const num of this.#refs(config, 'OFF')) this.#off.add(num)
    for (const num of this.#refs(config, 'ON')) this.#on.add(num)
  }

  /** True when an `/OC` value says its content is hidden. */
  isHidden(value: PdfValue | undefined): boolean {
    const dict = this.#doc.resolve(value)
    if (dict?.type !== 'dict') return false
    if (this.#doc.name(dict, 'Type') !== 'OCMD') return value?.type === 'ref' && this.#isOff(value.num)

    // A membership dictionary combines several groups.
    const groups = this.#refs(dict, 'OCGs')
    if (groups.length === 0) return false
    const isOff = (num: number) => this.#isOff(num)
    switch (this.#doc.name(dict, 'P')) {
      case 'AllOn': return groups.some(isOff)
      case 'AnyOff': return !groups.some(isOff)
      case 'AllOff': return !groups.every(isOff)
      default: return groups.every(isOff)
    }
  }

  #isOff(num: number): boolean {
    return this.#off.has(num) || (this.#isOffByDefault && !this.#on.has(num))
  }

  /** The object numbers in an entry that holds one reference or an array of them. */
  #refs(dict: PdfDict, key: string): number[] {
    const value = dict.entries.get(key)?.value
    if (value?.type === 'ref' && this.#doc.resolve(value)?.type !== 'array') return [value.num]
    const list = this.#doc.resolve(value)
    return list?.type === 'array' ? list.items.flatMap((item) => (item.type === 'ref' ? [item.num] : [])) : []
  }
}
