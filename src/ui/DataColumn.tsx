import { type ReactNode, type RefObject, useRef, useState } from 'react'
import { Group, Panel, type PanelImperativeHandle, Separator } from 'react-resizable-panels'
import { Pane } from './Pane.tsx'
import { strings } from './strings.ts'

/** The height of a pane's header, which is all that shows when the pane is collapsed. */
const HEADER_HEIGHT = 34
/** The width of the strip that is left when both panes are collapsed. */
export const STRIP_WIDTH = 36

type Section = { title: string; actions: ReactNode; content: ReactNode }

type Props = {
  decoded: Section
  raw: Section
  /** The panel that holds this column. */
  column: RefObject<PanelImperativeHandle | null>
  isColumnOpen: boolean
}

/**
 * The decoded stream above the raw bytes. Clicking a header collapses that pane and gives its space
 * to the other. Collapsing the second one too shrinks the column to a strip, so the page gets the room.
 */
export function DataColumn({ decoded, raw, column, isColumnOpen }: Props) {
  const decodedPanel = useRef<PanelImperativeHandle>(null)
  const rawPanel = useRef<PanelImperativeHandle>(null)
  const [isDecodedOpen, setDecodedOpen] = useState(true)
  const [isRawOpen, setRawOpen] = useState(true)

  function toggle(panel: PanelImperativeHandle | null, isOpen: boolean, isOtherOpen: boolean) {
    if (!isOpen) panel?.expand()
    else if (isOtherOpen) panel?.collapse()
    else column.current?.collapse()
  }

  /** Reopens the column with one pane showing. */
  function reopen(panel: PanelImperativeHandle | null, other: PanelImperativeHandle | null) {
    column.current?.expand()
    if (!panel?.isCollapsed()) return
    panel.expand()
    other?.collapse()
  }

  return (
    <div className="data-column">
      <div className="data-panes" inert={!isColumnOpen}>
        <Group orientation="vertical">
          <Panel
            panelRef={decodedPanel}
            id="decoded"
            collapsible
            collapsedSize={HEADER_HEIGHT}
            minSize="15%"
            onResize={(size) => setDecodedOpen(size.inPixels > HEADER_HEIGHT + 1)}
          >
            <Pane
              title={decoded.title}
              actions={decoded.actions}
              collapse={{ isOpen: isDecodedOpen, onToggle: () => toggle(decodedPanel.current, isDecodedOpen, isRawOpen) }}
            >
              {decoded.content}
            </Pane>
          </Panel>
          <Separator className="divider-y" />
          <Panel
            panelRef={rawPanel}
            id="raw"
            collapsible
            collapsedSize={HEADER_HEIGHT}
            minSize="15%"
            onResize={(size) => setRawOpen(size.inPixels > HEADER_HEIGHT + 1)}
          >
            <Pane
              title={raw.title}
              actions={raw.actions}
              collapse={{ isOpen: isRawOpen, onToggle: () => toggle(rawPanel.current, isRawOpen, isDecodedOpen) }}
            >
              {raw.content}
            </Pane>
          </Panel>
        </Group>
      </div>
      {!isColumnOpen && (
        <div className="data-strip">
          <button type="button" aria-expanded={false} title={strings.expand} onClick={() => reopen(decodedPanel.current, rawPanel.current)}>
            {decoded.title}
          </button>
          <button type="button" aria-expanded={false} title={strings.expand} onClick={() => reopen(rawPanel.current, decodedPanel.current)}>
            {raw.title}
          </button>
        </div>
      )}
    </div>
  )
}
