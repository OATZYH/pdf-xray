# Exploring PDF Parsers

> Date: 2026-12-18 · Companion to [`parser.md`](parser.md) (see §5) and [ADR-003](../adr/003-hand-written-typescript-parser.md)
> Method and limits: Based on web search, official docs, and source-layout inspection. None of the external libraries below was installed or benchmarked against `fixtures/`.

This note extends the library research in [`parser.md`](parser.md) with two questions:

1. Do newer parsers or document-extraction pipelines (`docling-parse`, `MinerU`, `firecrawl/pdf-inspector`, `hayro`, `pdfsyntax`, `pdf-ast`, `LibPDF`) replace what `src/pdf/` does?
2. If you want to study existing parsers in order to build your own, which codebases and tools are worth reading, and in what order?

---

## 1. Can any library replace `src/pdf/`?

**No.** Standard PDF libraries are built to **render** pages, **edit** objects, or **extract text/layout** for downstream pipelines—so they drop source byte offsets as soon as parsing succeeds. `pdf-xray` needs four things together:

1. **Source-tagged byte spans (`Span { source, start, end }`)** separating the raw `file` buffer from each `decoded` stream buffer ([ADR-004](../adr/004-spans-and-sources.md)), including sub-token mapping for string escapes (e.g. `\101` mapping 1 decoded byte back to 4 source bytes).
2. **Spans carried across every layer**: lexer → values → object streams → decoded content streams → statements (including operators split across a `/Contents` array).
3. **Interpreter + font mapping retaining spans on emitted `Item`s**, along with `via` (`Do` call chains for reused form XObjects) and user-space `quad`s.
4. **Two-way tracing (`trace` and `traceAt`)** in a browser-only static app ([ADR-001](../adr/001-browser-only-static-app.md)).

### Closer syntax/inspection libraries (outside JS/TS)

| Project | Language | What it has | Why it still doesn't replace `src/pdf/` |
|---|---|---|---|
| [`hayro-syntax`](https://docs.rs/hayro-syntax/latest/hayro_syntax/) / `hayro-interpret` | Rust | Zero-copy `&[u8]` syntax parser; added `Dict::entry_spans()` and `Array::spans()` (on-demand rescanning) to preserve unchanged source bytes during incremental edits. | `hayro-interpret` converts glyphs to outlines (`kurbo::BezPath`) for rendering; it does not forward source byte spans onto page items for two-way lookup. |
| [`desgeeko/pdfsyntax`](https://github.com/desgeeko/pdfsyntax) | Python | Zero-dependency Chapter 7 syntax & structure inspector. `disasm` prints file byte offsets and lengths; `browse` generates static HTML with file offsets in the margin and clickable object links. | Structure/file inspector only. Does not interpret content streams into page geometry or trace glyphs/paths back to stream bytes. |
| [`seifreed/pdf-core`](https://github.com/seifreed/pdf-core) (`pdf-ast`) | Rust | Parses PDF constructs (xref, object streams, incremental updates) into an AST for security and forensic inspection. | Built for threat/malware analysis, not browser rendering or bidirectional page-item-to-byte mapping. |
| [`LibPDF`](https://github.com/documenso/libpdf) (Documenso) | TypeScript | Lenient TypeScript parser/editor with brute-force xref recovery scanning; `page.extractText()` returns `spans`. | Its `spans` are **text layout spans** (text, font, size, coordinates), not `[start, end)` byte offsets in the file or decoded streams. |

*(See [`parser.md` §5](parser.md#5-research-is-there-a-library-that-already-does-this) for tokenizer-only libraries: `pdf_tokenizer`, `pdf0/syntax`, `romalor/pdflib`, `slurp`, `pdfminer.six`, and `iText PdfTokenizer`.)*

---

## 2. Where Docling, MinerU, and Firecrawl fit

These three target **Document Extraction / RAG / AI pipelines** (turning PDFs into clean Markdown, JSON, tables, and reading order), not byte-level PDF inspection.

| Pipeline | Underlying PDF parser | What it outputs | Relevant to `pdf-xray`? | Browser-only? |
|---|---|---|---|---|
| **Docling** ([`docling-parse`](https://github.com/docling-project/docling-parse)) | **`qpdf`** (C++) for xref, object graph, and stream decoding + a **custom C++ content-stream parser** (`pybind11`). | Granular text `cells` (char/word/line) with `box` and `clip_bbox`, deduplicating overlapping text passes. | **No for byte spans** (`qpdf` abstracts away token offsets, and `docling-parse` drops offsets after building cells). **Yes as study material** for content-stream geometry and clipping (`W` / `W*`). | No (Python + C++) |
| **MinerU** | **PyMuPDF (`fitz`)** / `pypdfium2` for initial validation, metadata, and raw blocks/spans + **ML models** (layout, OCR, formula, table). | Reading-order blocks, LaTeX formulas, HTML tables, Markdown. | **No.** Delegates low-level PDF parsing to MuPDF/PDFium and puts its own logic in CV/ML post-processing. | No (Python + C + ML) |
| **Firecrawl** ([`pdf-inspector`](https://github.com/firecrawl/pdf-inspector)) | **`lopdf`** (Rust) + bindings (`napi-rs` `@firecrawl/pdf-inspector`, PyO3). | Page classification (`TextBased`, `Scanned`, `ImageBased`, `Mixed`) and reading-order Markdown. | **No for byte spans** (`lopdf` does not preserve token byte offsets, noted in [ADR-003](../adr/003-hand-written-typescript-parser.md)). Useful only for page-type heuristics and reading-order cleanup. | No directly (`napi-rs` is a native Node/Bun addon; Rust core would need a WASM build). |

### Takeaway on those three

- **Skip `MinerU`** if your goal is learning how to parse PDFs from bytes—it consumes PyMuPDF/PDFium rather than implementing a PDF parser.
- **Skim `firecrawl/pdf-inspector`** only if you want examples of *post-parse heuristics* (detecting scanned pages without rendering, reconstructing columns).
- **Read `docling-parse`'s C++ core** specifically if you want to see how a real content-stream interpreter computes text bounding boxes, tracks `clip_bbox`, and filters duplicate glyph draws.

---

## 3. Study Roadmap: How to Read Existing Parsers to Build Your Own

If you are studying how PDF parsers work layer by layer, read in order from cleanest/smallest to production engines:

### Step 1 — File structure, lexer, and object graph

1. **This repo's own parser (`src/pdf/`)** — written specifically as readable study material ([`parser.md`](parser.md)):
   - Spans, lexer, and value parser: [`span.ts`](../../src/pdf/syntax/span.ts), [`lexer.ts`](../../src/pdf/syntax/lexer.ts), [`objects.ts`](../../src/pdf/syntax/objects.ts)
   - Header, xref tables/streams, revisions, object streams, fallback rebuild, and page tree: [`document.ts`](../../src/pdf/structure/document.ts), [`xref.ts`](../../src/pdf/structure/xref.ts), [`xref-stream.ts`](../../src/pdf/structure/xref-stream.ts), [`rebuild.ts`](../../src/pdf/structure/rebuild.ts), [`pages.ts`](../../src/pdf/structure/pages.ts)
2. **`desgeeko/pdfsyntax`** (Python, 0 dependencies) — best companion for understanding Chapter 7 syntax, incremental updates (`/Prev`), and byte offsets. Run `pdfsyntax disasm` / `browse` on test files to see the physical layout while reading code.
3. **`pypdf`** (Python) — clean example of a lazy object-graph reader starting at `startxref` → `xref` → trailer → `/Root` catalog.

### Step 2 — Stream filters

- [`src/pdf/filters/decode.ts`](../../src/pdf/filters/decode.ts), [`flate.ts`](../../src/pdf/filters/flate.ts), [`predictor.ts`](../../src/pdf/filters/predictor.ts) — covers filter pipelines, `FlateDecode`, and PNG predictors (commonly paired with compressed xref/object streams).

### Step 3 — Content-stream interpreter, graphics state, and fonts

1. [`src/pdf/content/statements.ts`](../../src/pdf/content/statements.ts), [`interpreter.ts`](../../src/pdf/content/interpreter.ts), [`geometry.ts`](../../src/pdf/content/geometry.ts) and [`src/pdf/fonts/font.ts`](../../src/pdf/fonts/font.ts), [`composite.ts`](../../src/pdf/fonts/composite.ts), [`cmap.ts`](../../src/pdf/fonts/cmap.ts).
2. **`pdfminer.six`** (Python) — classic reference for `PSStackParser` (PostScript-style stack parsing), `PDFPageInterpreter` (graphics/text state and CTM), and `CMap` / `ToUnicode` decoding.
3. **`docling-parse`** (C++ on `qpdf`) — practical reference for cell bounding boxes, clipping (`W`/`W*`), and duplicate-text suppression.

### Step 4 — Production architecture & malformed-PDF resilience

- **`pdf-lib`** (`src/core/parser/`, TypeScript) — `ByteStream`, `PDFObjectParser`, `PDFParser`, `PDFRawStream` for parsing and re-serializing in TypeScript.
- **`mozilla/pdf.js`** (`src/core/`, JavaScript) — `lexer.js` → `parser.js` → `xref.js` → `evaluator.js`; best place to see how real-world damaged PDFs are tolerated.
- **`lopdf`** (Rust) — `src/reader.rs`, `src/parser.rs` (`nom`), `src/object_stream.rs` for combinator-based parsing and `ObjStm` handling.
- **`hayro`** (`hayro-syntax` + `hayro-interpret`, Rust) — modern zero-copy (`&[u8]`) split between syntax parsing and content interpretation.

### Step 5 — Essential inspection tools while building

- **`qpdf`** (`--qdf`, `--show-xref`, `--json`) — decompresses streams into editable text (`--qdf`) and shows cross-reference structure to verify your parser's output.
- **`pdfsyntax browse`**, **iText RUPS**, or **Apache PDFBox `PDFDebugger`** — interactive tree/stream viewers for inspecting real PDFs against ISO 32000.
