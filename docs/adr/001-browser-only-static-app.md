# ADR-001: Browser-only static app on GitHub Pages

**Status:** Accepted · **Date:** 2026-12-17
**Requirements addressed:** the PDF never leaves the user's machine; no server of any kind (handoff §6, §9, §11)

## Context

Users may open private documents. The tool has one developer and no operations budget.

## Decision

We will ship a static single-page app with all processing in the browser, deployed to GitHub Pages on each push to `main`.

## Options considered

- **Static app (chosen).** Private by design, free to host, nothing to operate. Limited by the browser's memory and by GitHub Pages' lack of custom headers.
- **Server-side parsing.** Allows any language and larger files. Lost because files would have to be uploaded and a server maintained.

## Consequences

- A Content Security Policy in a `<meta>` tag stops the page from contacting other origins. It doesn't apply to workers, which would need a response header.
- `SharedArrayBuffer` is unavailable in practice, because it needs COOP/COEP response headers. Threads have to copy or transfer bytes (see [ADR-005](005-worker-owns-structure.md)).
- Very large files are limited by browser memory.
