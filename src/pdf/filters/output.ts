/** Thrown when a stream decodes to more than the limit, which protects against decompression bombs. */
export class TooLargeError extends Error {}

/** A growing byte buffer with a size limit. */
export class Output {
  #bytes = new Uint8Array(1024)
  #length = 0
  readonly limit: number

  constructor(limit: number) {
    this.limit = limit
  }

  get length() {
    return this.#length
  }

  push(byte: number) {
    this.#reserve(1)
    this.#bytes[this.#length++] = byte
  }

  append(bytes: Uint8Array) {
    this.#reserve(bytes.length)
    this.#bytes.set(bytes, this.#length)
    this.#length += bytes.length
  }

  fill(byte: number, count: number) {
    this.#reserve(count)
    this.#bytes.fill(byte, this.#length, (this.#length += count))
  }

  result(): Uint8Array {
    return this.#bytes.slice(0, this.#length)
  }

  #reserve(extra: number) {
    const needed = this.#length + extra
    if (needed > this.limit) throw new TooLargeError()
    if (needed <= this.#bytes.length) return
    const larger = new Uint8Array(Math.max(needed, this.#bytes.length * 2))
    larger.set(this.#bytes)
    this.#bytes = larger
  }
}
