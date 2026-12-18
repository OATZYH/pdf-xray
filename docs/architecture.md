# Architecture: pdf-xray

> Status: Draft · Last updated: 2026-12-17 · Author: Sarun, with Claude
> Source: [`handoffs/first.md`](../handoffs/first.md) (cited below as "handoff §n"). There is no SRS, so drivers are stated in prose.

## 1. Introduction and goals

pdf-xray is a learning tool that shows how a PDF file is put together. The user opens a PDF and sees the rendered page beside its raw data. Hovering any item on the page highlights the matching data at every layer, from the content-stream operator down to byte offsets in the file. The link also works in the other direction.

**Quality goals, in priority order** (confirmed 2026-12-17):

1. **Accuracy.** A highlight points at exactly the bytes that produced the item. When that isn't possible, the UI says so.
2. **Clarity.** The parser is study material, so it must be easy to read and step through.
3. **Hover speed.** The tool stays responsive on files up to about 30 MB.

When these conflict, the higher one wins. An optimisation that makes the parser harder to read needs a measurement to justify it.

## 2. Constraints

| Constraint | Effect on the design |
|---|---|
| Runs entirely in the browser; the PDF never leaves the machine | No backend, uploads or analytics |
| Hosted on GitHub Pages | Static files only, and no custom HTTP headers |
| pdf.js draws pixels only | Geometry and byte mapping are our own code |
| Parser hand-written in TypeScript | No PDF parsing library; `fflate` is used only for inflate |
| React, TypeScript, Vite, Vitest | Fixed stack |
| Thai UI, PDF terms in English | UI strings are kept apart from PDF terms |
| Light testing | One smoke test plus an in-app compare toggle |

**Assumptions:** one developer, desktop browsers with a mouse, and a 30 MB design target. Larger files open after a warning.

**Out of scope:** encrypted PDFs, decoding image streams, per-segment path hover, real glyph outlines, and anything about the PDFGEN generator.

## 3. Context and scope

```mermaid
graph TB
    user["Learner<br/>(person)"]
    file["PDF file<br/>(on the user's machine)"]
    system["<b>pdf-xray</b><br/>Links rendered items to<br/>the bytes behind them"]
    pages["GitHub Pages<br/>(static hosting)"]
    glossary["Glossary page<br/>(external link)"]

    user -->|"Opens, hovers, pins"| system
    file -->|"Read locally"| system
    pages -->|"Serves the app"| system
    system -->|"Links PDF terms"| glossary

    classDef person fill:#08427b,stroke:#052e56,color:#fff
    classDef internal fill:#1168bd,stroke:#0b4884,color:#fff
    classDef external fill:#666,stroke:#444,color:#fff
    class user person
    class system internal
    class file,pages,glossary external
```

The only network traffic is loading the app's own files. `qpdf --show-xref` output is pasted in by hand for comparison; the app never calls qpdf.

## 4. Solution strategy

- A static single-page app with no backend ([ADR-001](adr/001-browser-only-static-app.md)).
- pdf.js draws the page, and our own interpreter works out where each item is and which bytes produced it ([ADR-002](adr/002-pdfjs-for-pixels-only.md)).
- The parser is hand-written TypeScript with no browser dependencies ([ADR-003](adr/003-hand-written-typescript-parser.md)). [The parser](parser.md) walks through its layers and the library research behind that choice.
- Every token carries a span that names its buffer, and every decoded buffer knows where it came from ([ADR-004](adr/004-spans-and-sources.md)).
- A Web Worker owns the parsed structure. The UI holds copies of the bytes it displays and the geometry of the current page ([ADR-005](adr/005-worker-owns-structure.md)).
- The raw panes scroll within bounded windows, because a full hex dump is taller than browsers allow ([ADR-006](adr/006-bounded-scroll-windows.md)).
- Text is split into glyphs for Identity and embedded CMaps only ([ADR-007](adr/007-cmap-support.md)).
- Testing stays light ([ADR-008](adr/008-light-testing.md)).

## 5. Building block view

### Runtime units

```mermaid
graph TB
    user["Learner"]

    subgraph browser["Browser tab"]
        ui["UI<br/>[React, main thread]<br/>panes, overlay, hit-testing"]
        inspector["Inspector worker<br/>[TypeScript]<br/>parser and interpreter"]
        pdfjs["pdf.js API<br/>[main thread]<br/>draws to canvas"]
        pdfjsw["pdf.js worker<br/>[vendor code]"]
    end

    pages["GitHub Pages"]

    user -->|"Hover, click"| ui
    ui -->|"Open, get page, trace"| inspector
    inspector -->|"Index, geometry, chains"| ui
    ui -->|"Render page"| pdfjs
    pdfjs -->|"Own copy of the file"| pdfjsw
    pages -->|"Static files"| ui

    classDef person fill:#08427b,stroke:#052e56,color:#fff
    classDef container fill:#1168bd,stroke:#0b4884,color:#fff
    classDef external fill:#666,stroke:#444,color:#fff
    class user person
    class ui,inspector container
    class pdfjs,pdfjsw,pages external
```

The inspector and pdf.js never talk to each other. They meet only in the UI, where our boxes are drawn over pdf.js's canvas.

### Source modules

```mermaid
graph LR
    ui["ui"] --> render["render<br/>(pdf.js adapter)"]
    ui --> protocol["protocol<br/>(message types)"]
    worker["worker"] --> protocol
    worker --> trace["pdf/trace"]
    trace --> content["pdf/content"]
    trace --> structure["pdf/structure"]
    content --> fonts["pdf/fonts"]
    content --> structure
    fonts --> structure
    structure --> filters["pdf/filters"]
    structure --> syntax["pdf/syntax"]
    content --> syntax
```

| Module | Responsibility |
|---|---|
| `pdf/syntax` | Spans, sources, lexer and object parser. Also handles inline images (`BI … ID … EI`). |
| `pdf/filters` | Flate (via `fflate`), PNG predictors, LZW, ASCII85, ASCIIHex, RunLength |
| `pdf/structure` | Header, xref tables and streams, trailers, object streams, revisions, xref rebuilding, pages, and the object tree |
| `pdf/fonts` | Splits string bytes into character codes; supplies widths, ascent/descent and Unicode values |
| `pdf/content` | The interpreter. Tracks graphics and text state and emits items with geometry and spans. |
| `pdf/trace` | Builds the chain for an item or byte offset, in both directions |
| `worker` | Thin message handler around `pdf/*`; holds the open document |
| `protocol` | Request and response types shared by both threads |
| `render` | The only module that imports `pdfjs-dist`. Draws pages, exposes the viewport transform, and supplies `getTextContent()` for the compare toggle. |
| `ui` | Panes, overlay, object tree, breadcrumb, and hover/pin state |

**Dependency rule:** nothing under `pdf/` imports React, pdf.js or browser APIs. The parser can then run and be stepped through in Node, and could be replaced later behind its single entry point, `parse(bytes)`.

### Core data model

```ts
type SourceId =
  | { kind: 'file' }
  | { kind: 'decoded'; obj: number; gen: number; revision: number }

type Span = { source: SourceId; start: number; end: number }  // [start, end), in bytes

type Item = {
  id: number                 // paint order on the page
  kind: 'glyph' | 'path' | 'image' | 'shading' | 'annotation'
  op: string
  quad: Quad                 // four corners in PDF user space, so rotated text fits
  clip: Box                  // bounding box of the clip path in force
  spans: Span[]              // nearest layer: this item's own bytes, and its operator
  statement: Span[]          // the whole operation, operands included
  via: Via[]                 // the Do calls or annotation that led here, outermost first
  confidence: 'exact' | 'approximate' | 'operator-only'
  invisible: 'render-mode' | 'clipped' | 'same-colour' | 'hidden-layer' | 'hidden-annotation' | null
  obj: number | null         // the font, image, shading or annotation object
}
// plus `glyph` details for glyphs, or a short `description` for the rest
```

Four cases shape this model:

- **`/Contents` can be an array of streams.** An operator's operands may be in one stream and the operator in the next, so an item has a list of spans. Each stream stays its own source, so offsets remain real.
- **A form XObject can be drawn many times.** One byte range can therefore produce many items, and data-to-page lookup returns a list. `via` tells the copies apart.
- **An object can live inside an object stream.** Its chain goes from the object, to the decoded object stream, to that stream's raw bytes in the file.
- **Compressed bytes don't map one-to-one to decoded bytes.** For a filtered stream, the step from decoded to raw covers the whole stream. An unfiltered stream maps exactly.

## 6. Runtime view

### Opening a file

```mermaid
sequenceDiagram
    actor User
    participant UI
    participant W as Inspector worker
    participant P as pdf.js

    User->>UI: Choose a PDF
    UI->>W: open(copy of bytes)
    W->>W: Read trailers, xref, revisions
    alt File is encrypted
        W-->>UI: Not supported
        UI-->>User: Clear message, stop
    else File can be read
        W-->>UI: Object index, revisions, row index
        par Draw pixels
            UI->>P: getDocument(second copy), render page 1
            P-->>UI: Canvas and viewport
        and Work out geometry
            UI->>W: getPage(1)
            W->>W: Decode, tokenize, interpret
            W-->>UI: Items and decoded streams
        end
        UI-->>User: Page with hover enabled
    end
```

### Hovering and pinning

```mermaid
sequenceDiagram
    actor User
    participant UI
    participant W as Inspector worker

    User->>UI: Move pointer over the page
    UI->>UI: Convert to PDF space, find topmost item
    UI-->>User: Strong highlight on operator and bytes
    UI->>W: trace(item id)
    W-->>UI: Chain from object to raw bytes
    UI-->>User: Light highlight on outer layers, breadcrumb
    User->>UI: Click
    UI-->>User: Pin selection, scroll both raw panes
```

The strong highlight needs no round trip, because the UI already holds the page's items and their spans. The outer chain arrives a moment later. The UI ignores a reply if the pointer has since moved on.

Hovering in a raw pane works in reverse: the UI sends `traceAt(source, offset)` and gets back the chain plus every item it produced on the current page.

## 7. Deployment view

There is one deployed environment, production on GitHub Pages. Each push to `main` type-checks, runs the smoke test, builds, and deploys. A failure at any step blocks the deploy.

- The site is served under `/pdf-xray/`, so Vite's `base` and every worker and asset URL must include that path.
- The build copies pdf.js's `cmaps`, `standard_fonts`, `wasm` and `iccs` folders, about 4 MB in total and fetched only when needed. pdf.js uses them to draw the page; our parser doesn't read them.

## 8. Cross-cutting concepts

**Honest labelling.** Every item carries a confidence level, and the UI shows anything below `exact`. Rebuilt xrefs are marked "reconstructed". This is how the accuracy goal survives files we only partly understand.

**Coordinates.** Items are stored in PDF user space. One function in `render` converts between that and screen pixels using pdf.js's viewport, which already accounts for zoom, rotation and the crop box.

**Invisible content.** Render mode 3 is exact. Clipping uses the clip path's bounding box, and same-colour detection compares the fill with what was painted underneath, so both are `approximate`.

**Errors.** The inspector and pdf.js fail independently. If pdf.js can't draw a page, the raw panes still work; if our interpreter fails on a page, the pixels still show. A parse error is attached to its span and shown in place, and parsing continues where it can.

**Untrusted input.** A PDF may be malformed or hostile.
- `/Prev` chains, the page tree and nested XObjects are checked for cycles.
- Decoded streams have a size cap, to stop decompression bombs.
- The worker can be terminated if it hangs.
- PDF text is rendered as text, never as HTML.
- JavaScript inside PDFs is not run.

**Privacy.** A Content Security Policy in a `<meta>` tag limits the page's connections to the app's own origin. It does not cover the two workers: a test showed a worker can still reach other origins, and covering workers needs a header GitHub Pages can't send. For worker code, privacy rests on our code and pdf.js making no outside requests.

**Performance.** Objects are indexed at open, then tokenized only when needed. Page geometry is cached for recently viewed pages. Start with plain objects, and move to packed arrays only if a measurement calls for it.

**UI state.** `Viewer` holds the page, the hover selection and the pinned selection. Every pane derives its highlights from that one selection, so they can't disagree. No state library is needed.

**Testing.** Vitest runs the one smoke test. There is no E2E framework and no coverage target. The compare toggle is for checking geometry by eye. See [ADR-008](adr/008-light-testing.md).

## 9. Architecture decisions

| ADR | Decision | Status |
|---|---|---|
| [001](adr/001-browser-only-static-app.md) | Browser-only static app on GitHub Pages | Accepted |
| [002](adr/002-pdfjs-for-pixels-only.md) | pdf.js for pixels, own interpreter for geometry | Accepted |
| [003](adr/003-hand-written-typescript-parser.md) | Hand-written TypeScript parser | Accepted |
| [004](adr/004-spans-and-sources.md) | Spans that name their source | Accepted |
| [005](adr/005-worker-owns-structure.md) | Worker owns structure, UI holds bytes and geometry | Accepted |
| [006](adr/006-bounded-scroll-windows.md) | Bounded scroll windows in the raw panes | Accepted |
| [007](adr/007-cmap-support.md) | Identity and embedded CMaps only | Accepted |
| [008](adr/008-light-testing.md) | One smoke test plus in-app comparison | Accepted |

"Accepted" means you decided it in the handoff or on 2026-12-17. ADR-006 was decided while building FEAT-006.

## 10. Quality scenarios

The timings are targets. Measured on 2026-12-17 with a generated 33 MB file of 200,000 objects: about 2 s to open, highlights in 7–21 ms, and the full chain in 11–28 ms.

| Goal | Scenario |
|---|---|
| Accuracy | On the sample file, object offsets are 9, 58, 115, 250 and 323, and the xref offset is 508. |
| Accuracy | Hovering one Thai letter in an Identity-H font highlights its two CID bytes and shows the Unicode mapping. |
| Accuracy | An item we can't map exactly is never shown as exact. |
| Clarity | The parser runs in Node with no browser, React or pdf.js. |
| Speed | The strong highlight appears within 50 ms of the pointer moving, and the full chain within 150 ms. |
| Speed | A 30 MB file shows its object index within 3 seconds on a recent laptop. |
| Privacy | After the app loads, opening a PDF sends no request outside the app's own origin. |

## 11. Risks and technical debt

| Risk | Why it matters | Response |
|---|---|---|
| The smoke test covers little | The sample has a classic xref and one simple font. It exercises no object streams, predictors, CID fonts or nested XObjects, yet accuracy is the top goal. | Accepted in ADR-008. Check the showcase files in `fixtures/` by hand, use the compare toggle on real files, and add a test for a bug when one appears. |
| Our geometry may drift from pdf.js's pixels | The two interpret the file separately, most likely differing on substituted fonts, Type 3 fonts and generated annotation appearances. | The compare badge counts text mismatches. Paths and images have no automatic check. |
| pdf.js may repair a broken file differently | The pixels and our structure could come from different objects. | Mark the file "reconstructed" and warn that the two may disagree. |
| Linearized files look like they have several revisions | They have two xref sections without ever being edited. | Detect the linearization dictionary and label the sections accordingly. |
| Memory use | Three copies of the file exist: about 90 MB for a 30 MB file, before decoded data. | Accepted in ADR-005; warn on larger files. |
| Library versions have moved on | The handoff's pdf.js figures come from 4.10.38, and npm's latest is 6.5.438. | Pin the version, and don't assert on pdf.js's operator count. |

**About the smoke test**

- **The text-item count.** The handoff's count of 3 comes from pdf.js and includes an empty end-of-line item that pdf.js adds. Our parser should find the two visible strings, so the test should assert those.
