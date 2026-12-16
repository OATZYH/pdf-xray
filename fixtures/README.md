# pdf-xray test fixtures

All files were checked with `qpdf --check` and load in pdfjs-dist 4.10.38. Regenerate them with
`python3 build_showcase.py && python3 make_variants.py` (needs fontTools, uharfbuzz, Pillow, qpdf).

| File | Bytes | What it tests |
|---|---|---|
| sample.pdf | 691 | The original minimal file. Smoke-test values: obj 1–5 at 9/58/115/250/323, xref at 508 |
| showcase.pdf | 30606 | 3 pages covering the components below. Classic xref table, one free entry |
| showcase-objstm.pdf | 29593 | Same content with most objects inside an /ObjStm and a /XRef stream. qpdf **renumbered** the objects; all filters are kept |
| showcase-incremental.pdf | 32521 | showcase.pdf + revision 2: objects 18 (page 1), 23 (content stream, now Flate) and 54 (/Info) redefined; object 55 (annotation) is new; trailer has /Prev |
| showcase-broken-xref.pdf | 30606 | startxref is 37 bytes off and xref rows for objects 3 and 10 point 5 bytes too far. Readers must rebuild the xref |

Key objects in showcase.pdf: Catalog 53, Info 54, Pages 17, pages 18/19/20, page 1 contents [22 23], page 2 contents 29, page 3 contents 36, free object 21. xref at byte 29346.

## Page 1: text and fonts

- Standard-14 fonts (Helvetica, Helvetica-Bold, Times-Roman, Times-Italic, Courier) (Type1, WinAnsiEncoding)
- Text operators Tj, TJ (kerning), ', " (content stream A)
- Text state Tc, Tw, Tz, Ts, TL, Tr 0/1/2 (content stream A)
- Literal string escapes \( \) \\ \101 and a hex string <...> (content stream A)
- Rotated text via cm (content stream A)
- Thai text in an embedded subset TrueType font (Type0, Identity-H, ToUnicode) (content stream B)
- Type3 font with two glyph procedures (star, diamond) (content stream B)
- White-on-white hidden text (content stream B)
- Page /Contents is an ARRAY of two streams: Flate + ASCIIHex (page 1)

## Page 2: table, equations, images

- JPEG image XObject (DCTDecode) with an invisible OCR text layer (Tr 3) on top (/Im1)
- RGB image with soft mask (/SMask), FlateDecode + PNG predictors 15 (Sub/Up rows) (/Im2)
- Indexed colour image, 2 bits per pixel, LZWDecode (/Im3)
- Stencil image mask (/ImageMask true), RunLengthDecode, painted with the fill colour (/Im4)
- Inline image BI ... ID ... EI with abbreviated keys and /AHx filter (content stream)
- Image clipped by a circular path (W n) (content stream)
- Table built from filled rects, stroked grid lines and cell text (content stream)
- Equations: Times-Italic + Symbol font, superscript via Ts, fraction bars and radical overline as paths (content stream)
- Marked content /Span << /ActualText (UTF-16BE) >> BDC ... EMC (content stream)

## Page 3: graphics, forms, annotations, layers

- Form XObject (LZWDecode) used twice, with a nested form XObject inside (/Badge, /Dot)
- Bezier curves, dash patterns, line caps and joins (content stream)
- Fill rules: B, f (nonzero) vs f* (even-odd) (content stream)
- Transparency: ExtGState with /ca /CA /BM Multiply (/GS1)
- Axial shading (ShadingType 2, FunctionType 2) clipped with W n (/Sh1)
- Optional content group (layer) via /OC BDC ... EMC and /OCProperties (/MC0)
- Page content uses a filter chain [/ASCII85Decode /FlateDecode] (page 3)
- Annotations: Link /URI, Link /Dest (GoTo), Text (sticky note), Square with /AP (/Annots)
- Interactive form (AcroForm): text field and checkbox widgets with appearance streams (/AcroForm)

## Document level

- Document outline (bookmarks), one title in UTF-16BE Thai (/Outlines)
- XMP metadata stream (uncompressed) and an /Info dictionary (/Metadata, /Info)
- Free xref entry: object 21 is unused (gen 1), linked from entry 0 (xref)
- Binary comment on line 2 (%âãÏÓ) and a classic xref table (header, xref)

## Filters used

FlateDecode (most streams), ASCIIHexDecode (page 1 stream B), [ASCII85Decode FlateDecode] chain (page 3), LZWDecode (form XObject, indexed image), RunLengthDecode (stencil mask), DCTDecode (JPEG), Flate + PNG predictor 15 (RGB image), /AHx inline image, and uncompressed streams (Type3 glyphs, XMP).

## Notes

- Thai: HarfBuzz splits สระอำ into nikhahit + sara aa. One ToUnicode table can't map that pair back to one character, so the generator puts the precomposed sara am glyph back. pdf.js extracts the line exactly. Poppler's pdftotext reorders some marks with its own heuristic.
- The equations' /ActualText is ignored by pdf.js's text layer (it returns the pieces). That's a pdf.js behaviour worth showing in the inspector.
- The checkbox tick is drawn as a path, so it doesn't depend on a ZapfDingbats font.
