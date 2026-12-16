import { Inflate, Unzlib } from 'fflate'
import type { Output } from './output.ts'

const CHUNK = 16 * 1024

/** Inflates in chunks, so whatever came out before an error is kept and the limit applies early. */
export function flate(input: Uint8Array, output: Output) {
  const before = output.length
  try {
    pushAll(new Unzlib((chunk) => output.append(chunk)), input)
  } catch (error) {
    // A damaged zlib header stops everything, but the data after it is often fine.
    const isHeaderError = output.length === before && error instanceof Error && /zlib/.test(error.message)
    if (!isHeaderError) throw error
    pushAll(new Inflate((chunk) => output.append(chunk)), input.subarray(2))
  }
}

function pushAll(stream: Unzlib | Inflate, input: Uint8Array) {
  for (let i = 0; i < input.length; i += CHUNK) {
    stream.push(input.subarray(i, i + CHUNK), i + CHUNK >= input.length)
  }
}
