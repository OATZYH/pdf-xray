import type { Output } from './output.ts'

const CLEAR = 256
const END = 257

/**
 * Variable-width codes of 9 to 12 bits, most significant bit first.
 * With `earlyChange` 1, the default, codes widen one entry sooner than they need to.
 */
export function lzw(input: Uint8Array, output: Output, earlyChange: number) {
  let table: Uint8Array[] = []
  const reset = () => {
    table = Array.from({ length: 258 }, (_, i) => (i < 256 ? Uint8Array.of(i) : new Uint8Array()))
  }
  reset()
  let previous: Uint8Array | null = null
  let width = 9
  let buffer = 0
  let bits = 0

  for (const byte of input) {
    buffer = (buffer << 8) | byte
    bits += 8
    if (bits < width) continue
    bits -= width
    const code = (buffer >>> bits) & ((1 << width) - 1)
    buffer &= (1 << bits) - 1

    if (code === END) return
    if (code === CLEAR) {
      reset()
      previous = null
      width = 9
      continue
    }

    let entry: Uint8Array
    if (code < table.length) entry = table[code]
    else if (code === table.length && previous) entry = concat(previous, previous[0]) // a code used as it is defined
    else throw new Error(`Invalid LZW code ${code}`)

    output.append(entry)
    if (previous && table.length < 4096) table.push(concat(previous, entry[0]))
    previous = entry
    const size = table.length + earlyChange
    width = size >= 2048 ? 12 : size >= 1024 ? 11 : size >= 512 ? 10 : 9
  }
}

function concat(bytes: Uint8Array, last: number): Uint8Array {
  const joined = new Uint8Array(bytes.length + 1)
  joined.set(bytes)
  joined[bytes.length] = last
  return joined
}
