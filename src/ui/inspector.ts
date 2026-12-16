import type { InspectorApi, Method, Request, Response } from '../protocol.ts'

/** Talks to the inspector worker. Each request has an id, so replies can arrive in any order. */
export class Inspector {
  #worker = new Worker(new URL('../worker/inspector.worker.ts', import.meta.url), { type: 'module' })
  #nextId = 1
  #pending = new Map<number, PromiseWithResolvers<unknown>>()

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

  call<M extends Method>(method: M, ...args: Parameters<InspectorApi[M]>): Promise<ReturnType<InspectorApi[M]>> {
    const request = Promise.withResolvers<unknown>()
    const id = this.#nextId++
    this.#pending.set(id, request)
    this.#worker.postMessage({ id, method, args } as Request)
    return request.promise as Promise<ReturnType<InspectorApi[M]>>
  }

  dispose() {
    this.#worker.terminate()
  }
}
