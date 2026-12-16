# ADR-007: Identity and embedded CMaps only

**Status:** Accepted · **Date:** 2026-12-17
**Requirements addressed:** per-glyph hover, including Thai Type0 fonts (handoff §3, §10); scope choice made on 2026-12-17

## Context

For Type0 fonts, a CMap defines how string bytes split into character codes. Without it, we can't tell which bytes belong to which glyph. Some PDFs, mostly Chinese, Japanese and Korean, name a predefined CMap that isn't included in the file.

## Decision

Version 1 supports Identity-H, Identity-V and CMaps embedded in the PDF. For any other predefined CMap, the whole text operator is one item, labelled as not split into glyphs.

## Options considered

- **Identity and embedded (chosen).** Covers Thai and most modern files. Some CJK files get coarser highlights.
- **All predefined CMaps.** Full coverage. Lost because it adds data files and a loader for files outside the main use.
- **Identity only.** Least code. Lost because fonts with embedded CMaps would lose per-glyph hover.

## Consequences

- pdf.js still draws these pages correctly, because it has its own CMap files.
- Without glyph widths, text positioned after such an operator may be off, so later items in the same text object are marked `approximate` until the position is reset.
- Support can be added later inside `pdf/fonts`.
