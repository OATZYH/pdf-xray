// The only module that imports pdf.js (ADR-002). It draws pixels and converts coordinates.
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.mjs?url'

GlobalWorkerOptions.workerSrc = workerUrl

const assets = `${import.meta.env.BASE_URL}pdfjs/`

/** A drawn page. Screen positions are CSS pixels from the page's top left corner. */
export type PageView = {
  width: number
  height: number
  toPdf(x: number, y: number): [number, number]
  toScreen(x: number, y: number): [number, number]
}

/** A run of text as pdf.js sees it, with the ends of its baseline in PDF space. */
export type TextRun = { text: string; origin: [number, number]; end: [number, number]; height: number }

export class PdfRenderer {
  #loading

  constructor(bytes: Uint8Array) {
    this.#loading = getDocument({
      data: bytes.slice(), // pdf.js takes ownership of the buffer it is given
      cMapUrl: `${assets}cmaps/`,
      standardFontDataUrl: `${assets}standard_fonts/`,
      wasmUrl: `${assets}wasm/`,
      iccUrl: `${assets}iccs/`,
    })
  }

  /** Draws a page into a new canvas inside `container`. Aborting removes the canvas. */
  async draw(index: number, scale: number, container: HTMLElement, signal: AbortSignal): Promise<PageView> {
    const pdf = await this.#loading.promise
    const page = await pdf.getPage(index + 1)
    signal.throwIfAborted()

    const pixelRatio = window.devicePixelRatio || 1
    const viewport = page.getViewport({ scale })
    const canvas = document.createElement('canvas')
    canvas.width = Math.floor(viewport.width * pixelRatio)
    canvas.height = Math.floor(viewport.height * pixelRatio)
    canvas.style.width = `${viewport.width}px`
    canvas.style.height = `${viewport.height}px`

    const task = page.render({ canvas, viewport: page.getViewport({ scale: scale * pixelRatio }) })
    signal.addEventListener('abort', () => {
      task.cancel()
      canvas.remove()
    })
    await task.promise
    signal.throwIfAborted()
    container.replaceChildren(canvas)

    return {
      width: viewport.width,
      height: viewport.height,
      toPdf: (x, y) => viewport.convertToPdfPoint(x, y) as [number, number],
      toScreen: (x, y) => viewport.convertToViewportPoint(x, y) as [number, number],
    }
  }

  /** The page's text runs, for comparing with our own positions. */
  async textRuns(index: number): Promise<TextRun[]> {
    const pdf = await this.#loading.promise
    const page = await pdf.getPage(index + 1)
    const { items } = await page.getTextContent()
    return items.flatMap((item) => {
      if (!('str' in item) || item.dir === 'ttb') return []
      const [a, b, , , x, y] = item.transform as number[]
      const size = Math.hypot(a, b) || 1
      const end: [number, number] = [x + (a / size) * item.width, y + (b / size) * item.width]
      return [{ text: item.str, origin: [x, y] as [number, number], end, height: item.height }]
    })
  }

  dispose() {
    void this.#loading.destroy()
  }
}
