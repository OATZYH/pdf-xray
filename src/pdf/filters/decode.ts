import { ascii85, asciiHex } from './ascii.ts'
import { flate } from './flate.ts'
import { lzw } from './lzw.ts'
import { Output, TooLargeError } from './output.ts'
import { type PredictorParams, undoPredictor } from './predictor.ts'
import { runLength } from './run-length.ts'

export type FilterSpec = { name: string; earlyChange: number } & PredictorParams

export type Decoded = {
  bytes: Uint8Array
  /** The image filter that decoding stopped at. Image data is never decoded (ADR-002). */
  stoppedAt?: string
  /** Set when decoding failed. `bytes` then holds whatever was recovered. */
  error?: 'damaged' | 'too-large'
}

/** The most one stream may decode to. */
export const MAX_DECODED_BYTES = 128 * 1024 * 1024

/** Applies a stream's filters in order. Inline images may use the short names. */
export function decode(input: Uint8Array, filters: FilterSpec[]): Decoded {
  let bytes = input
  for (const filter of filters) {
    const output = new Output(MAX_DECODED_BYTES)
    try {
      switch (filter.name) {
        case 'FlateDecode': case 'Fl': flate(bytes, output); break
        case 'LZWDecode': case 'LZW': lzw(bytes, output, filter.earlyChange); break
        case 'ASCII85Decode': case 'A85': ascii85(bytes, output); break
        case 'ASCIIHexDecode': case 'AHx': asciiHex(bytes, output); break
        case 'RunLengthDecode': case 'RL': runLength(bytes, output); break
        case 'Crypt': output.append(bytes); break
        default: return { bytes, stoppedAt: filter.name }
      }
    } catch (error) {
      return {
        bytes: undoPredictor(output.result(), filter),
        error: error instanceof TooLargeError ? 'too-large' : 'damaged',
      }
    }
    bytes = undoPredictor(output.result(), filter)
  }
  return { bytes }
}
