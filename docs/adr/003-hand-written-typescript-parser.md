# ADR-003: Hand-written TypeScript parser

**Status:** Accepted · **Date:** 2026-12-17
**Requirements addressed:** a byte span on every token; readable code for learning PDF (handoff §7)

## Context

None of the libraries checked (pdf.js, pdf-lib, and lopdf through firecrawl/pdf-inspector) is known to expose token offsets. The lexer and parser must be written by hand in any language.

## Decision

We will write the lexer, parser, xref reader, object-stream reader and short filters in TypeScript. `fflate` handles raw inflate only.

## Options considered

Scores are the weighted totals from handoff §7.

- **TypeScript (chosen, 8.8).** Same language as the UI, can be stepped through in browser dev tools, no extra toolchain. Slower than Rust on large files.
- **Rust compiled to WebAssembly (7.4).** Fastest and strong on malformed input. Lost on integration effort, and speed matters less with a worker and 30 MB files.
- **Python through Pyodide (5.4).** Readable. Lost on its large first download and slow start.

## Consequences

- We own every edge case in real-world PDFs.
- The parser stays free of browser APIs, so it runs in Node and can be replaced behind its interface.
- Revisit if learning Rust becomes a goal or files of hundreds of MB matter.
