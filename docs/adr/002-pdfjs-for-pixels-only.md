# ADR-002: pdf.js for pixels, own interpreter for geometry

**Status:** Accepted · **Date:** 2026-12-17
**Requirements addressed:** every rendered item links to its exact source bytes (handoff §2, §6)

## Context

The tool needs a faithful picture of the page and a byte range for every item on it. No library we checked provides both.

## Decision

We will use pdf.js only to draw the page. Our own content-stream interpreter will compute a box and source spans for every glyph, path and image.

## Options considered

- **pdf.js plus our own interpreter (chosen).** Good pixels and exact spans. The content stream is interpreted twice, and the two can disagree.
- **Patch pdf.js to report offsets.** One interpreter. Lost because its operator list merges and reorders operators and has no source offsets, so we would have to maintain a deep fork.
- **Write our own renderer.** Full control. Lost because embedded fonts, shading and blend modes would take months.

## Consequences

- pdf.js can be upgraded freely, since only the `render` module imports it.
- The interpreter must track text and graphics state correctly, but never has to draw.
- Disagreements are possible, so the app includes a compare toggle.
- Glyph boxes use the font's ascent and descent, so they are taller than the visible letter. Real outlines are a later improvement.
