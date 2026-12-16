import { useEffect, useState } from 'react'
import type { TreeNode } from '../pdf/structure/tree.ts'
import { sourceKey, type Span } from '../pdf/syntax/span.ts'
import type { Inspector } from './inspector.ts'
import type { Highlights } from './selection.ts'
import { strings, tagLabel } from './strings.ts'

type Props = {
  inspector: Inspector
  highlights: Highlights
  onHover(span: Span): void
  onLeave(): void
  onPin(): void
}

/** The file's structure. Each level is fetched when it is opened. */
export function ObjectTree(props: Props) {
  return <div className="tree" onMouseLeave={props.onLeave}><Level {...props} parent={null} /></div>
}

function Level({ parent, ...props }: Props & { parent: number | null }) {
  const { inspector } = props
  const [nodes, setNodes] = useState<TreeNode[]>([])
  useEffect(() => {
    let active = true
    inspector.call('treeChildren', parent).then((found) => active && setNodes(found), console.error)
    return () => {
      active = false
    }
  }, [inspector, parent])
  return <ul>{nodes.map((node) => <Node key={node.id} node={node} {...props} />)}</ul>
}

function Node({ node, ...props }: Props & { node: TreeNode }) {
  const [isOpen, setOpen] = useState(false)
  const { span, label, detail, tag } = node
  return (
    <li>
      <div className="tree-row">
        <button
          type="button"
          className="toggle"
          aria-label={`${isOpen ? strings.collapse : strings.expand} ${label}`}
          aria-expanded={isOpen}
          style={{ visibility: node.hasChildren ? 'visible' : 'hidden' }}
          onClick={() => setOpen(!isOpen)}
        >
          {isOpen ? '▾' : '▸'}
        </button>
        <button
          type="button"
          lang="en"
          className={highlightOf(span, props.highlights)}
          onMouseEnter={() => (span ? props.onHover(span) : props.onLeave())}
          onFocus={() => span && props.onHover(span)}
          onClick={span ? props.onPin : () => setOpen(!isOpen)}
        >
          {label} {detail && <span className="tree-detail">{detail}</span>}
        </button>
        {tag && <span className={`tag ${tag}`}>{tagLabel(tag)}</span>}
      </div>
      {isOpen && <Level {...props} parent={node.id} />}
    </li>
  )
}

/** Strong when the node's bytes are part of the nearest layer, light when the node is on the chain. */
function highlightOf(span: Span | null, { strong, light }: Highlights): string | undefined {
  if (!span) return undefined
  const key = sourceKey(span.source)
  const isSameSource = (other: Span) => sourceKey(other.source) === key
  if (strong.some((other) => isSameSource(other) && other.start <= span.start && span.end <= other.end)) return 'strong'
  return light.some((other) => isSameSource(other) && other.start === span.start && other.end === span.end) ? 'light' : undefined
}
