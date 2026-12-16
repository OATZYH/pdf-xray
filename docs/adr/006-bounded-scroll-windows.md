# ADR-006: Bounded scroll windows in the raw panes

**Status:** Proposed, decision deferred until FEAT-006 · **Date:** 2026-12-17
**Requirements addressed:** text and hex views of files up to about 30 MB (handoff §4)

## Context

Virtual scrolling creates only the visible rows, but the scroll container still needs the full height. A 30 MB hex dump has about 1.9 million rows, or about 37 million pixels at 20 px per row.

Browsers cap element height. The commonly reported limits are about 33 million pixels in Chrome and 18 million in Firefox; we haven't measured them. Past the cap, the end of the file can't be reached. We found no handling for this in the source of TanStack's virtual core 3.22.0.

## Decision

Each raw pane will show a window of at most 500,000 rows (10 million pixels at 20 px). Scrolling past an edge moves to the next window, and jumping to an offset picks the right one. A position bar shows where the window sits in the file.

In the text view, very long lines are split into several rows, and binary runs are collapsed.

## Options considered

- **Bounded windows (chosen).** Works with the standard virtualiser and keeps scrolling precise. Adds a seam at window edges.
- **Scale the scrollbar so it represents the whole file.** No seams. Lost because one wheel step could skip many rows, and it means writing our own scrolling.
- **Ignore the limit.** No work. Lost because the xref and trailer sit at the end of the file, which is the part that would be cut off.

## Consequences

- Most files fit in one window and never show a seam.
- Window logic stays in one component used by both the text and hex views.
