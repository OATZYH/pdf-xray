import { useRef } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { Pane } from './Pane.tsx'
import { strings } from './strings.ts'

const ROW_HEIGHT = 20

/** Shows printable ASCII as is, drops line endings, and marks every other byte with a dot. */
function rowText(bytes: Uint8Array): string {
  let text = ''
  for (const byte of bytes) {
    if (byte === 0x0a || byte === 0x0d) continue
    text += byte >= 0x20 && byte < 0x7f ? String.fromCharCode(byte) : '·'
  }
  return text
}

export function RawPane({ bytes, rowStarts }: { bytes: Uint8Array; rowStarts: Uint32Array }) {
  const scroller = useRef<HTMLDivElement>(null)
  const virtualizer = useVirtualizer({
    count: rowStarts.length,
    getScrollElement: () => scroller.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 10,
  })

  return (
    <Pane title={strings.rawBytes}>
      <div className="raw" ref={scroller} tabIndex={0}>
        <div className="raw-rows" style={{ height: virtualizer.getTotalSize() }}>
          {virtualizer.getVirtualItems().map((row) => {
            const start = rowStarts[row.index]
            const end = rowStarts[row.index + 1] ?? bytes.length
            return (
              <div
                key={row.key}
                className="raw-row"
                style={{ height: row.size, transform: `translateY(${row.start}px)` }}
              >
                <span className="offset">{start}</span>
                <code>{rowText(bytes.subarray(start, end))}</code>
              </div>
            )
          })}
        </div>
      </div>
    </Pane>
  )
}
