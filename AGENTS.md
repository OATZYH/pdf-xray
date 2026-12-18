# pdf-xray: notes for coding agents

Read first: `docs/architecture.md`, `docs/adr/`, `docs/implementation-plan.md`. Original brief: `handoffs/first.md`.

## Commands

`bun run dev` · `bun run lint` · `bun run typecheck` · `bun run test` · `bun run build` · `bun run preview`

## Rules

- Priorities, in order: exact byte mapping, readable parser code, speed.
- `src/pdf/` must not import React, pdf.js, the UI or the worker, and can't use browser APIs. Lint and `tsconfig.pdf.json` enforce this.
- Only `src/render/` imports `pdfjs-dist`. pdf.js draws pixels; geometry and hit-testing are our own code.
- Every token carries a span `[start, end)`, in bytes, that names its source (`src/pdf/syntax/span.ts`).
- `parse(bytes)` in `src/pdf/index.ts` is the parser's only entry point.
- Only `fixtures/sample.pdf` is used in automated tests. Use the other fixtures for manual checks (ADR-008).
- Thai UI text goes in `src/ui/strings.ts`, and the example files' explanations in `src/ui/presets.ts`. The content stream explanation is in `src/ui/ContentStreamHelp.tsx`, and the patterns tab's cards in `src/ui/patterns.ts`, whose excerpts are read from `showcase.pdf` when the tab opens. PDF terms stay in English.
- Never edit `third_party/`. Don't edit generated files; change `scripts/prepare.ts`.

There is no design system yet. The colours in `src/index.css` are placeholders.
