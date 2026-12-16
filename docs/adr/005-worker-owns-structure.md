# ADR-005: Worker owns structure, UI holds bytes and geometry

**Status:** Accepted · **Date:** 2026-12-17
**Requirements addressed:** responsive hover on 30 MB files; parsing in a Web Worker (handoff §6)

## Context

Parsing must not block the page, but hovering and scrolling need instant answers. pdf.js also takes ownership of any typed array passed to `getDocument`, so that buffer can't be relied on afterwards. Sharing one buffer between threads isn't possible on GitHub Pages (see [ADR-001](001-browser-only-static-app.md)).

## Decision

- The parser's only entry point is **`parse(bytes)`**, which returns a document object. The document indexes objects up front and works out pages and chains when asked, so another parser can replace it behind the same interface.
- The **inspector worker** calls `parse(bytes)`, holds the result, and answers the messages `open`, `getPage`, `trace` and `traceAt`.
- The **UI** keeps its own copy of the file bytes, the decoded streams on screen, and the current page's items. It hit-tests against boxes from our own interpreter and draws rows without asking the worker.
- **pdf.js** gets a separate copy.

## Options considered

- **Split as above (chosen).** Hover and scrolling are immediate, and all parsing stays in one place. Uses three copies of the file.
- **Worker owns everything, and the UI requests rows and hit tests.** Two copies. Lost because fast scrolling would show blank rows and every pointer move would wait for a reply.
- **Parse on the main thread.** Simplest. Lost because opening a large file would freeze the page.

## Consequences

- A 30 MB file uses about 90 MB for raw copies.
- Replies can arrive late, so each request has an id and the UI drops outdated replies.
- The UI may display bytes but must not parse them. All PDF knowledge stays under `pdf/`.
