# ADR-004: Spans that name their source

**Status:** Accepted · **Date:** 2026-12-17
**Requirements addressed:** highlighting at every layer, in both directions (handoff §2, §3)

## Context

An offset such as 42 is ambiguous: it could refer to the file, a decoded content stream, or a decoded object stream. Chains also cross from decoded data back to compressed bytes.

## Decision

Every token carries a `Span` with its source, start and end. Every decoded source records the raw stream it came from.

Every token has exactly one span, `[start, end)`, as a file offset or a decoded-stream offset. Items build on tokens with two additions:

1. An item holds a **list** of spans, because `/Contents` may be split across streams.
2. An item records the `Do` calls that led to it, because one form XObject can be drawn many times.

## Options considered

- **Spans with a source (chosen).** Unambiguous, and every layer uses one mechanism. Slightly more data per token.
- **Plain offsets, with the source implied by context.** Less data. Lost because mixing up two buffers would silently highlight the wrong bytes.
- **Concatenate a page's content streams into one buffer.** Simpler interpreter. Lost because the offsets shown would no longer be real.

## Consequences

- Looking up items from a byte offset can return several results, and the UI outlines them all.
- For a filtered stream, the step from decoded to raw bytes highlights the whole raw stream. For an unfiltered stream, the bytes are the same, so the raw highlight is exact.
- The pretty-printed view maps through tokens, so highlights work in both views.
