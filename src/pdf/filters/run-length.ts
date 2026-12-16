import type { Output } from './output.ts'

/** A length byte, then either that many literal bytes or one byte to repeat. 128 ends the data. */
export function runLength(input: Uint8Array, output: Output) {
  let i = 0
  while (i < input.length) {
    const length = input[i++]
    if (length === 128) return
    if (length < 128) {
      output.append(input.subarray(i, i + length + 1))
      i += length + 1
    } else if (i < input.length) {
      output.fill(input[i++], 257 - length)
    }
  }
}
