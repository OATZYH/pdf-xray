# Implementation plan: pdf-xray

> Status: All 13 features built, 2026-12-17 (local only) · Last updated: 2026-12-17
> Inputs: [`architecture.md`](architecture.md), its [ADRs](adr/), and [`handoffs/first.md`](../handoffs/first.md) (cited as §n).
> Missing: SRS, use cases and UX foundations. Features trace to handoff sections instead of requirement IDs, and screens are described in words.

## 1. Overview

pdf-xray shows a rendered PDF page beside its raw data and links the two on hover. The plan is a walking skeleton followed by 13 features in four phases.

**Ordering priority:** riskiest first. The biggest risk is whether our boxes line up with pdf.js's pixels and point at the right bytes.

**First usable version:** the end of Phase 2. Your minimum is fully covered:

| Must include | Delivered by |
|---|---|
| Upload a PDF | FEAT-003 |
| Render page 1 | Walking skeleton |
| Hover a glyph to highlight the decoded stream and raw bytes | FEAT-001 |
| Breadcrumb | FEAT-001 |
| Click to pin | FEAT-002 |

## 2. Walking skeleton

**Done locally on 2026-12-17.** See the [scaffold notes](scaffold-notes.md).

- **Real:** resizable panes, `sample.pdf` drawn by pdf.js, and its bytes in the raw pane. The inspector worker receives the file and replies with its size and PDF version.
- **Stubbed:** parsing beyond the header, hover, the object tree and upload.
- **Done when:** type-check, test and build pass, and the production build works locally under `/pdf-xray/` with the Content Security Policy on.
- **Waiting for a go-ahead:** running it on GitHub Pages. The deploy workflow is written with the skeleton but can't be proven until the repo is pushed.

## 3. Epics and features

IDs are permanent. "Check with" names the fixture for manual checks; only `sample.pdf` is used in automated tests.

### Reading files (`pdf/syntax`, `pdf/filters`, `pdf/structure`)

| ID | Feature | Source | Parts touched | Check with |
|---|---|---|---|---|
| FEAT-003 | **Open your own PDF.** File picker, page switcher, xref streams, object streams, `/Prev` chains, split `/Contents`, and Flate (with PNG predictors), LZW, ASCII85, ASCIIHex and RunLength. Also the encrypted-file message, size warning, loop checks and decoded-size cap. | §5 | structure, filters, worker, ui | showcase, objstm, incremental |
| FEAT-011 | **Object tree and revisions.** Every xref section, free entries, redefined objects, and linearized files labelled correctly. | §4, §5 | structure, trace, ui | incremental, objstm |
| FEAT-012 | **Broken files.** Rebuild the xref by scanning, and label it "reconstructed". | §5 | structure, ui | broken-xref |

### Text (`pdf/fonts`, `pdf/content`)

| ID | Feature | Source | Parts touched | Check with |
|---|---|---|---|---|
| FEAT-001 | **Hover a letter, see its bytes.** Classic xref, Helvetica text, highlights at every layer, and the breadcrumb. | §2, §3 | all `pdf/` modules except filters; worker, protocol, render, ui | sample |
| FEAT-005 | **Thai and other fonts.** Two-byte codes, embedded CMaps and Unicode values, Type 3 fonts, with whole-operator highlights as the fallback. | §3, ADR-007 | fonts, content, ui | showcase page 1 |

### Graphics and annotations (`pdf/content`)

| ID | Feature | Source | Parts touched | Check with |
|---|---|---|---|---|
| FEAT-007 | **Paths, images and shading.** One item per painting operator, including inline images. | §3 | syntax, content, ui | showcase pages 2, 3 |
| FEAT-008 | **Nested form XObjects.** Each `Do` is an extra hop, and one byte range can match several items. | §5 | content, trace, ui | showcase page 3 |
| FEAT-009 | **Annotations and form fields.** | §5 | structure, content, trace, ui | showcase page 3 |
| FEAT-010 | **Overlapping and invisible items.** Alt+scroll through the stack, and dashed outlines for render mode 3, clipped, same-colour and hidden-layer content. | §3 | content, ui | showcase pages 1–3 |

### Linking and raw panes (`pdf/trace`, `ui`)

| ID | Feature | Source | Parts touched | Check with |
|---|---|---|---|---|
| FEAT-002 | **Pin, and hover in reverse.** Click to pin and scroll, Esc or empty space to unpin, and hover data to outline the page item. | §3 | trace, worker, ui | sample |
| FEAT-006 | **Large files and hex view.** Hex toggle, collapsed binary runs, and scrolling that reaches the end of a 30 MB file. ADR-006 is decided here. | §4 | worker, ui | any file of about 30 MB |
| FEAT-013 | **Pretty-printed stream.** One operator per line, with highlights still working. | §4 | syntax, ui | showcase |

### Checking (`render`)

| ID | Feature | Source | Parts touched | Check with |
|---|---|---|---|---|
| FEAT-004 | **Compare toggle.** pdf.js text positions over ours, a mismatch count, and pasted qpdf offsets. | §8 | render, ui | sample, showcase |

## 4. Build sequence

1. **Phase 1, prove the idea:** skeleton, FEAT-001, FEAT-002
2. **Phase 2, real files:** FEAT-003, FEAT-004, FEAT-005, FEAT-006
3. **Phase 3, the rest of the page:** FEAT-007, FEAT-008, FEAT-009, FEAT-010
4. **Phase 4, file structure in depth:** FEAT-011, FEAT-012, FEAT-013

FEAT-004 comes before FEAT-005 so the compare toggle can check the font work. Red marks the riskiest features.

```mermaid
graph LR
    skeleton["Walking skeleton"] --> f1["FEAT-001<br/>Hover a letter"]
    f1 --> f2["FEAT-002<br/>Pin and reverse"]
    f1 --> f3["FEAT-003<br/>Open any PDF"]
    f3 --> f4["FEAT-004<br/>Compare"]
    f3 --> f5["FEAT-005<br/>Thai and other fonts"]
    f4 -->|"checks"| f5
    f2 --> f6["FEAT-006<br/>Large files, hex"]
    f3 --> f6
    f3 --> f7["FEAT-007<br/>Paths and images"]
    f7 --> f8["FEAT-008<br/>Form XObjects"]
    f2 --> f8
    f8 --> f9["FEAT-009<br/>Annotations"]
    f7 --> f10["FEAT-010<br/>Overlaps, invisible"]
    f3 --> f11["FEAT-011<br/>Tree, revisions"]
    f3 --> f12["FEAT-012<br/>Broken files"]
    f2 --> f13["FEAT-013<br/>Pretty print"]

    classDef risk fill:#c0392b,stroke:#7b241c,color:#fff
    class f1,f3,f5 risk
```

## 5. First slice: FEAT-001

**Flow:** open the app, hover a letter on the sample page, and follow it down to the file's bytes. It tests the riskiest idea on the simplest file.

**Done when:**

- Hovering the "H" in "Hello PDF" strongly highlights decoded offset 82 and the `Tj` at 93–95 (end exclusive).
- This stream has no filter, so the raw pane highlights the same "H" at file byte 438.
- The breadcrumb leads through object 5, page object 3 and xref row 5 to byte 323. The outer layers get the lighter highlight.
- Hovering empty space highlights nothing.
- The smoke test finds offsets 9, 58, 115, 250 and 323, xref offset 508, and the strings "Hello PDF" and "PDFGEN demo".

**Input to `ui-design`:** the main split screen (§4 layout) in loading, idle, hover and error states, including the two highlight strengths and the breadcrumb. There are no screen IDs, because no UX document exists.

**Input to `detailed-design`:**

- The `Span`, `SourceId`, `Item` and chain types
- The `parse(bytes)` interface and the document it returns
- The worker messages `open`, `getPage` and `trace`
- The widths JSON format generated from the AFM files

## 6. Engineering foundations

- [x] Strict TypeScript and pinned library versions
- [x] A check that `pdf/` never imports React, pdf.js or browser APIs
- [x] Vitest with the one smoke test
- [ ] GitHub Actions workflow: type-check, test, build, then deploy to Pages (written; unproven until pushed)
- [x] Content Security Policy, added to `index.html` by the production build
- [x] Adobe Core14 AFM files, unmodified, beside their APAFML licence, and a build script that generates the widths JSON
- [x] Thai UI strings in one file, and a reusable link from PDF terms to the glossary
- [x] PDFs marked as binary in Git, so line-ending changes can't shift offsets

## 7. Build results

| Check | Result |
|---|---|
| Text positions against pdf.js: `showcase.pdf`, and its object-stream and broken-xref variants | Every character matches. The incremental variant was last compared before FEAT-008, when only form XObject text was missing. |
| Text positions against pdf.js, page 1 of 12 macOS system PDFs | 11 match fully. The Hindi licence differs on 6 of 2,891 characters. |
| Parser on 400 macOS system PDFs | No crashes. 5 are gzip files, and are reported as not being PDFs. |
| Parser on 2,800 randomly damaged files | No crashes or hangs |
| `showcase-broken-xref.pdf` | Finds the bad `startxref` and rows 3 and 10, and rebuilds all 53 objects |

These were manual checks with throwaway scripts. Only the smoke test is in the repo (ADR-008).

**Known limits**

- Paths, images and shadings have no automatic comparison. Their boxes were checked by eye on the showcase file.
- A tiling pattern's own content isn't broken into items, and neither are the drawings inside Type 3 glyphs.
- "Clipped" and "same colour" are judged from bounding boxes, so they can be wrong for irregular shapes.
- A rebuilt file is shown as one revision, using the last copy of each object.

## 8. Risks and assumptions

- **Limited tests.** Only the sample file is tested automatically. Later features rely on the showcase files, the compare toggle and checks by eye; paths and images have no comparison at all.
- **Pages is unproven until the first push.** The base path and security policy may need fixes then.
- **No large fixture in the repo.** FEAT-006 was checked with a generated 33 MB file.
- **Not planned:** dedicated views for bookmarks, XMP metadata and `/ActualText`. The showcase file contains them, but the handoff doesn't ask for them. They will still show up as raw objects.
- Phases 3 and 4 may be reordered as we learn from real files.
