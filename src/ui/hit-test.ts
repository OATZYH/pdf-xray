import type { Quad } from '../pdf/content/geometry.ts'
import type { Item } from '../pdf/content/item.ts'

/** The items under a point in PDF space, topmost first. */
export function itemsAt(items: Item[], x: number, y: number, tolerance: number): Item[] {
  const found: Item[] = []
  for (let i = items.length - 1; i >= 0; i--) {
    const { quad, clip } = items[i]
    const isVisible =
      x >= clip[0] - tolerance && x <= clip[2] + tolerance && y >= clip[1] - tolerance && y <= clip[3] + tolerance
    if (isVisible && isInside(quad, x, y, tolerance)) found.push(items[i])
  }
  return found
}

/** Works for any convex four-sided shape. `tolerance` makes thin shapes easier to hit. */
function isInside(quad: Quad, x: number, y: number, tolerance: number): boolean {
  const xs = [quad[0], quad[2], quad[4], quad[6]]
  const ys = [quad[1], quad[3], quad[5], quad[7]]
  if (x < Math.min(...xs) - tolerance || x > Math.max(...xs) + tolerance) return false
  if (y < Math.min(...ys) - tolerance || y > Math.max(...ys) + tolerance) return false

  // The point is inside when it is on the same side of all four edges.
  let area = 0
  for (let i = 0; i < 4; i++) area += xs[i] * ys[(i + 1) % 4] - xs[(i + 1) % 4] * ys[i]
  const direction = area < 0 ? -1 : 1
  for (let i = 0; i < 4; i++) {
    const dx = xs[(i + 1) % 4] - xs[i]
    const dy = ys[(i + 1) % 4] - ys[i]
    const length = Math.hypot(dx, dy)
    if (length === 0) continue
    const distance = (direction * (dx * (y - ys[i]) - dy * (x - xs[i]))) / length
    if (distance < -tolerance) return false
  }
  return true
}
