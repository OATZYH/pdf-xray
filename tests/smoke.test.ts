import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { parse } from '../src/pdf/index.ts'

// The project's one automated test (ADR-008), on a file whose structure is known byte for byte.
test('maps the known sample file', () => {
  const bytes = readFileSync(new URL('../fixtures/sample.pdf', import.meta.url))
  const { structure, pages, page, trace } = parse(bytes)

  expect(bytes.length).toBe(691)
  expect(structure.header?.version).toBe('1.7')
  expect(structure.problems).toEqual([])
  expect([1, 2, 3, 4, 5].map((num) => structure.object(num)?.span.start)).toEqual([9, 58, 115, 250, 323])
  expect(structure.startXref?.offset).toBe(508)
  expect(pages.map(({ num, cropBox }) => [num, cropBox])).toEqual([[3, [0, 0, 300, 180]]])

  // One operator per visible string.
  const { items } = page(0)
  const glyphs = items.filter((item) => item.kind === 'glyph')
  const strings = Map.groupBy(glyphs, (item) => item.statement)
  expect([...strings.values()].map((string) => string.map(({ glyph }) => glyph.text).join(''))).toEqual([
    'Hello PDF',
    'PDFGEN demo',
  ])

  // The H is one byte of the decoded stream, and the same byte of the file.
  const [h] = glyphs
  expect(h.glyph.origin).toEqual([24, 136])
  expect(h.spans.map(({ start, end }) => [start, end])).toEqual([[82, 83], [93, 95]])
  expect(trace(0, h.id).map(({ kind, num }) => [kind, num])).toEqual([
    ['glyph', undefined],
    ['operator', 93],
    ['byte', 438],
    ['stream', 5],
    ['font', 4],
    ['page', 3],
    ['pages', 2],
    ['catalog', 1],
    ['xref-row', 5],
    ['byte', 323],
    ['trailer', undefined],
    ['startxref', 508],
    ['header', undefined],
  ])
})
