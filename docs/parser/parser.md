# The parser

> Status: Draft · Last updated: 2026-12-18
> Related: [ADR-003](adr/003-hand-written-typescript-parser.md) (why it is hand-written), [ADR-004](adr/004-spans-and-sources.md) (spans), [architecture §5](architecture.md#5-building-block-view)

This page explains how `src/pdf/` turns the bytes of a PDF into something the UI can highlight. It also records what we found when we looked for an existing library that could do the same job.

## 1. What it uses

The parser is our own TypeScript code. It has one runtime dependency:

| Dependency | Used for | Where |
|---|---|---|
| [`fflate`](https://github.com/101arrowz/fflate) | Raw inflate (zlib/deflate) for `FlateDecode` | `src/pdf/filters/flate.ts` |

Everything else, from the lexer to the content-stream interpreter, is written here. `pdfjs-dist` is used only by `src/render/` to draw pixels ([ADR-002](adr/002-pdfjs-for-pixels-only.md)), and nothing under `src/pdf/` may import it.

We wrote our own because the tool needs one thing that general PDF libraries don't give us: **every token, value and item must know the exact bytes it came from**, through every layer of the file (see §5).

## 2. The layers

```mermaid
graph TB
    bytes["File bytes<br/>(Uint8Array)"]
    syntax["syntax/<br/>lexer + object parser"]
    structure["structure/<br/>header, xref, trailers,<br/>revisions, pages"]
    filters["filters/<br/>Flate, LZW, ASCII85,<br/>ASCIIHex, RunLength, predictors"]
    content["content/<br/>statements + interpreter"]
    fonts["fonts/<br/>char codes, widths, CMaps"]
    trace["trace/<br/>item ⇄ bytes chains"]
    api["parse(bytes)<br/>src/pdf/index.ts"]

    bytes --> syntax --> structure
    structure --> filters
    filters -->|"decoded stream<br/>(a new Source)"| syntax
    structure --> content
    fonts --> content
    content --> trace
    structure --> trace
    trace --> api
```

`parse(bytes)` in `src/pdf/index.ts` is the only entry point. It builds a `PdfStructure` and reads the page list. Everything after that is read when asked for: a page is interpreted the first time it's requested, and the five most recent pages are cached.

### 2.1 `syntax/`: bytes to tokens to values

**`span.ts`** defines the core idea. A `Span` is `{ source, start, end }`, a half-open byte range `[start, end)`. `source` says *which* buffer the offsets refer to: the file itself, or the decoded bytes of one stream (`{ kind: 'decoded', obj, gen, revision }`). Offset 42 alone is ambiguous, but a span is not.

**`lexer.ts`** splits one `Source` into tokens: numbers, names, strings, keywords, and the delimiters `[ ] << >>`. Each token carries its `start` and `end`. Strings go further: `StringBytes` records, for each decoded byte, where it was written in the source. So an escape such as `\101` is one decoded byte that covers four source bytes, and a highlight on one glyph lands on exactly the right characters. `pos` can be moved freely, which lets the structure layer jump to any offset the xref gives.

**`rows.ts`** cuts a source into the display rows of the raw panes, with indents, and collapses runs of binary data into one row.

**`objects.ts`** reads tokens into values (`PdfNumber`, `PdfName`, `PdfDict`, `PdfStream`, `PdfRef` and the rest). Each value's span runs from its first token to its last. `5 0 R` becomes one `PdfRef` covering all three tokens. A stream records two spans: the whole object, and its `data`, which is the raw bytes between `stream` and `endstream`. Nesting deeper than 200 levels is treated as damage.

### 2.2 `structure/`: finding objects

`PdfStructure` (`document.ts`) works like a reader who starts at the end of the file:

1. **`header.ts`** reads `%PDF-x.y`.
2. **`xref.ts`** finds the last `startxref` and the offset it gives, then reads the classic `xref` table there. **`xref-stream.ts`** handles the compressed form (PDF 1.5+).
3. It follows `/Prev` to older sections. Each incremental update is a *revision*: 1 is the original file, and each update adds one. Linearized files are detected, so their two sections aren't mistaken for an edit.
4. If the xref is missing or points at the wrong places, **`rebuild.ts`** scans the whole file for `n g obj` and builds a replacement. The result is labelled `reconstructed`, and the file's own xref is kept for display.

Objects are read **on demand**. `object(num)` looks up the xref entry and parses the object at that offset. An object inside an object stream is read by decoding the container stream and parsing from there, so its span points into the decoded source, not the file. A placeholder is cached before reading, which stops an object that needs itself (such as a `/Length` that refers to its own stream) from looping forever.

**`pages.ts`** walks the page tree, with cycle checks, and gives each page its content streams, resources and boxes. **`tree.ts`** builds the object tree shown in the UI.

Problems such as a bad `startxref` or a wrong `/Length` are recorded in `structure.problems`, and reading carries on.

### 2.3 `filters/`: decoding streams

`decode.ts` applies a stream's filters in order. Each step writes into an `Output` capped at 128 MB, which stops a decompression bomb. If a filter fails partway, the bytes recovered so far are kept and the stream is marked `damaged`. Image filters such as `DCTDecode` are never decoded. Decoding stops there and records `stoppedAt`.

The decoded bytes become a **new `Source`** with a `decoded` id. The lexer then runs over that source exactly as it does over the file, so content streams and object streams get real offsets of their own.

For a filtered stream, compressed bytes don't map one-to-one to decoded bytes, so the step back from decoded to raw highlights the whole raw stream. An unfiltered stream is the same bytes, so the mapping is exact.

### 2.4 `content/`: running a page

**`statements.ts`** reads content streams into `Statement`s: operands, then an operator, with spans for both. A page's streams are read as one sequence, because an operator's operands may sit in one stream and the operator in the next. In that case the statement holds several spans. Inline images (`BI … ID … EI`) become one statement.

**`interpreter.ts`** runs the statements without drawing anything. It tracks the graphics state (CTM, clip, colours, line width) and the text state (font, size, spacing, matrices), and saves and restores it on `q` and `Q`. For every glyph, path, image, shading and annotation it emits an `Item` with:

- a `quad` in PDF user space, so rotated text fits;
- `spans` (its own bytes and its operator) and `statement` (the whole operation);
- `via`, the `Do` calls that led here, because one form XObject can be drawn many times;
- `confidence` (`exact`, `approximate` or `operator-only`) and an `invisible` reason, if any.

Limits on items (300,000) and form depth (24) stop a hostile file from filling memory.

### 2.5 `fonts/`: splitting strings into glyphs

`font.ts` loads a font dictionary and splits a string's bytes into character codes, each with its own byte range, width and Unicode text. `composite.ts` handles Type 0 (CID) fonts, `cmap.ts` parses ToUnicode and embedded CMaps, and `standard.ts` holds the standard 14 fonts and the built-in encodings. Only Identity and embedded CMaps are supported ([ADR-007](adr/007-cmap-support.md)).

### 2.6 `trace/`: the chain in both directions

`trace.ts` builds the chain from an item down to the file: glyph → operator → form → content stream → page → pages → catalog → object stream → xref row → trailer → `startxref` → header. Each step carries spans, and the nearest layer is marked `isStrong`.

`traceAt` goes the other way. Given one byte in any source, it returns the chain for that byte and every item on the current page that comes from it.

## 3. A worked example

Take one glyph drawn by `(Hi) Tj` in a Flate-compressed content stream of object 5:

1. `PdfStructure` reads `startxref`, the xref table and the trailer, and finds object 5's offset.
2. `objects.ts` parses `5 0 obj << /Length … /Filter /FlateDecode >> stream … endstream`. The stream's `data` span covers the compressed bytes in the file.
3. `filters/` inflates them into a new source, `decoded 5.0.1`.
4. `statements.ts` lexes that source and yields `Tj` with the string operand `(Hi)`, whose span is (say) `[120, 124)` in `decoded 5.0.1`.
5. `interpreter.ts` asks the font to split `Hi` into two codes. The glyph `H` gets the span `[121, 122)` (the byte inside the parentheses) plus the `Tj` operator span.
6. On hover, the UI highlights those bytes at once. `trace()` then adds the outer layers: the whole stream object in the file, its xref row, the trailer, and so on.

## 4. Design choices worth knowing

- **One span per token, always.** Every layer uses the same mechanism, so there is no second way to get offsets wrong ([ADR-004](adr/004-spans-and-sources.md)).
- **Lazy by default.** Opening a 30 MB file reads only the xref and trailers. Objects, streams and pages are parsed when something asks for them.
- **Honest labels.** Anything we can't map exactly is marked `approximate`, `operator-only` or `reconstructed`, never `exact`.
- **No browser APIs.** The parser runs in Node and can be stepped through in a debugger. Lint and `tsconfig.pdf.json` enforce this.
- **Replaceable.** Another parser could take over by returning the same `PdfDocument` from `parse(bytes)`.

## 5. Research: is there a library that already does this?

Checked on 2026-12-18 to follow up ADR-003, which says the libraries checked then (pdf.js, pdf-lib, lopdf) are not known to expose token offsets. This round looked for any PDF library whose tokens carry byte offsets.

**Method and limits.** Web search and the libraries' documentation pages only. None of these libraries was installed or run, and the search can't have found every candidate.

### Libraries whose tokens carry offsets

| Library | Language | What it offers | What's missing for us |
|---|---|---|---|
| [pdf_tokenizer](https://docs.rs/pdf-tokenizer/latest/pdf_tokenizer/) | Rust | Zero-copy tokenizer. Every byte, whitespace and comments included, belongs to exactly one token, so the tokens rejoin into the input. Each token has a kind, an offset and its bytes. | A tokenizer only: no objects, xref or streams |
| [pdf0/syntax](https://pkg.go.dev/github.com/mgilbir/pdf0/syntax) | Go | Lexer, parser and serializer. A token records its first byte and the byte just past its last, the same `[start, end)` convention as our `span.ts`. | Syntax layer only, as far as the docs show |
| [romalor/pdflib](https://pkg.go.dev/gitlab.com/romalor/pdflib/parser) | Go | Tokens carry a byte offset. | Unclear from the docs whether it builds objects |
| [slurp](https://github.com/vojtechrichter/slurp) | PHP | Every token knows its byte offset. | PHP doesn't run in the browser |
| pdfminer.six | Python | Its [tokenizer tests](https://sources.debian.org/src/pdfminer/20200726-1/tests/test_pdfminer_psparser.py) expect `nexttoken()` to return `(offset, token)` pairs. | Inferred from tests, not confirmed in docs. Offsets aren't kept on parsed objects |
| [iText PdfTokenizer](https://api.itextpdf.com/iText/java/9.1.0/com/itextpdf/io/source/PdfTokenizer.html) | Java | The current position can be read while tokenizing. | Positions aren't attached to the resulting objects |

### Tools rather than libraries

- **010 Editor PDF template.** Didier Stevens' [template](https://blog.didierstevens.com/2010/09/03/pdftemplate/) maps the byte ranges of PDF structures in a hex editor, and is aimed at malformed files. It's a desktop tool, not something we can call, and the post dates from 2010.
- **Kaitai Struct.** A [formats issue](https://www.github.com/kaitai-io/kaitai_struct_formats/issues/611) notes that PDF is hard to describe in Kaitai, because it's read from the end of the file through an index of offsets.
- **qpdf.** It records offsets in error messages, and we compare against `qpdf --show-xref` output by hand. We found no public API that gives token offsets.

### Conclusion

Libraries with offset-carrying tokens exist, but each covers only what our `syntax/` layer does. None of them carries spans through decoded streams, object streams, and content-stream operators back to file bytes, which is the core of pdf-xray. The closest candidates are in Rust and Go, so they would need to be compiled to WebAssembly, the option ADR-003 already scored lower (7.4 against 8.8).

ADR-003's decision still stands. These findings correct the context: some tokenizers *do* expose offsets, but nothing covers the layers above them.

**Worth trying, if anyone wants to check by hand:** run pdfminer.six's tokenizer over `fixtures/sample.pdf` and compare its offsets with our lexer's.
