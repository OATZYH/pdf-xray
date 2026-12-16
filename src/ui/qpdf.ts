import type { XrefLocation } from '../protocol.ts'

export type QpdfRow = { num: number; ours: string | null; qpdf: string | null; isSame: boolean }

const LINE = /^\s*(\d+)\/(\d+): (?:uncompressed; offset = (\d+)|compressed; stream = (\d+), index = (\d+))/gm

/** Compares our xref with pasted `qpdf --show-xref` output. Differences come first. */
export function compareWithQpdf(ours: XrefLocation[], pasted: string): QpdfRow[] {
  const rows = new Map<number, QpdfRow>()
  for (const { num, gen, text } of ours) rows.set(num, { num, ours: `${gen}: ${text}`, qpdf: null, isSame: false })
  for (const [, num, gen, offset, stream, index] of pasted.matchAll(LINE)) {
    const qpdf = `${gen}: ${offset ?? `ObjStm ${stream} [${index}]`}`
    const row = rows.get(Number(num))
    rows.set(Number(num), {
      num: Number(num),
      ours: row?.ours ?? null,
      qpdf,
      isSame: row?.ours === qpdf,
    })
  }
  return [...rows.values()].sort((a, b) => Number(a.isSame) - Number(b.isSame) || a.num - b.num)
}
