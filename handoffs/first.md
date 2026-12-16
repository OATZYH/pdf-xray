# pdf-xray: Handoff Context

> A web tool for studying how PDF files are put together.
> Source: a grilling session with Sarun (2026-12-17). Everything here is decided unless marked **OPEN**.

## 1. Goal

A learning tool. The user uploads a PDF and sees the rendered page next to its raw data in a split screen.
Hovering any part of the page highlights the matching data **at every layer** of the file.
It is **not** a product and **not** part of the PDFGEN generator. It is a standalone inspector.

## 2. The chain highlighted on hover

Each rendered item is linked to every layer below it:

1. Glyph or item on the page (glyph, text run, path, image, annotation)
2. Content-stream operator (`Tj`/`TJ`, `re f`, `Do`…), at its offset in the **decoded** stream
3. Stream object (`5 0 obj << /Length … /Filter … >> stream … endstream`)
4. Object graph: Page → Pages → Catalog (via Resources / Font / XObject)
5. File structure: header, body, xref table or xref stream, trailer, `startxref`
6. Raw bytes: exact byte offsets in the uploaded file

- The whole chain lights up. The nearest layer (the operator and its bytes) gets the strong highlight and the outer layers a lighter one.
- A breadcrumb panel shows the path, e.g.
  `glyph "H" → Tj @ stream+42 → obj 5 → Page obj 3 → xref row 5 → byte 323`

## 3. Interaction

- **Linking works both ways:** hovering on the page highlights the data, and hovering the data outlines the item on the page.
- **Smallest unit is one glyph**: hovering a single letter highlights the exact byte(s) inside the `Tj`/`TJ` string, including 2-byte CIDs (Type0 / Identity-H).
  - Paths and images are one unit per painting operator (individual subpath segments are not split out).
- **Hover shows a preview, click pins**: a click pins the selection and scrolls both raw panes to the range. Esc or clicking empty space unpins.
- **Overlapping items**: the item painted last (topmost) wins. A "stack under cursor" list lets you cycle through the items below with Alt+scroll or a click.
- **"Show invisible" toggle**: outlines items in text render mode 3 (common for OCR layers), clipped content, and white-on-white with dashed lines.

## 4. Layout

```
┌──────────────────────── Breadcrumb bar (always visible) ────────────────────────┐
├─[Object tree]─┬──────────────────────────┬──────────────────────────────────────┤
│ (collapsible) │                          │  Decoded content stream (top)        │
│ Trailer       │   Rendered page          │  verbatim by default, pretty toggle  │
│ Catalog       │   + hover overlay        ├──────────────────────────────────────┤
│ Pages …       │   + page switcher        │  Raw file bytes (bottom)             │
│ xref sections │                          │  text view by default, hex toggle    │
│ revisions     │                          │                                      │
└───────────────┴──────────────────────────┴──────────────────────────────────────┘
```

- Panes can be resized. The object tree starts collapsed and also highlights on hover.
- **Raw bytes pane**:
  - Default is a text view (PDF is mostly ASCII). Binary runs are shown as dimmed `‹78 9C …›` blocks, with offsets in the gutter.
  - A toggle switches to a classic hex dump (`offset | hex | ASCII`), which is useful for xref rows (exactly 20 bytes each).
- **Decoded stream pane**:
  - Default is verbatim, so the offsets shown are the real decoded offsets.
  - A pretty-print toggle puts one operator per line, indented inside `q…Q` / `BT…ET`. Highlights still work because the mapping goes through tokens.
- Both panes are virtualised, since a 30 MB file is about 500k lines.

## 5. PDF features handled

| Feature | Handling |
|---|---|
| Classic xref tables | Yes |
| Xref streams + object streams (PDF 1.5+) | Yes. Shows e.g. "obj 12 lives inside ObjStm obj 40 at index 3" |
| Incremental updates | Yes. Every revision and xref section is shown, and redefined objects are visible |
| Filters | Flate (+ PNG predictors), LZW, ASCII85, ASCIIHex, RunLength |
| Image filters (DCT/JPX/JBIG2/CCITT) | The stream is highlighted but not decoded by us |
| Form XObjects | Yes, nested to any depth (`Do` → XObject stream becomes an extra hop in the chain) |
| Annotations / form fields | Yes (they are not part of the page content stream) |
| Broken xref | Rebuilt by scanning for `n g obj` and labelled "reconstructed" |
| Encrypted PDFs | **Not supported.** A clear message is shown |

## 6. Architecture

- **Rendering:** pdf.js draws the pixels **only**.
- **Hit-testing and geometry:** our own content-stream interpreter.
  - It tracks the CTM, text matrix, Tc / Tw / Tz / TL / Ts and the font widths.
  - It produces a box for every glyph, path and image, each tagged with its source byte range.
  - Glyph **width** comes from `/Widths`, `/W` (CID fonts), or the Standard-14 font metrics (AFM).
  - Glyph **height** is the font's ascent to descent from the FontDescriptor, falling back to `/FontBBox`. Every glyph in a run gets the same height. (Later improvement: real outline boxes from the embedded font program.)
- **Why not patch pdf.js:** its operator list merges and reorders operators (`m`+`l` become `constructPath`, `dependency` gets inserted before `setFont`) and has no source offsets.
- **Why not our own renderer:** rasterising embedded fonts, shading and blend modes would take months.
- Parsing runs in a **Web Worker**.
- Everything runs **in the browser**; the PDF never leaves the user's machine.

## 7. Parser: **TypeScript** (decided 2026-12-17)

**Hard requirement:** every token (dict keys and values, operators, string bytes, xref rows) has a byte span `[start, end)` in the file or in the decoded stream.

Findings so far:
- **firecrawl/pdf-inspector** (Rust, MIT, has a WASM build) is **unsuitable as the core parser**.
  - It is a tool for classifying PDFs and turning them into text or Markdown.
  - It is built on **lopdf 0.45.0**, which, as far as we know, doesn't keep token positions. Only object start offsets are available, from the xref.
  - Possible later use: an optional "what a text extractor sees" panel, or a third reference for glyph positions (its CLI has `--items-json`).
- pdf.js and pdf-lib don't expose token offsets either.

### Language comparison for the parser (UI is TS/React regardless)

| Criterion | Weight | TypeScript | Rust → WASM | Python (Pyodide) |
|---|---|---|---|---|
| Fits browser-only / GitHub Pages | 25% | 9 | 8 | 4 |
| Integration with pdf.js and React | 20% | 10 | 6 | 4 |
| Readable, steppable code for learning PDF | 20% | 9 | 7 | 8 |
| Effort | 15% | 9 | 5 | 6 |
| Speed on large files | 10% | 6 | 10 | 3 |
| Robustness on malformed input | 10% | 8 | 10 | 8 |
| **Weighted total** | | **8.8** | **7.4** | **5.4** |

- **Decision: TypeScript.** Write your own lexer, parser, xref reader and object-stream reader, with spans on every token.
  - Use **fflate** only for raw inflate.
  - Write PNG predictors, LZW, ASCII85, ASCIIHex and RunLength yourself (each is short).
  - Why: none of the libraries checked expose token offsets, so the lexer and parser are hand-written in any language. That leaves speed as Rust's main advantage, and it matters less with a Web Worker and files around 30 MB.
- **Rust/WASM** was not chosen. Reconsider only if learning Rust becomes a goal, or if very large PDFs (hundreds of MB) matter. Keep the parser behind the small interface below so it can be swapped.
- **Python** is effectively ruled out.
  - In the browser it needs Pyodide, whose roadmap cites a 6.4 MB first download and 4–5 s to set up.
  - A Python server would break the browser-only, privacy-first decision.

### Parser interface (sketch)

```ts
// SourceId: the file, or the decoded stream of object N in revision R
type Span = { source: SourceId; start: number; end: number }

open(bytes) → { objects, xrefSections, revisions }
tokenize(source) → Token[]   // every token carries a Span
```

- **Spans name their buffer**, because an offset alone could refer to the file, a decoded content stream or an object stream.
- **Decoded sources link back to their raw stream's file span.** Compressed bytes don't map one-to-one to decoded bytes, so the hover chain steps from the operator to the whole raw stream.
- **Tokenize on demand.** Index objects and xref first, then tokenize an object or stream when it is needed. A 30 MB file could otherwise produce millions of token objects upfront.

## 8. Correctness checking (lightweight, not a full test suite)

- **In-app "compare" toggle**:
  - Draws pdf.js `getTextContent()` text positions as a second outline over our boxes.
  - Shows a badge counting glyphs where the two disagree.
  - The object list can show offsets from pasted `qpdf --show-xref` output next to ours.
- **One smoke test** (Vitest) on the known sample file (see §10): object offsets, the xref offset and the number of text items.
- **Not wanted:** a fixture corpus, a qpdf variant-generation script, or pixel-diff tests.

## 9. Stack and delivery

- React + TypeScript + Vite + Vitest
- `@tanstack/react-virtual` for the raw and decoded panes
- `pdfjs-dist` for rendering only
- Repo: **`sarunk03/pdf-xray`** (standalone; the name `pdf-inspector` is taken by Firecrawl)
- Runs locally (`npm run dev`) **and** auto-deploys to **GitHub Pages** on each push. Static site, fully client-side.
- **UI language: Thai**, with PDF terms kept in English (`Tj`, `xref`, `ToUnicode`, …). Terms link to the glossary artifact listed in §10.

## 10. Reference material (PDFGEN project docs)

- Glossary (about 95 terms in Thai, 6 categories): https://claude.ai/artifact/8CYLT3qWoQ8iU14yAXrB4K
- Interactive parser/lexer page: https://claude.ai/artifact/LnJkj7guDGupL4bSr4erhp
- **Known sample file** (expected values for the smoke test):
  - PDF 1.7, 691 bytes, 5 objects:
    - Catalog
    - Pages
    - Page (300×180 pt)
    - Font (Helvetica)
    - Content stream (134 bytes)
  - Offsets: obj1=9, obj2=58, obj3=115, obj4=250, obj5=323, xref=508
  - `qpdf --check`: no syntax errors
  - pdfjs-dist 4.10.38 `getOperatorList()`: 17 entries
  - `getTextContent()`: 3 items
    - "Hello PDF" `[28,0,0,28,24,136]`
    - "" (hasEOL)
    - "PDFGEN demo" `[12,0,0,12,24,40]`
- Byte-level rules to respect:
  - Each xref row is exactly 20 bytes.
  - Offsets are counted in **bytes**, not characters.
  - A stream's `/Length` excludes the end-of-line before `endstream`.
  - Thai text uses Type0 / Identity-H CID fonts with ToUnicode, so a hover must show both the CID bytes and the Unicode mapping.

## 11. Explicitly out of scope

- Anything about the PDFGEN generator
- Encrypted PDFs
- Decoding image streams (JPX, JBIG2, CCITT, DCT)
- Per-subpath-segment hover
- Real glyph outline boxes (later improvement only)
- A server or backend of any kind