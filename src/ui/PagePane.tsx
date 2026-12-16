import { useEffect, useRef, useState } from 'react'
import { renderPage } from '../render/pdf-page.ts'
import { Pane } from './Pane.tsx'
import { strings } from './strings.ts'

const SCALE = 1.5

export function PagePane({ bytes }: { bytes: Uint8Array }) {
  const container = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let active = true
    const render = renderPage(bytes, 1, container.current!, SCALE)
    render.done.then(
      () => active && setFailed(false),
      (error: unknown) => {
        if (!active) return
        console.error(error)
        setFailed(true)
      },
    )
    return () => {
      active = false
      render.cancel()
    }
  }, [bytes])

  return (
    <Pane title={strings.page}>
      {failed && <p role="alert">{strings.pageFailed}</p>}
      <div className="page" ref={container} />
    </Pane>
  )
}
