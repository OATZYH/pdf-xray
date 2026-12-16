import type { Span } from '../syntax/span.ts'

/** Collects the bounding box and the bytes of a path while it is being built. */
export class PathBuilder {
  #x = 0
  #y = 0
  #startX = 0
  #startY = 0
  #box: [number, number, number, number] | null = null
  spans: Span[] = []

  get box() {
    return this.#box
  }

  /** Returns false if `op` doesn't build a path. */
  build(op: string, n: number[]): boolean {
    switch (op) {
      case 'm':
        this.#moveTo(n[0], n[1])
        this.#startX = n[0]
        this.#startY = n[1]
        return true
      case 'l':
        this.#add(this.#x, this.#y)
        this.#moveTo(n[0], n[1])
        this.#add(n[0], n[1])
        return true
      case 'c':
        this.#curve(n[0], n[1], n[2], n[3], n[4], n[5])
        return true
      case 'v':
        this.#curve(this.#x, this.#y, n[0], n[1], n[2], n[3])
        return true
      case 'y':
        this.#curve(n[0], n[1], n[2], n[3], n[2], n[3])
        return true
      case 'h':
        this.#moveTo(this.#startX, this.#startY)
        return true
      case 're':
        this.#add(n[0], n[1])
        this.#add(n[0] + n[2], n[1] + n[3])
        this.#moveTo(n[0], n[1])
        this.#startX = n[0]
        this.#startY = n[1]
        return true
      default:
        return false
    }
  }

  #moveTo(x: number, y: number) {
    this.#x = x
    this.#y = y
  }

  #add(x: number, y: number) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return
    const box = (this.#box ??= [x, y, x, y])
    box[0] = Math.min(box[0], x)
    box[1] = Math.min(box[1], y)
    box[2] = Math.max(box[2], x)
    box[3] = Math.max(box[3], y)
  }

  /** Control points lie outside the curve, so find where each axis really turns. */
  #curve(x1: number, y1: number, x2: number, y2: number, x3: number, y3: number) {
    const [x0, y0] = [this.#x, this.#y]
    const at = (t: number, a: number, b: number, c: number, d: number) =>
      (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t ** 2 * c + t ** 3 * d
    for (const t of [0, 1, ...turningPoints(x0, x1, x2, x3), ...turningPoints(y0, y1, y2, y3)]) {
      this.#add(at(t, x0, x1, x2, x3), at(t, y0, y1, y2, y3))
    }
    this.#moveTo(x3, y3)
  }
}

/** Where a cubic Bézier's derivative is zero, between its two ends. */
function turningPoints(p0: number, p1: number, p2: number, p3: number): number[] {
  const a = p3 - 3 * p2 + 3 * p1 - p0
  const b = 2 * (p2 - 2 * p1 + p0)
  const c = p1 - p0
  const inside = (t: number) => t > 0 && t < 1
  if (Math.abs(a) < 1e-9) return b === 0 ? [] : [-c / b].filter(inside)
  const discriminant = b * b - 4 * a * c
  if (discriminant < 0) return []
  const root = Math.sqrt(discriminant)
  return [(-b + root) / (2 * a), (-b - root) / (2 * a)].filter(inside)
}
