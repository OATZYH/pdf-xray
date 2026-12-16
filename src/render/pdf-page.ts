// The only module that imports pdf.js (ADR-002). It draws pixels and nothing else.
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.mjs?url'

GlobalWorkerOptions.workerSrc = workerUrl

const assets = `${import.meta.env.BASE_URL}pdfjs/`

export type PageRender = { done: Promise<void>; cancel: () => void }

/** Draws one page into a new canvas inside `container`. */
export function renderPage(
  bytes: Uint8Array,
  pageNumber: number,
  container: HTMLElement,
  scale: number,
): PageRender {
  const canvas = document.createElement('canvas')
  const loading = getDocument({
    data: bytes.slice(), // pdf.js takes ownership of the buffer it is given
    cMapUrl: `${assets}cmaps/`,
    standardFontDataUrl: `${assets}standard_fonts/`,
    wasmUrl: `${assets}wasm/`,
    iccUrl: `${assets}iccs/`,
  })

  async function draw() {
    const pdf = await loading.promise
    const page = await pdf.getPage(pageNumber)
    const pixelRatio = window.devicePixelRatio || 1
    const viewport = page.getViewport({ scale: scale * pixelRatio })
    canvas.width = Math.floor(viewport.width)
    canvas.height = Math.floor(viewport.height)
    canvas.style.width = `${viewport.width / pixelRatio}px`
    canvas.style.height = `${viewport.height / pixelRatio}px`
    container.append(canvas)
    await page.render({ canvas, viewport }).promise
  }

  return {
    done: draw(),
    cancel: () => {
      canvas.remove()
      void loading.destroy()
    },
  }
}
