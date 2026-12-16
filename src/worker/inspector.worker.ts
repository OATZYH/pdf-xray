import { parse } from '../pdf/index.ts'
import type { Request, Response } from '../protocol.ts'

function reply(response: Response, transfer: Transferable[] = []) {
  self.postMessage(response, { transfer })
}

self.onmessage = ({ data: request }: MessageEvent<Request>) => {
  try {
    const document = parse(request.bytes)
    const rowStarts = document.rowStarts()
    reply(
      {
        id: request.id,
        ok: true,
        result: { size: document.size, version: document.header?.version ?? null, rowStarts },
      },
      [rowStarts.buffer],
    )
  } catch (error) {
    reply({ id: request.id, ok: false, error: String(error) })
  }
}
