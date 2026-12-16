export type PredictorParams = { predictor: number; colors: number; bitsPerComponent: number; columns: number }

/** Undoes the prediction applied before Flate or LZW compression. */
export function undoPredictor(input: Uint8Array, params: PredictorParams): Uint8Array {
  if (params.predictor === 2) return undoTiff(input, params)
  if (params.predictor >= 10) return undoPng(input, params)
  return input
}

/** Each row starts with a byte that names its PNG filter. `/Predictor` 10 to 15 all work this way. */
function undoPng(input: Uint8Array, { colors, bitsPerComponent, columns }: PredictorParams): Uint8Array {
  const pixelBytes = Math.max(1, (colors * bitsPerComponent) >> 3)
  const rowBytes = Math.ceil((colors * bitsPerComponent * columns) / 8)
  const rows = Math.ceil(input.length / (rowBytes + 1))
  const output = new Uint8Array(Math.max(0, input.length - rows))

  for (let row = 0; row < rows; row++) {
    const from = row * (rowBytes + 1)
    const to = row * rowBytes
    const filter = input[from]
    const length = Math.min(rowBytes, input.length - from - 1)
    for (let i = 0; i < length; i++) {
      const left = i >= pixelBytes ? output[to + i - pixelBytes] : 0
      const up = row > 0 ? output[to + i - rowBytes] : 0
      const upLeft = row > 0 && i >= pixelBytes ? output[to + i - rowBytes - pixelBytes] : 0
      output[to + i] = input[from + 1 + i] + predict(filter, left, up, upLeft)
    }
  }
  return output
}

function predict(filter: number, left: number, up: number, upLeft: number): number {
  switch (filter) {
    case 1: return left
    case 2: return up
    case 3: return (left + up) >> 1
    case 4: {
      // Paeth: whichever neighbour is closest to left + up − upLeft.
      const estimate = left + up - upLeft
      const toLeft = Math.abs(estimate - left)
      const toUp = Math.abs(estimate - up)
      const toUpLeft = Math.abs(estimate - upLeft)
      if (toLeft <= toUp && toLeft <= toUpLeft) return left
      return toUp <= toUpLeft ? up : upLeft
    }
    default: return 0
  }
}

/** Each sample is stored as the difference from the one before it in the row. */
function undoTiff(input: Uint8Array, { colors, bitsPerComponent, columns }: PredictorParams): Uint8Array {
  const output = input.slice()
  const rowBytes = Math.ceil((colors * bitsPerComponent * columns) / 8)
  for (let row = 0; row < output.length; row += rowBytes) {
    const end = Math.min(row + rowBytes, output.length)
    if (bitsPerComponent === 8) {
      for (let i = row + colors; i < end; i++) output[i] += output[i - colors]
    } else if (bitsPerComponent === 16) {
      for (let i = row + colors * 2; i + 1 < end; i += 2) {
        const before = (output[i - colors * 2] << 8) | output[i - colors * 2 + 1]
        const sum = ((output[i] << 8) | output[i + 1]) + before
        output[i] = sum >> 8
        output[i + 1] = sum
      }
    } else {
      const mask = (1 << bitsPerComponent) - 1
      const previous = new Array<number>(colors).fill(0)
      for (let sample = 0; sample < colors * columns; sample++) {
        const bit = sample * bitsPerComponent
        const at = row + (bit >> 3)
        if (at >= end) break
        const shift = 8 - bitsPerComponent - (bit & 7)
        const value = (((output[at] >> shift) & mask) + previous[sample % colors]) & mask
        output[at] = (output[at] & ~(mask << shift)) | (value << shift)
        previous[sample % colors] = value
      }
    }
  }
  return output
}
