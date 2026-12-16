/** Red, green and blue from 0 to 1. Null when the colour can't be worked out simply. */
export type Color = [number, number, number] | null

export const BLACK: Color = [0, 0, 0]
export const WHITE: Color = [1, 1, 1]

/** Colour from plain gray, RGB or CMYK numbers. The CMYK conversion is the simple one, without a profile. */
export function colorFrom(n: number[]): Color {
  if (n.length === 1) return [n[0], n[0], n[0]]
  if (n.length === 3) return [n[0], n[1], n[2]]
  if (n.length === 4) return [(1 - n[0]) * (1 - n[3]), (1 - n[1]) * (1 - n[3]), (1 - n[2]) * (1 - n[3])]
  return null
}

export function isSameColor(a: Color, b: Color): boolean {
  return a !== null && b !== null && a.every((value, i) => Math.abs(value - b[i]) < 0.01)
}
