// Messages between the UI and the inspector worker.
// FEAT-001 adds `getPage` and `trace`; FEAT-002 adds `traceAt`.

export type OpenResult = {
  size: number
  version: string | null
  rowStarts: Uint32Array<ArrayBuffer>
}

export type Request = { id: number; type: 'open'; bytes: Uint8Array<ArrayBuffer> }

export type Response =
  | { id: number; ok: true; result: OpenResult }
  | { id: number; ok: false; error: string }
