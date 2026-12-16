import { useEffect, useRef, useState } from 'react'
import type { XrefLocation } from '../protocol.ts'
import type { Inspector } from './inspector.ts'
import { compareWithQpdf } from './qpdf.ts'
import { strings } from './strings.ts'

/** Keeps the table quick to draw. Differences are sorted first, so they are never cut off before matches. */
const MAX_ROWS = 2000

export function QpdfDialog({ inspector, onClose }: { inspector: Inspector; onClose(): void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [xref, setXref] = useState<XrefLocation[]>([])
  const [pasted, setPasted] = useState('')

  useEffect(() => {
    dialog.current?.showModal()
    inspector.call('xref').then(setXref, console.error)
  }, [inspector])

  const rows = pasted.trim() ? compareWithQpdf(xref, pasted) : []
  const different = rows.filter((row) => !row.isSame).length

  return (
    <dialog ref={dialog} onClose={onClose} aria-label={strings.qpdfTitle}>
      <form method="dialog">
        <h2>{strings.qpdfTitle}</h2>
        <p>{strings.qpdfHelp} <code>qpdf --show-xref file.pdf</code></p>
        <textarea rows={8} value={pasted} onChange={(event) => setPasted(event.target.value)} aria-label={strings.qpdfTitle} />
        {rows.length > 0 && (
          <>
            <p role="status">{strings.qpdfResult(different, rows.length)}</p>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr><th>obj</th><th>pdf-xray</th><th>qpdf</th></tr>
                </thead>
                <tbody>
                  {rows.slice(0, MAX_ROWS).map((row) => (
                    <tr key={row.num} className={row.isSame ? undefined : 'different'}>
                      <td>{row.num}</td><td>{row.ours ?? '–'}</td><td>{row.qpdf ?? '–'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        <button type="submit">{strings.close}</button>
      </form>
    </dialog>
  )
}
