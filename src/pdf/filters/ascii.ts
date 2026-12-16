import { hexValue, isWhitespace } from '../syntax/lexer.ts'
import type { Output } from './output.ts'

/** Two hex digits per byte, ending at `>`. */
export function asciiHex(input: Uint8Array, output: Output) {
  let high = -1
  for (const byte of input) {
    if (byte === 0x3e) break
    const digit = hexValue(byte)
    if (digit < 0) continue
    if (high < 0) high = digit
    else {
      output.push(high * 16 + digit)
      high = -1
    }
  }
  if (high >= 0) output.push(high * 16)
}

/** Five characters hold four bytes in base 85. `z` is four zero bytes and `~>` ends the data. */
export function ascii85(input: Uint8Array, output: Output) {
  let group: number[] = []
  const write = (digits: number[], count: number) => {
    const value = digits.reduce((total, digit) => total * 85 + digit, 0)
    for (let i = 0; i < count; i++) output.push(Math.floor(value / 256 ** (3 - i)) & 0xff)
  }
  // Some encoders add the `<~` marker that PDF leaves out.
  const start = input[0] === 0x3c && input[1] === 0x7e ? 2 : 0

  for (let i = start; i < input.length; i++) {
    const byte = input[i]
    if (byte === 0x7e) break
    if (isWhitespace(byte)) continue
    if (byte === 0x7a && group.length === 0) {
      output.fill(0, 4)
      continue
    }
    if (byte < 0x21 || byte > 0x75) throw new Error(`Invalid ASCII85 byte ${byte}`)
    group.push(byte - 0x21)
    if (group.length === 5) {
      write(group, 4)
      group = []
    }
  }
  // A short last group of n characters holds n − 1 bytes.
  if (group.length > 1) write([...group, 84, 84, 84, 84].slice(0, 5), group.length - 1)
}
