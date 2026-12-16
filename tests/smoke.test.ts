import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { parse } from '../src/pdf/index.ts'

// The project's one automated test (ADR-008). FEAT-001 extends it with object offsets,
// the xref offset and the two visible strings.
test('parses the known sample file', () => {
  const document = parse(readFileSync(new URL('../fixtures/sample.pdf', import.meta.url)))

  expect(document.size).toBe(691)
  expect(document.header).toEqual({
    version: '1.7',
    span: { source: { kind: 'file' }, start: 0, end: 8 },
  })
  // Rows follow the file's lines, so known object offsets must appear as row starts.
  expect([...document.rowStarts()]).toEqual(expect.arrayContaining([9, 58, 115, 250, 323, 508]))
})
