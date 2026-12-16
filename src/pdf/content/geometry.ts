import type { Box } from '../structure/pages.ts'

/** `[a b c d e f]`, as written in a `cm` operator. */
export type Matrix = [number, number, number, number, number, number]

/** Four corners, in order around the shape, as x and y pairs. */
export type Quad = [number, number, number, number, number, number, number, number]

export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0]

/** Applies `first`, then `then`. PDF writes this as `first × then`. */
export function multiply(first: Matrix, then: Matrix): Matrix {
  const [a, b, c, d, e, f] = first
  const [A, B, C, D, E, F] = then
  return [a * A + b * C, a * B + b * D, c * A + d * C, c * B + d * D, e * A + f * C + E, e * B + f * D + F]
}

export function apply([a, b, c, d, e, f]: Matrix, x: number, y: number): [number, number] {
  return [a * x + c * y + e, b * x + d * y + f]
}

/** A rectangle after a transform. It may end up rotated or skewed. */
export function rectangle(matrix: Matrix, x0: number, y0: number, x1: number, y1: number): Quad {
  return [...apply(matrix, x0, y0), ...apply(matrix, x1, y0), ...apply(matrix, x1, y1), ...apply(matrix, x0, y1)]
}

/** The upright box around a shape. */
export function boundingBox(quad: Quad): Box {
  const xs = [quad[0], quad[2], quad[4], quad[6]]
  const ys = [quad[1], quad[3], quad[5], quad[7]]
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
}
