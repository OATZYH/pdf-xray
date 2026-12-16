import type { OpenResult, Request, Response } from '../protocol.ts'

/** Talks to the inspector worker. Each request has an id, so replies can arrive in any order. */
export class Inspector {
  #worker = new Worker(new URL('../worker/inspector.worker.ts', import.meta.url), { type: 'module' })
  #nextId = 1
  #pending = new Map<number, PromiseWithResolvers<OpenResult>>()

  constructor() {
    this.#worker.onmessage = ({ data }: MessageEvent<Response>) => {
      const request = this.#pending.get(data.id)
      this.#pending.delete(data.id)
      if (data.ok) request?.resolve(data.result)
      else request?.reject(new Error(data.error))
    }
    this.#worker.onerror = (event) => {
      for (const request of this.#pending.values()) request.reject(new Error(event.message))
      this.#pending.clear()
    }
  }

  open(bytes: Uint8Array): Promise<OpenResult> {
    const request = Promise.withResolvers<OpenResult>()
    const id = this.#nextId++
    this.#pending.set(id, request)
    const copy = bytes.slice()
    this.#worker.postMessage({ id, type: 'open', bytes: copy } satisfies Request, [copy.buffer])
    return request.promise
  }

  dispose() {
    this.#worker.terminate()
  }
}
